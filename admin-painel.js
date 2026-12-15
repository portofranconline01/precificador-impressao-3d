// Painel do administrador: visitas ao site, compras pagas e aviso quando chega uma compra nova.
// Precisa da função registrar_visita e resumo_visitas (supabase-10-visitas.sql) e da tabela pedidos.
(() => {
  "use strict";
  const $ = (s, root = document) => root.querySelector(s);
  const SEEN_KEY = "p3d-pedidos-vistos";
  const VISIT_KEY = "p3d-visita-contada";
  const POLL_MS = 60 * 1000;
  const money = value => Number(value || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const when = iso => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

  let db = null;
  let timer = null;

  // Conta uma visita por aba do navegador: recarregar a mesma aba não soma de novo.
  async function visita(client) {
    if (!client || sessionStorage.getItem(VISIT_KEY)) return;
    sessionStorage.setItem(VISIT_KEY, "1");
    await client.rpc("registrar_visita");
  }

  function build(root) {
    root.replaceChildren();
    const title = document.createElement("h3");
    title.textContent = "Painel";
    const stats = document.createElement("div");
    stats.className = "painel-stats";
    const labels = [["pv-total", "Visitas no total"], ["pv-hoje", "Visitas hoje"], ["pv-compras", "Compras pagas"], ["pv-valor", "Total recebido"]];
    labels.forEach(([id, label]) => {
      const card = document.createElement("div");
      card.className = "painel-card";
      const span = document.createElement("span");
      span.textContent = label;
      const strong = document.createElement("strong");
      strong.id = id;
      strong.textContent = "–";
      card.append(span, strong);
      stats.append(card);
    });
    const aviso = document.createElement("p");
    aviso.className = "painel-aviso";
    aviso.id = "pv-aviso";
    aviso.hidden = true;
    const actions = document.createElement("div");
    actions.className = "painel-actions";
    const notify = document.createElement("button");
    notify.type = "button";
    notify.className = "button button-outline button-small";
    notify.id = "pv-notify";
    notify.textContent = "Ativar aviso no navegador";
    notify.addEventListener("click", async () => {
      if (!("Notification" in window)) return;
      await Notification.requestPermission();
      notifyButton(notify);
    });
    const refresh = document.createElement("button");
    refresh.type = "button";
    refresh.className = "button button-outline button-small";
    refresh.textContent = "Atualizar";
    refresh.addEventListener("click", loadStats);
    actions.append(notify, refresh);
    const subtitle = document.createElement("h4");
    subtitle.textContent = "Compras pagas";
    const list = document.createElement("div");
    list.className = "painel-list";
    list.id = "pv-list";
    root.append(title, stats, aviso, actions, subtitle, list);
    notifyButton(notify);
  }

  function notifyButton(button) {
    if (!("Notification" in window)) { button.hidden = true; return; }
    button.hidden = Notification.permission === "granted";
  }

  function seen() {
    try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]")); } catch { return new Set(); }
  }

  function showAviso(text) {
    const aviso = $("#pv-aviso");
    if (!aviso) return;
    aviso.textContent = text;
    aviso.hidden = false;
  }

  function avisarCompras(fresh) {
    const text = fresh.length === 1 ? "Nova compra paga!" : `${fresh.length} novas compras pagas!`;
    showAviso(`${text} Veja a lista abaixo.`);
    if ("Notification" in window && Notification.permission === "granted") {
      const lines = fresh.map(row => `${row.cliente?.nome || "Cliente"} · ${money(row.total)}`);
      new Notification(text, { body: lines.join("\n") });
    }
  }

  function renderList(rows) {
    const list = $("#pv-list");
    if (!list) return;
    list.replaceChildren();
    if (!rows.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = "Nenhuma compra paga ainda.";
      list.append(empty);
      return;
    }
    rows.forEach(row => {
      const card = document.createElement("article");
      card.className = "painel-order";
      const head = document.createElement("strong");
      head.textContent = `${row.cliente?.nome || "Cliente"} · ${money(row.total)}`;
      const meta = document.createElement("span");
      meta.className = "muted";
      meta.textContent = `${when(row.created_at)} · ${row.cliente?.telefone || row.cliente?.tel || "sem telefone"}`;
      const items = document.createElement("p");
      items.textContent = (row.items || []).map(i => `${i.quantity ?? 1}× ${i.title || i.id}`).join(", ");
      card.append(head, meta, items);
      list.append(card);
    });
  }

  async function loadStats() {
    if (!db) return;
    const [resumo, pagos] = await Promise.all([
      db.rpc("resumo_visitas"),
      db.from("pedidos").select("id, created_at, total, items, cliente").eq("status", "pago").order("created_at", { ascending: false }).limit(50),
    ]);
    if (resumo.error) {
      ["pv-total", "pv-hoje"].forEach(id => { const el = $(`#${id}`); if (el) el.textContent = "–"; });
      showAviso("Visitas indisponíveis: rode supabase-10-visitas.sql no Supabase.");
    } else {
      $("#pv-total").textContent = String(resumo.data?.total ?? 0);
      $("#pv-hoje").textContent = String(resumo.data?.hoje ?? 0);
    }
    if (pagos.error) return;
    const rows = pagos.data || [];
    $("#pv-compras").textContent = String(rows.length);
    $("#pv-valor").textContent = money(rows.reduce((sum, r) => sum + Number(r.total || 0), 0));
    renderList(rows);

    // Primeira vez: lembra as compras atuais sem avisar. Depois, avisa só as novas.
    const known = seen();
    const first = !localStorage.getItem(SEEN_KEY);
    const fresh = rows.filter(r => !known.has(r.id));
    localStorage.setItem(SEEN_KEY, JSON.stringify([...known, ...rows.map(r => r.id)].slice(-300)));
    if (!first && fresh.length) avisarCompras(fresh);
  }

  // Chamado pelo app.js quando o administrador entra ou sai.
  function setAccess(admin, client) {
    const root = $("#painel-panel");
    if (!root) return;
    clearInterval(timer);
    timer = null;
    if (!admin) { db = null; return; }
    db = client;
    if (!root.childElementCount) build(root);
    loadStats();
    timer = setInterval(loadStats, POLL_MS);
  }

  window.P3DPainel = { visita, setAccess };
})();
