(() => {
  "use strict";
  const $ = (s, root = document) => root.querySelector(s);
  const PAGE_SIZE = 9;
  const dbConfig = window.P3D_SUPABASE;
  const db = window.supabase && dbConfig ? window.supabase.createClient(dbConfig.url, dbConfig.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "forma3d-auth" } }) : null;
  const money = value => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(value) ? value : 0);
  const safeUrl = value => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } };

  let products = [];
  let view = [];
  let shown = 0;
  let currentAdmin = null;
  let editId = null;
  let settings = { brand: "Porto Franco Online", social: ["", ""] };

  function toast(message) {
    const old = $(".toast");
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    document.body.append(el);
    setTimeout(() => el.remove(), 3200);
  }

  async function persistCatalog(next) {
    if (!currentAdmin || !db) { toast("Entre na área administrativa para publicar peças."); return false; }
    const { error } = await db.from(dbConfig.table).upsert({ id: "catalogo", data: { items: next } });
    if (error) { toast("Não foi possível salvar no catálogo. Confira seu acesso."); return false; }
    products = next;
    renderProducts();
    return true;
  }

  // Cria um cartão de peça com a mesma informação de antes, sem HTML vindo do banco.
  function createCard(item) {
    const card = document.createElement("article");
    card.className = "product-card";
    const imageWrap = document.createElement("div");
    imageWrap.className = "product-image";
    const placeholder = () => { const p = document.createElement("div"); p.className = "product-placeholder"; p.textContent = "◇"; return p; };
    const image = safeUrl(item.image);
    if (image) {
      const img = document.createElement("img");
      img.src = image;
      img.alt = item.name;
      img.loading = "lazy";
      img.onerror = () => { img.replaceWith(placeholder()); };
      imageWrap.append(img);
    } else {
      imageWrap.append(placeholder());
    }
    if (item.category) {
      const badge = document.createElement("span");
      badge.className = "product-category";
      badge.textContent = item.category;
      imageWrap.append(badge);
    }
    if (currentAdmin) {
      const edit = document.createElement("button");
      edit.className = "product-edit";
      edit.type = "button";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => fillProductForm(item));
      const del = document.createElement("button");
      del.className = "product-delete";
      del.type = "button";
      del.textContent = "×";
      del.setAttribute("aria-label", `Excluir ${item.name}`);
      del.addEventListener("click", async () => { if (await persistCatalog(products.filter(p => p.id !== item.id))) toast("Peça removida da vitrine."); });
      imageWrap.append(edit, del);
    }
    const info = document.createElement("div");
    info.className = "product-info";
    const title = document.createElement("h3");
    title.textContent = item.name;
    const desc = document.createElement("p");
    desc.textContent = item.description || "Peça produzida em impressão 3D.";
    const meta = document.createElement("div");
    meta.className = "product-meta";
    const label = document.createElement("span");
    label.innerHTML = "<small>VALOR</small>";
    const price = document.createElement("strong");
    price.textContent = money(item.price);
    label.append(price);
    const note = document.createElement("small");
    note.textContent = "PEÇA 3D";
    meta.append(label, note);
    info.append(title, desc, meta);
    card.append(imageWrap, info);
    return card;
  }

  // Rolagem infinita: a lista entra em blocos conforme a pessoa desce a página.
  function loadMore() {
    const grid = $("#product-grid");
    const next = view.slice(shown, shown + PAGE_SIZE);
    const fragment = document.createDocumentFragment();
    next.forEach(item => fragment.append(createCard(item)));
    grid.append(fragment);
    shown += next.length;
    const status = $("#feed-status");
    if (!view.length) status.textContent = "";
    else if (shown >= view.length) status.textContent = `${view.length} ${view.length === 1 ? "peça" : "peças"} · fim da coleção`;
    else status.textContent = "Carregando mais peças…";
  }

  function renderProducts() {
    const term = $("#catalog-search").value.trim().toLocaleLowerCase("pt-BR");
    const sort = $("#catalog-sort").value;
    view = products.filter(p => `${p.name} ${p.description || ""} ${p.category || ""}`.toLocaleLowerCase("pt-BR").includes(term));
    if (sort === "name") view.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (sort === "price") view.sort((a, b) => a.price - b.price);
    if (sort === "recent") view.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    $("#product-grid").replaceChildren();
    shown = 0;
    $("#empty-catalog").hidden = products.length > 0;
    if (products.length && !view.length) {
      $("#feed-status").textContent = "Nenhuma peça encontrada com esse nome.";
      return;
    }
    loadMore();
  }

  function fillProductForm(item) {
    editId = item.id;
    $("#product-name").value = item.name || "";
    $("#product-description").value = item.description || "";
    $("#product-price").value = item.price;
    $("#product-category").value = item.category || "";
    $("#product-image").value = item.image || "";
    $("#product-submit").textContent = "Salvar alterações ↗";
    selectTab("vitrine");
    $("#product-name").focus();
  }

  function resetProductForm() {
    editId = null;
    $("#product-form").reset();
    $("#product-submit").textContent = "Publicar peça +";
  }

  async function loadData() {
    if (!db) return;
    const { data: { session } } = await db.auth.getSession();
    if (session?.user) await checkAdmin(session.user);
    const { data, error } = await db.from(dbConfig.table).select("id,data").in("id", ["catalogo", "configuracoes"]);
    if (error) throw error;
    const docs = Object.fromEntries((data || []).map(row => [row.id, row.data]));
    products = Array.isArray(docs.catalogo?.items)
      ? docs.catalogo.items.filter(p => p && typeof p.id === "string" && typeof p.name === "string" && Number.isFinite(p.price) && p.price >= 0 && p.price < 10000000).slice(0, 300)
      : [];
    if (docs.configuracoes && typeof docs.configuracoes.brand === "string") settings = docs.configuracoes;
    renderProducts();
    renderSettings();
    applyAccess();
  }

  async function checkAdmin(user) {
    if (!user || !db) { currentAdmin = null; return false; }
    const { data, error } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
    currentAdmin = !error && data?.role === "admin" ? { id: user.id, email: user.email || "" } : null;
    return !!currentAdmin;
  }

  function applyAccess() {
    const admin = !!currentAdmin;
    $("#admin-login-fields").hidden = admin;
    $("#admin-editor").hidden = !admin;
    $("#admin-signout").hidden = !admin;
    $("#admin-auth-status").textContent = admin ? `Conectado como ${currentAdmin.email}.` : "Entre com uma conta Supabase que tenha papel de administrador.";
    renderProducts();
  }

  function renderSettings() {
    $("#brand-name").value = settings.brand || "Porto Franco Online";
    $("#social-one").value = settings.social?.[0] || "";
    $("#social-two").value = settings.social?.[1] || "";
  }

  function selectTab(name) {
    document.querySelectorAll(".tab").forEach(tab => {
      const active = tab.dataset.tab === name;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-panel]").forEach(panel => { panel.hidden = panel.dataset.panel !== name; });
  }

  function num(id) {
    const n = Number($("#" + id).value);
    return Number.isFinite(n) ? n : 0;
  }

  function calculate(event) {
    if (event) event.preventDefault();
    const v = { grams: num("grams"), hours: num("hours"), spool: num("spool-price"), watts: num("watts"), energy: num("energy-rate"), machine: num("machine-rate"), labor: num("labor"), extras: num("extras"), waste: num("waste") / 100, fees: num("fees") / 100, margin: num("margin") / 100 };
    if (v.grams <= 0 || v.hours <= 0 || v.waste >= 1 || v.fees + v.margin >= 0.95) {
      toast("Confira os dados. Taxas e margem somadas devem ficar abaixo de 95%.");
      return;
    }
    const material = v.grams * v.spool / 1000;
    const energy = v.watts * v.hours / 1000 * v.energy;
    const machine = v.hours * v.machine;
    const direct = material + energy + machine + v.labor + v.extras;
    const cost = direct / (1 - v.waste);
    const price = cost / (1 - v.fees - v.margin);
    [["material-cost", material], ["energy-cost", energy], ["machine-cost", machine], ["labor-cost", v.labor + v.extras], ["waste-cost", cost - direct], ["total-cost", cost], ["fee-cost", price * v.fees], ["profit-cost", price * v.margin]]
      .forEach(([id, val]) => { $("#" + id).textContent = money(val); });
    $("#price-output").textContent = money(price);
  }

  // Inclinação 3D suave dos cartões acompanhando o ponteiro.
  function bindTilt() {
    const grid = $("#product-grid");
    grid.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse") return;
      const card = event.target.closest(".product-card");
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      card.style.setProperty("--ry", `${(x * 10).toFixed(2)}deg`);
      card.style.setProperty("--rx", `${(-y * 8).toFixed(2)}deg`);
    });
    grid.addEventListener("pointerleave", () => {
      grid.querySelectorAll(".product-card").forEach(card => { card.style.removeProperty("--rx"); card.style.removeProperty("--ry"); });
    }, true);
    grid.addEventListener("pointerout", event => {
      const card = event.target.closest?.(".product-card");
      if (card && !card.contains(event.relatedTarget)) { card.style.removeProperty("--rx"); card.style.removeProperty("--ry"); }
    });
  }

  function openAdmin() {
    renderSettings();
    applyAccess();
    selectTab("vitrine");
    $("#admin-dialog").showModal();
  }

  $("#product-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentAdmin) return toast("Entre na área administrativa.");
    const name = $("#product-name").value.trim();
    const description = $("#product-description").value.trim();
    const price = Number($("#product-price").value);
    const category = $("#product-category").value.trim();
    const rawImage = $("#product-image").value.trim();
    const image = safeUrl(rawImage);
    if (!name || !Number.isFinite(price) || price <= 0) return toast("Informe o nome e um valor válido.");
    if (rawImage && !image) return toast("A imagem precisa usar um endereço HTTPS ou HTTP válido.");
    const base = { id: editId || crypto.randomUUID(), name, description, price, category, image, createdAt: editId ? products.find(p => p.id === editId)?.createdAt || new Date().toISOString() : new Date().toISOString() };
    const next = editId ? products.map(p => p.id === editId ? base : p) : [base, ...products];
    if (next.length > 300) return toast("O limite de 300 peças foi atingido.");
    if (await persistCatalog(next)) {
      resetProductForm();
      toast(editId ? "Peça atualizada na vitrine." : "Peça publicada na vitrine.");
    }
  });

  $("#catalog-search").addEventListener("input", renderProducts);
  $("#catalog-sort").addEventListener("change", renderProducts);
  $("#calc-form").addEventListener("submit", calculate);
  $("#calc-form").addEventListener("input", calculate);
  $("#margin").addEventListener("input", () => { $("#margin-value").textContent = `${$("#margin").value}%`; calculate(); });

  const adminDialog = $("#admin-dialog");
  $("#open-admin").addEventListener("click", openAdmin);
  $("#open-admin-footer").addEventListener("click", openAdmin);
  $("#admin-form .dialog-close").addEventListener("click", () => adminDialog.close());
  adminDialog.addEventListener("click", event => { if (event.target === adminDialog) adminDialog.close(); });
  document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => selectTab(tab.dataset.tab)));

  $("#admin-signin").addEventListener("click", async () => {
    const email = $("#admin-email").value.trim();
    const password = $("#admin-password").value;
    if (!email || !password || !db) return toast("Informe e-mail e senha da conta Supabase.");
    const { data, error } = await db.auth.signInWithPassword({ email, password });
    if (error || !await checkAdmin(data?.user)) {
      await db.auth.signOut();
      currentAdmin = null;
      applyAccess();
      return toast("A conta não tem papel de administrador ou os dados não conferem.");
    }
    $("#admin-password").value = "";
    applyAccess();
    await loadData();
    toast("Área administrativa conectada.");
  });

  $("#admin-signout").addEventListener("click", async () => {
    await db?.auth.signOut();
    currentAdmin = null;
    applyAccess();
    resetProductForm();
  });

  $("#save-settings").addEventListener("click", async () => {
    if (!currentAdmin) return toast("Entre com uma conta administradora.");
    const brand = $("#brand-name").value.trim().slice(0, 60) || "Porto Franco Online";
    const social = [$("#social-one").value.trim(), $("#social-two").value.trim()];
    if (social.some(url => url && !safeUrl(url))) return toast("Use links de redes sociais válidos.");
    const next = { brand, social };
    const { error } = await db.from(dbConfig.table).upsert({ id: "configuracoes", data: next });
    if (error) return toast("Não foi possível salvar as configurações.");
    settings = next;
    toast("Configurações atualizadas.");
  });

  // Carrega o próximo bloco quando o sentinela entra na tela.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting) && shown < view.length) loadMore();
    }, { rootMargin: "500px 0px" }).observe($("#feed-sentinel"));
  }

  $("#year").textContent = String(new Date().getFullYear());
  bindTilt();
  renderProducts();
  calculate();
  applyAccess();
  loadData().catch(() => toast("Não foi possível carregar o catálogo compartilhado."));
})();
