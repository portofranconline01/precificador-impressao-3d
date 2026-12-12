(() => {
  "use strict";
  const KEYS = { products: "forma3d.products.v1", observations: "forma3d.observations.v1", settings: "forma3d.settings.v1" };
  const config = window.FORMA3D_CONFIG;
  const $ = (selector, root = document) => root.querySelector(selector);
  const money = value => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(value) ? value : 0);
  const read = key => { try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; } };
  const settingsRead = () => { try { return { brand: config.brand, social: ["", ""], ...JSON.parse(localStorage.getItem(KEYS.settings) || "{}") }; } catch { return { brand: config.brand, social: ["", ""] }; } };
  let products = read(KEYS.products).filter(item => item && typeof item.name === "string").slice(0, 300);
  let observations = read(KEYS.observations).filter(item => item && typeof item.name === "string" && Number.isFinite(item.price)).slice(0, 500);
  let calculation = null;
  const save = (key, data) => { try { localStorage.setItem(key, JSON.stringify(data)); return true; } catch { toast("Não foi possível salvar. Verifique o espaço disponível neste navegador."); return false; } };
  function toast(message) { const old = $(".toast"); if (old) old.remove(); const el = document.createElement("div"); el.className = "toast"; el.textContent = message; document.body.append(el); setTimeout(() => el.remove(), 3000); }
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
      const remove = document.createElement("button"); remove.className = "delete-product"; remove.type = "button"; remove.setAttribute("aria-label", `Excluir ${item.name}`); remove.textContent = "×"; remove.addEventListener("click", () => { products = products.filter(p => p.id !== item.id); save(KEYS.products, products); renderProducts(); }); head.append(icon, remove);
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
      const aside = document.createElement("span"); const date = document.createElement("small"); date.textContent = new Intl.DateTimeFormat("pt-BR").format(new Date(item.date)); const remove = document.createElement("button"); remove.className = "delete-observation"; remove.type = "button"; remove.setAttribute("aria-label", "Excluir observação"); remove.textContent = "×"; remove.addEventListener("click", () => { observations = observations.filter(x => x.id !== item.id); save(KEYS.observations, observations); renderObservations(); }); aside.append(date, remove); row.append(name, price, market, link, aside); list.append(row);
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
  $("#save-product").addEventListener("click", () => { if (!calculation) compute(); if (!calculation) return; if (products.length >= 300) { toast("O limite local de 300 peças foi atingido."); return; } const item = { ...calculation, id: crypto.randomUUID(), createdAt: new Date().toISOString() }; products.push(item); if (save(KEYS.products, products)) { renderProducts(); toast("Peça adicionada ao catálogo neste navegador."); } });
  $("#catalog-search").addEventListener("input", renderProducts); $("#catalog-sort").addEventListener("change", renderProducts);
  $("#market-search-button").addEventListener("click", searchMarkets); $("#market-query").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); searchMarkets(); } });
  document.querySelectorAll("[data-market]").forEach(link => { const key = link.dataset.market; link.href = marketUrl(key, "impressão 3D"); });
  $("#observation-form").addEventListener("submit", event => { event.preventDefault(); const form = new FormData(event.currentTarget); const url = safeUrl(String(form.get("url") || "")); const price = Number(form.get("price")); const name = String(form.get("name") || "").trim(); if (!url || !name || !Number.isFinite(price) || price <= 0) { toast("Informe nome, preço válido e link HTTP ou HTTPS."); return; } if (observations.length >= 500) { toast("O limite local de 500 observações foi atingido."); return; } observations.push({ id: crypto.randomUUID(), name, price, market: String(form.get("market")), url, date: new Date().toISOString() }); if (save(KEYS.observations, observations)) { event.currentTarget.reset(); renderObservations(); toast("Preço de referência registrado com a data de hoje."); } });
  const dialog = $("#admin-dialog"); const openSettings = () => { renderSettings(); dialog.showModal(); }; $("#open-admin").addEventListener("click", openSettings); $("#footer-admin").addEventListener("click", openSettings);
  $("#admin-form").addEventListener("submit", event => { if (event.submitter?.id !== "save-settings") return; event.preventDefault(); const social = [$("#social-one").value.trim(), $("#social-two").value.trim()]; if (social.some(url => url && !safeUrl(url))) { toast("Links sociais devem começar com http:// ou https://."); return; } const settings = { brand: $("#brand-name").value.trim().slice(0, 60) || config.brand, social }; if (save(KEYS.settings, settings)) { renderSettings(); toast("Configuração local salva."); dialog.close(); } });
  $("#export-data").addEventListener("click", () => { const content = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), products, observations, settings: settingsRead() }, null, 2); const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([content], { type: "application/json" })); a.download = "forma3d-dados.json"; a.click(); URL.revokeObjectURL(a.href); });
  $("#import-data").addEventListener("change", event => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 2_000_000) { toast("Arquivo acima do limite de 2 MB."); event.target.value = ""; return; } const reader = new FileReader(); reader.onload = () => { try { const data = JSON.parse(String(reader.result)); if (!validImport(data)) throw new Error("invalid"); products = data.products; observations = data.observations; save(KEYS.products, products); save(KEYS.observations, observations); if (data.settings && typeof data.settings.brand === "string") save(KEYS.settings, data.settings); renderProducts(); renderObservations(); renderSettings(); toast("Dados importados neste navegador."); } catch { toast("Arquivo inválido ou estrutura incompatível."); } event.target.value = ""; }; reader.readAsText(file); });
  $("#year").textContent = String(new Date().getFullYear()); renderProducts(); renderObservations(); renderSettings(); compute();
  const revealStyle = document.createElement("style"); revealStyle.textContent = ".reveal{opacity:0;transform:translateY(18px);transition:opacity .7s ease,transform .7s cubic-bezier(.2,.7,.2,1)}.reveal.is-visible{opacity:1;transform:translateY(0)}@media(prefers-reduced-motion:reduce){.reveal{opacity:1;transform:none;transition:none}}"; document.head.append(revealStyle);
  if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) { const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add("is-visible"); observer.unobserve(entry.target); } }), { threshold: 0.12 }); document.querySelectorAll(".section,.market-card,.cta-band,.stats").forEach(element => { element.classList.add("reveal"); observer.observe(element); }); }
})();
