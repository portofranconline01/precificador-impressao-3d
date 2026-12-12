(() => {
  "use strict";
  const KEYS = { products: "forma3d.products.v1", observations: "forma3d.observations.v1", settings: "forma3d.settings.v1" };
  const config = window.FORMA3D_CONFIG;
  const dbConfig = window.P3D_SUPABASE;
  const db = window.supabase && dbConfig ? window.supabase.createClient(dbConfig.url, dbConfig.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "forma3d-auth" } }) : null;
  const $ = (selector, root = document) => root.querySelector(selector);
  const money = value => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(value) ? value : 0);
  const read = key => { try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } };
  let currentAdmin = null;
  let remoteSettings = null;
  const settingsRead = () => { try { return { brand: config.brand, social: ["", ""], ...(remoteSettings || JSON.parse(localStorage.getItem(KEYS.settings) || "{}")) }; } catch { return { brand: config.brand, social: ["", ""] }; } };
  let products = read(KEYS.products).filter(item => item && typeof item.name === "string").slice(0, 300);
  let observations = read(KEYS.observations).filter(item => item && typeof item.name === "string" && Number.isFinite(item.price)).slice(0, 500);
  let calculation = null;
  const save = (key, data) => { try { localStorage.setItem(key, JSON.stringify(data)); return true; } catch { toast("Não foi possível salvar. Verifique o espaço disponível neste navegador."); return false; } };
  function toast(message) { const old = $(".toast"); if (old) old.remove(); const el = document.createElement("div"); el.className = "toast"; el.textContent = message; document.body.append(el); setTimeout(() => el.remove(), 3000); }
  async function writeRemote(id, data) {
    if (!db || !currentAdmin) { toast("Entre com a conta administradora para publicar alterações."); return false; }
    const { error } = await db.from(dbConfig.table).upsert({ id, data });
    if (error) { toast("O banco recusou a alteração. Verifique sua conta administradora."); return false; }
    return true;
  }
  async function reloadRemote() {
    if (!db) return;
    const { data, error } = await db.from(dbConfig.table).select("id,data").in("id", ["catalogo", "observacoes", "configuracoes"]);
    if (error) throw error;
    const docs = Object.fromEntries((data || []).map(row => [row.id, row.data]));
    products = Array.isArray(docs.catalogo?.items) ? docs.catalogo.items.filter(p => p && typeof p.name === "string" && Number.isFinite(p.price)).slice(0, 300) : [];
    observations = Array.isArray(docs.observacoes?.items) ? docs.observacoes.items.filter(o => o && typeof o.name === "string" && Number.isFinite(o.price) && safeUrl(o.url)).slice(0, 500) : [];
    remoteSettings = docs.configuracoes && typeof docs.configuracoes.brand === "string" ? docs.configuracoes : { brand: config.brand, social: ["", ""] };
    save(KEYS.products, products); save(KEYS.observations, observations); save(KEYS.settings, remoteSettings);
    renderProducts(); renderObservations(); renderSettings();
  }
  async function checkAdmin(user) {
    if (!user || !db) { currentAdmin = null; return false; }
    const { data, error } = await db.from("profiles").select("role").eq("id", user.id).maybeSingle();
    currentAdmin = !error && data?.role === "admin" ? { id: user.id, email: user.email || "" } : null;
    return !!currentAdmin;
  }
  async function bootRemote() {
    if (!db) { applyAdminAccess(); return; }
    try {
      const { data: { session } } = await db.auth.getSession();
      if (session) await checkAdmin(session.user);
      await reloadRemote();
    } catch { toast("Não foi possível carregar o catálogo compartilhado do Supabase."); }
    applyAdminAccess();
  }
  function buildAdminLogin() {
    const form = $("#admin-form"); if (!form || $("#admin-login")) return;
    const panel = document.createElement("section"); panel.id = "admin-login";
    panel.innerHTML = '<h3>Entrada do administrador</h3><p id="admin-auth-status">Entre com uma conta da equipe que tenha papel de administrador.</p><div id="admin-login-fields"><label>E-mail<input id="admin-email" type="email" autocomplete="username" required></label><label>Senha<input id="admin-password" type="password" autocomplete="current-password" required></label><button type="button" id="admin-signin" class="button button-navy">Entrar com segurança ↗</button></div><button type="button" id="admin-signout" class="button button-outline" hidden>Sair</button>';
    const heading = form.querySelector("h2"); form.insertBefore(panel, heading);
    const editor = document.createElement("div"); editor.id = "admin-editor";
    Array.from(form.children).filter(node => node !== form.querySelector(".dialog-close") && node !== form.querySelector(".eyebrow") && node !== panel).forEach(node => editor.append(node));
    form.append(editor);
    $("#admin-signin").addEventListener("click", async () => {
      const email = $("#admin-email").value.trim(); const password = $("#admin-password").value;
      if (!email || !password || !db) { toast("Informe o e-mail e a senha da conta Supabase."); return; }
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error || !await checkAdmin(data?.user)) { await db.auth.signOut(); currentAdmin = null; $("#admin-auth-status").textContent = "A conta não tem papel de administrador ou os dados de acesso estão incorretos."; applyAdminAccess(); return; }
      $("#admin-password").value = ""; $("#admin-auth-status").textContent = `Conectado como ${currentAdmin.email}.`;
      await reloadRemote(); applyAdminAccess(); toast("Painel conectado ao Supabase.");
    });
    $("#admin-signout").addEventListener("click", async () => { await db.auth.signOut(); currentAdmin = null; applyAdminAccess(); });
  }
  function applyAdminAccess() {
    const admin = !!currentAdmin;
    if ($("#admin-login")) {
      $("#admin-login-fields").hidden = admin; $("#admin-signout").hidden = !admin;
      $("#admin-auth-status").textContent = admin ? `Conectado como ${currentAdmin.email}.` : "Entre com uma conta da equipe que tenha papel de administrador.";
      $("#admin-editor").hidden = !admin;
    }
    $("#save-product").hidden = !admin; $("#observation-form").hidden = !admin;
    document.querySelectorAll(".delete-product,.delete-observation").forEach(button => button.hidden = !admin);
  }
  function num(id) { const value = Number($("#" + id).value); return Number.isFinite(value) ? value : 0; }
  function compute(event) {
    if (event) event.preventDefault();
    const values = { grams: num("grams"), hours: num("hours"), spool: num("spool-price"), watts: num("watts"), energyRate: num("energy-rate"), machineRate: num("machine-rate"), labor: num("labor"), extras: num("extras"), waste: num("waste") / 100, fees: num("fees") / 100, margin: num("margin") / 100 };
    if (values.grams <= 0 || values.hours <= 0 || values.spool < 0 || values.waste >= 1 || values.fees + values.margin >= .95) { toast("Confira os valores. Taxas e margem somadas precisam ficar abaixo de 95%."); return; }
    const material = values.grams * values.spool / 1000;
    const energy = values.watts * values.hours / 1000 * values.energyRate;
    const machine = values.hours * values.machineRate;
    const direct = material + energy + machine + values.labor + values.extras;
    const cost = direct / (1 - values.waste);
    const price = cost / (1 - values.fees - values.margin);
    const fee = price * values.fees;
    const profit = price * values.margin;
    calculation = { name: $("#piece-name").value.trim() || "Peça sem nome", materialType: $("#material").value, grams: values.grams, hours: values.hours, costs: { material, energy, machine, labor: values.labor + values.extras, waste: cost - direct, total: cost, fee, profit }, price, values, updatedAt: new Date().toISOString() };
    [["material-cost", material], ["energy-cost", energy], ["machine-cost", machine], ["labor-cost", values.labor + values.extras], ["waste-cost", cost - direct], ["total-cost", cost], ["fee-cost", fee], ["profit-cost", profit]].forEach(([id, value]) => $("#" + id).textContent = money(value));
    $("#price-output").textContent = money(price); $("#margin-value").textContent = `${Math.round(values.margin * 100)}%`;
  }
  function renderProducts() {
    const term = $("#catalog-search").value.trim().toLocaleLowerCase("pt-BR");
    const sort = $("#catalog-sort").value;
    const shown = products.filter(item => item.name.toLocaleLowerCase("pt-BR").includes(term));
    if (sort === "name") shown.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (sort === "price") shown.sort((a, b) => a.price - b.price);
    if (sort === "recent") shown.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    $("#product-grid").replaceChildren(...shown.map(item => {
      const card = document.createElement("article"); card.className = "product-card";
      const head = document.createElement("div"); head.className = "product-card-head";
      const icon = document.createElement("span"); icon.className = "product-symbol"; icon.textContent = "◇";
      const remove = document.createElement("button"); remove.className = "delete-product"; remove.type = "button"; remove.hidden = !currentAdmin; remove.setAttribute("aria-label", `Excluir ${item.name}`); remove.textContent = "×"; remove.addEventListener("click", async () => { if (!currentAdmin) return; const next = products.filter(p => p.id !== item.id); if (await writeRemote("catalogo", { items: next })) { products = next; save(KEYS.products, products); renderProducts(); } }); head.append(icon, remove);
      const title = document.createElement("h3"); title.textContent = item.name;
      const detail = document.createElement("small"); detail.textContent = `${item.materialType} · ${item.grams} g · ${item.hours} h`;
      const price = document.createElement("div"); price.className = "product-price";
      const suggested = document.createElement("span"); suggested.innerHTML = `<small>PREÇO SUGERIDO</small><b>${money(item.price)}</b>`;
      const cost = document.createElement("span"); cost.className = "unit-cost"; cost.innerHTML = `<small>CUSTO BASE</small><b>${money(item.costs.total)}</b>`; price.append(suggested, cost); card.append(head, title, detail, price); return card;
    }));
    $("#empty-catalog").hidden = shown.length > 0 || products.length > 0;
    if (!shown.length && products.length) { const empty = document.createElement("div"); empty.className = "empty-state"; empty.textContent = "Nenhuma peça corresponde à busca."; $("#product-grid").append(empty); }
  }
  function marketUrl(key, query) { const template = config.markets[key]; return template.replace("{q}", encodeURIComponent(query.trim())); }
  function searchMarkets() {
    const query = $("#market-query").value.trim(); if (query.length < 2) { toast("Digite o nome de uma peça para pesquisar."); return; }
    Object.entries(config.markets).forEach(([key]) => { const link = document.querySelector(`[data-market="${key}"]`); if (link) link.href = marketUrl(key, query); });
    const first = window.open(marketUrl("mercadolivre", query), "_blank", "noopener,noreferrer");
    if (!first) toast("O navegador bloqueou a nova aba. Use os links de marketplace abaixo.");
    toast("Busca preparada. Abra os outros marketplaces nos links abaixo.");
  }
  function safeUrl(value) { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } }
  function renderObservations() {
    const list = $("#observations-list"); list.replaceChildren();
    [...observations].sort((a, b) => b.date.localeCompare(a.date)).forEach(item => {
      const row = document.createElement("div"); row.className = "observation-row";
      const name = document.createElement("b"); name.textContent = item.name;
      const price = document.createElement("span"); price.textContent = money(item.price);
      const market = document.createElement("small"); market.textContent = item.market;
      const link = document.createElement("a"); link.href = item.url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = item.url; link.setAttribute("aria-label", "Abrir anúncio de referência");
      const aside = document.createElement("span"); const date = document.createElement("small"); date.textContent = new Intl.DateTimeFormat("pt-BR").format(new Date(item.date)); const remove = document.createElement("button"); remove.className = "delete-observation"; remove.type = "button"; remove.hidden = !currentAdmin; remove.setAttribute("aria-label", "Excluir observação"); remove.textContent = "×"; remove.addEventListener("click", async () => { if (!currentAdmin) return; const next = observations.filter(x => x.id !== item.id); if (await writeRemote("observacoes", { items: next })) { observations = next; save(KEYS.observations, observations); renderObservations(); } }); aside.append(date, remove); row.append(name, price, market, link, aside); list.append(row);
    });
  }
  function renderSettings() {
    const settings = settingsRead(); $("#brand-name").value = settings.brand || config.brand;
    $("#social-one").value = settings.social?.[0] || ""; $("#social-two").value = settings.social?.[1] || "";
    document.querySelectorAll(".brand > span:last-child").forEach(label => {
      const subtitle = label.querySelector("small");
      if (!subtitle) return;
      Array.from(label.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).forEach(node => node.remove());
      label.querySelectorAll(".red").forEach(node => node.remove());
      label.insertBefore(document.createTextNode((settings.brand || config.brand).toLocaleUpperCase("pt-BR")), subtitle);
    });
    const preview = $("#social-preview"); preview.replaceChildren();
    const footer = document.querySelector("footer");
    let contacts = $("#footer-social-links");
    if (!contacts) { contacts = document.createElement("div"); contacts.id = "footer-social-links"; contacts.style.cssText = "display:flex;gap:10px;flex-wrap:wrap"; footer.insertBefore(contacts, $("#footer-admin")); }
    contacts.replaceChildren();
    [settings.social?.[0], settings.social?.[1]].map(safeUrl).filter(Boolean).forEach((url, index) => {
      const link = document.createElement("a"); link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = new URL(url).hostname; link.setAttribute("aria-label", `Abrir rede social ${index + 1}`); link.style.cssText = "padding:7px 10px;border-radius:18px;background:#f1f4f8;color:#34445d;font-size:10px;font-weight:700"; contacts.append(link);
      const previewLink = document.createElement("a"); previewLink.href = url; previewLink.target = "_blank"; previewLink.rel = "noopener noreferrer"; previewLink.textContent = new URL(url).hostname; preview.append(previewLink);
    });
  }
  function validImport(value) { return value && Array.isArray(value.products) && value.products.length <= 300 && Array.isArray(value.observations) && value.observations.length <= 500 && value.products.every(p => p && typeof p.id === "string" && typeof p.name === "string" && Number.isFinite(p.price) && p.price >= 0) && value.observations.every(o => o && typeof o.id === "string" && typeof o.name === "string" && Number.isFinite(o.price) && o.price >= 0 && safeUrl(o.url)); }
  $("#calc-form").addEventListener("submit", compute);
  $("#margin").addEventListener("input", () => { $("#margin-value").textContent = `${$("#margin").value}%`; compute(); });
  $("#calc-form").addEventListener("input", () => compute());
  $("#save-product").addEventListener("click", async () => { if (!currentAdmin) { toast("Entre como administrador para publicar uma peça."); return; } if (!calculation) compute(); if (!calculation) return; if (products.length >= 300) { toast("O limite de 300 peças foi atingido."); return; } const next = [...products, { ...calculation, id: crypto.randomUUID(), createdAt: new Date().toISOString() }]; if (await writeRemote("catalogo", { items: next })) { products = next; save(KEYS.products, products); renderProducts(); toast("Peça publicada no catálogo."); } });
  $("#catalog-search").addEventListener("input", renderProducts); $("#catalog-sort").addEventListener("change", renderProducts);
  $("#market-search-button").addEventListener("click", searchMarkets); $("#market-query").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); searchMarkets(); } });
  document.querySelectorAll("[data-market]").forEach(link => { const key = link.dataset.market; link.href = marketUrl(key, "impressão 3D"); });
  $("#observation-form").addEventListener("submit", async event => { event.preventDefault(); if (!currentAdmin) { toast("Entre como administrador para registrar uma referência."); return; } const form = new FormData(event.currentTarget); const url = safeUrl(String(form.get("url") || "")); const price = Number(form.get("price")); const name = String(form.get("name") || "").trim(); if (!url || !name || !Number.isFinite(price) || price <= 0) { toast("Informe nome, preço válido e link HTTP ou HTTPS."); return; } if (observations.length >= 500) { toast("O limite de 500 observações foi atingido."); return; } const next = [...observations, { id: crypto.randomUUID(), name, price, market: String(form.get("market")), url, date: new Date().toISOString() }]; if (await writeRemote("observacoes", { items: next })) { observations = next; save(KEYS.observations, observations); event.currentTarget.reset(); renderObservations(); toast("Referência pública registrada com data e link."); } });
  buildAdminLogin();
  const dialog = $("#admin-dialog"); const openSettings = () => { renderSettings(); applyAdminAccess(); dialog.showModal(); }; $("#open-admin").addEventListener("click", openSettings); $("#footer-admin").addEventListener("click", openSettings);
  $("#admin-form").addEventListener("submit", async event => { if (event.submitter?.id !== "save-settings") return; event.preventDefault(); if (!currentAdmin) { toast("Entre como administrador antes de salvar."); return; } const social = [$("#social-one").value.trim(), $("#social-two").value.trim()]; if (social.some(url => url && !safeUrl(url))) { toast("Links sociais devem começar com http:// ou https://."); return; } const settings = { brand: $("#brand-name").value.trim().slice(0, 60) || config.brand, social }; if (await writeRemote("configuracoes", settings)) { remoteSettings = settings; save(KEYS.settings, settings); renderSettings(); toast("Contatos e identidade publicados no site."); dialog.close(); } });
  $("#export-data").addEventListener("click", () => { const content = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), products, observations, settings: settingsRead() }, null, 2); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type: "application/json" })); a.download = "forma3d-dados.json"; a.click(); URL.revokeObjectURL(a.href); });
  $("#import-data").addEventListener("change", event => { const file = event.target.files?.[0]; if (!file) return; if (!currentAdmin) { toast("Entre como administrador antes de importar."); event.target.value = ""; return; } if (file.size > 2_000_000) { toast("Arquivo acima do limite de 2 MB."); event.target.value = ""; return; } const reader = new FileReader(); reader.onload = async () => { try { const data = JSON.parse(String(reader.result)); if (!validImport(data)) throw new Error("invalid"); const settings = data.settings && typeof data.settings.brand === "string" ? data.settings : settingsRead(); if (!await writeRemote("catalogo", { items: data.products }) || !await writeRemote("observacoes", { items: data.observations }) || !await writeRemote("configuracoes", settings)) throw new Error("save"); products = data.products; observations = data.observations; remoteSettings = settings; save(KEYS.products, products); save(KEYS.observations, observations); save(KEYS.settings, settings); renderProducts(); renderObservations(); renderSettings(); toast("Dados importados e publicados."); } catch { toast("Arquivo inválido ou não foi possível publicar os dados."); } event.target.value = ""; }; reader.readAsText(file); });
  $("#year").textContent = String(new Date().getFullYear()); renderProducts(); renderObservations(); renderSettings(); compute(); applyAdminAccess(); bootRemote();
  const revealStyle = document.createElement("style"); revealStyle.textContent = ".reveal{opacity:0;transform:translateY(18px);transition:opacity .7s ease,transform .7s cubic-bezier(.2,.7,.2,1)}.reveal.is-visible{opacity:1;transform:translateY(0)}@media(prefers-reduced-motion:reduce){.reveal{opacity:1;transform:none;transition:none}}"; document.head.append(revealStyle);
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) { const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add("is-visible"); observer.unobserve(entry.target); } }), { threshold: 0.12 }); document.querySelectorAll(".section,.market-card,.cta-band,.stats").forEach(element => { element.classList.add("reveal"); observer.observe(element); }); }
})();
