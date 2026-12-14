// Barra de navegação da vitrine: menu lateral, filtros em gaveta e sacola.
// A sacola não tem pagamento: o pedido é enviado para o WhatsApp.
(() => {
  "use strict";
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const CART_KEY = "pf3d-sacola";
  const WA_BASE = "https://wa.me/5599981150506?text=";
  const FILTER_IDS = ["#f-ready", "#f-custom", "#f-offer", "#f-fav"];

  // ---- Gavetas ----
  const overlay = $("#ui-overlay");
  const drawers = { menu: $("#menu-drawer"), cart: $("#cart-drawer"), filters: $("#filters") };
  let openName = null;
  function open(name) {
    closeAll(false);
    openName = name;
    drawers[name].classList.add("is-open");
    overlay.hidden = false;
    if (name === "filters") $("#filter-toggle").setAttribute("aria-expanded", "true");
    if (name === "menu") $("#open-menu").setAttribute("aria-expanded", "true");
    drawers[name].querySelector("button, a, input")?.focus();
  }
  function closeAll(restoreFocus = true) {
    if (!openName) return;
    const name = openName;
    drawers[name].classList.remove("is-open");
    openName = null;
    overlay.hidden = true;
    if (name === "filters") $("#filter-toggle").setAttribute("aria-expanded", "false");
    if (name === "menu") $("#open-menu").setAttribute("aria-expanded", "false");
    if (restoreFocus && name === "menu") $("#open-menu").focus();
  }
  overlay.addEventListener("click", () => closeAll());
  $$("[data-close]").forEach(b => b.addEventListener("click", () => closeAll()));
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeAll(); });

  // ---- Filtros ----
  const count = () => FILTER_IDS.filter(id => $(id).checked).length + (document.querySelector('input[name="price"]:checked')?.value ? 1 : 0);
  function refreshFilterCount() {
    const n = count();
    const badge = $("#filter-count");
    badge.hidden = n === 0;
    badge.textContent = String(n);
    const shown = parseInt($("#result-count").textContent, 10);
    $("#filter-apply-count").textContent = Number.isFinite(shown) ? `${shown} ${shown === 1 ? "modelo" : "modelos"}` : "modelos";
  }
  FILTER_IDS.forEach(id => $(id).addEventListener("change", refreshFilterCount));
  document.querySelectorAll('input[name="price"]').forEach(r => r.addEventListener("change", refreshFilterCount));
  $("#filter-clear").addEventListener("click", () => setTimeout(refreshFilterCount, 0));
  new MutationObserver(refreshFilterCount).observe($("#result-count"), { childList: true, characterData: true, subtree: true });
  $("#filter-toggle").addEventListener("click", () => open("filters"));
  $("#filter-apply").addEventListener("click", () => closeAll());

  // Vai ao catálogo com um conjunto de filtros pronto (usado pelo menu e pelos ícones).
  function goTo(preset) {
    $("#filter-clear").click();
    if (preset) { $(preset).checked = true; $(preset).dispatchEvent(new Event("change")); }
    $("#colecao").scrollIntoView({ behavior: "smooth" });
  }

  // ---- Menu lateral ----
  const menuGo = {
    all: () => goTo(null),
    ready: () => goTo("#f-ready"),
    custom: () => goTo("#f-custom"),
    offer: () => goTo("#f-offer"),
    favs: () => goTo("#f-fav"),
    croche: () => { goTo(null); document.querySelector('.kind-tab[data-kind="croche"]')?.click(); return; },
    admin: () => { closeAll(false); $("#open-admin").click(); return; },
  };
  $$("[data-go]").forEach(b => b.addEventListener("click", () => { closeAll(false); menuGo[b.dataset.go](); }));
  $("#open-menu").addEventListener("click", () => open("menu"));
  $("#open-favs").addEventListener("click", () => goTo("#f-fav"));
  // Categorias do menu espelham os chips do catálogo.
  const menuCats = $("#menu-cats");
  function syncMenuCats() {
    menuCats.replaceChildren();
    $$("#chips .chip").forEach((chip, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ui-menu-link";
      b.textContent = chip.textContent.replace(/\s*\(\d+\)$/, "");
      b.addEventListener("click", () => { closeAll(false); chip.click(); $("#colecao").scrollIntoView({ behavior: "smooth" }); });
      menuCats.append(b);
    });
  }
  new MutationObserver(syncMenuCats).observe($("#chips"), { childList: true });

  // ---- Sacola ----
  const MAX_QTY = 20;
  const normalizeItem = i => ({
    id: i.id,
    name: i.name,
    qty: Math.min(MAX_QTY, Math.max(1, Math.floor(Number(i.qty)) || 1)),
    price: Number.isFinite(i.price) && i.price > 0 ? i.price : null,
    stock: Number.isInteger(i.stock) && i.stock >= 0 ? i.stock : null,
  });
  function loadCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(saved) ? saved.filter(i => i && typeof i.id === "string" && typeof i.name === "string").map(normalizeItem) : [];
    } catch { return []; }
  }
  let cart = loadCart();
  const saveCart = () => { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* sem armazenamento */ } };
  const moneyBR = v => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
  const totalUnits = () => cart.reduce((sum, i) => sum + i.qty, 0);
  function splitText(item) {
    if (item.stock === null) return "Sob encomenda";
    const ready = Math.min(item.qty, item.stock);
    const order = item.qty - ready;
    if (ready === 0) return "Sob encomenda";
    return order > 0 ? `${ready} pronta(s) entrega + ${order} sob encomenda` : "Pronta entrega";
  }
  function cartLimit() { cartMsg.textContent = `Pedidos online aceitam até ${MAX_QTY} peças no total.`; }
  function changeQty(id, delta) {
    const item = cart.find(i => i.id === id);
    if (!item) return;
    if (delta > 0 && (item.qty >= MAX_QTY || totalUnits() >= MAX_QTY)) return cartLimit();
    item.qty = Math.max(1, item.qty + delta);
    saveCart();
    renderCart();
  }
  function addToCart(entry) {
    const existing = cart.find(i => i.id === entry.id);
    const want = Math.max(1, Math.min(MAX_QTY, Math.floor(Number(entry.qty)) || 1));
    const add = Math.min(want, MAX_QTY - totalUnits());
    if (add <= 0) { cartLimit(); open("cart"); return; }
    if (existing) existing.qty = Math.min(MAX_QTY, existing.qty + add);
    else cart.push(normalizeItem({ id: entry.id, name: entry.name, qty: add, price: entry.price, stock: entry.stock }));
    saveCart();
    renderCart();
    document.querySelectorAll(`.product-cart[data-id="${CSS.escape(entry.id)}"]`).forEach(b => b.setAttribute("aria-pressed", "true"));
  }
  function renderCart() {
    const list = $("#cart-list");
    list.replaceChildren();
    cart.forEach(item => {
      const li = document.createElement("li");
      li.className = "ui-cart-item";
      const info = document.createElement("div");
      const name = document.createElement("span");
      name.textContent = item.name;
      const split = document.createElement("small");
      split.className = "ui-cart-split";
      split.textContent = splitText(item);
      info.append(name, split);
      const qty = document.createElement("div");
      qty.className = "ui-cart-qty";
      const minus = document.createElement("button");
      minus.type = "button";
      minus.textContent = "−";
      minus.setAttribute("aria-label", `Diminuir ${item.name}`);
      minus.disabled = item.qty <= 1;
      minus.addEventListener("click", () => changeQty(item.id, -1));
      const count = document.createElement("output");
      count.textContent = String(item.qty);
      const plus = document.createElement("button");
      plus.type = "button";
      plus.textContent = "+";
      plus.setAttribute("aria-label", `Aumentar ${item.name}`);
      plus.disabled = item.qty >= MAX_QTY || totalUnits() >= MAX_QTY;
      plus.addEventListener("click", () => changeQty(item.id, 1));
      qty.append(minus, count, plus);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "rh-link";
      remove.textContent = "Remover";
      remove.setAttribute("aria-label", `Remover ${item.name} da sacola`);
      remove.addEventListener("click", () => P3DShop.toggle({ id: item.id, name: item.name }));
      li.append(info, qty, remove);
      list.append(li);
    });
    const priced = cart.length > 0 && cart.every(i => i.price !== null);
    const totalEl = $("#cart-total");
    totalEl.hidden = !priced;
    if (priced) totalEl.textContent = `Total: ${moneyBR(cart.reduce((sum, i) => sum + i.price * i.qty, 0))}`;
    $("#cart-empty").hidden = cart.length > 0;
    // Dados e pagamento só aparecem ao finalizar a compra, não ao adicionar peças.
    const checkoutArea = $("#cart-checkout-area");
    if (!cart.length) checkoutArea.hidden = true;
    $("#cart-finish").hidden = cart.length === 0 || !checkoutArea.hidden;
    const send = $("#cart-send");
    send.setAttribute("aria-disabled", String(cart.length === 0));
    send.href = cart.length ? WA_BASE + encodeURIComponent(`Olá! Quero fazer este pedido:\n${cart.map(i => `- ${i.qty}x ${i.name}`).join("\n")}`) : "#";
    const badge = $("#cart-count");
    badge.hidden = cart.length === 0;
    badge.textContent = String(totalUnits());
    $("#open-cart").setAttribute("aria-label", `Sacola, ${totalUnits()} ${totalUnits() === 1 ? "item" : "itens"}`);
    const fab = $("#cart-fab");
    fab.hidden = cart.length === 0;
    $("#cart-fab-count").textContent = String(totalUnits());
    $("#cart-fab-total").textContent = priced ? moneyBR(cart.reduce((sum, i) => sum + i.price * i.qty, 0)) : "";
  }
  $("#open-cart").addEventListener("click", () => open("cart"));
  $("#cart-fab").addEventListener("click", () => open("cart"));
  $("#cart-send").addEventListener("click", e => { if (!cart.length) e.preventDefault(); });

  // Pagamento: o servidor monta a cobrança com os preços do catálogo e devolve o link do Mercado Pago.
  const checkoutBtn = $("#cart-checkout");
  const mpPixBtn = $("#cart-mp-pix");
  const cartMsg = $("#cart-msg");
  async function startCheckout(metodo) {
    const cfg = window.P3D_SUPABASE;
    if (!cart.length || !cfg) return;
    const cliente = readCliente();
    if (!cliente) return;
    const btn = metodo === "mp_pix" ? mpPixBtn : checkoutBtn;
    const label = btn.textContent;
    cartMsg.textContent = "";
    btn.disabled = true;
    btn.textContent = "Abrindo pagamento…";
    try {
      const res = await fetch(`${cfg.url}/functions/v1/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.key },
        body: orderBody(metodo ? { metodo, cliente } : { cliente }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.init_point) throw new Error(data.error || "Não foi possível iniciar o pagamento.");
      location.href = data.init_point;
    } catch (err) {
      cartMsg.textContent = err instanceof TypeError ? "Pagamento online ainda não está ligado neste site. Use o WhatsApp por enquanto." : err.message;
      btn.disabled = false;
      btn.textContent = label;
    }
  }
  checkoutBtn.addEventListener("click", () => startCheckout(""));
  mpPixBtn.addEventListener("click", () => startCheckout("mp_pix"));
  const checkoutArea = $("#cart-checkout-area");
  $("#cart-finish").addEventListener("click", () => {
    checkoutArea.hidden = false;
    renderCart();
    $("#cli-nome").focus();
  });
  $("#cart-back").addEventListener("click", () => {
    checkoutArea.hidden = true;
    renderCart();
  });

  // Volta do Mercado Pago: mostra o resultado e esvazia a sacola quando o pagamento foi iniciado.
  const back = new URLSearchParams(location.search).get("pedido");
  if (back) {
    history.replaceState(null, "", location.pathname);
    const texts = {
      ok: "Obrigado! Assim que o Mercado Pago confirmar o pagamento, o pedido segue para produção.",
      pendente: "Pagamento pendente. Assim que for aprovado, o pedido segue para produção.",
      erro: "O pagamento não foi concluído. Você pode tentar de novo.",
    };
    if (back === "ok") { cart = []; saveCart(); renderCart(); }
    renderCart();
    open("cart");
    cartMsg.textContent = texts[back] || "";
  }

  // ---- Dados do cliente: validados aqui e de novo no servidor; guardados no navegador para não redigitar ----
  const CLI_KEY = "pf3d-cliente";
  const CLI_FIELDS = { nome: "cli-nome", cpf: "cli-cpf", email: "cli-email", tel: "cli-tel", cep: "cli-cep", rua: "cli-rua", numero: "cli-numero", compl: "cli-compl", bairro: "cli-bairro", cidade: "cli-cidade", uf: "cli-uf" };
  function loadCliente() {
    try {
      const saved = JSON.parse(localStorage.getItem(CLI_KEY) || "{}");
      Object.entries(CLI_FIELDS).forEach(([k, id]) => { if (typeof saved[k] === "string") $("#" + id).value = saved[k]; });
    } catch { /* sem dados salvos */ }
  }
  function readCliente() {
    const v = {};
    Object.entries(CLI_FIELDS).forEach(([k, id]) => { v[k] = $("#" + id).value.trim(); });
    const digits = s => s.replace(/\D/g, "");
    const cliente = { ...v, cpf: digits(v.cpf), tel: digits(v.tel), cep: digits(v.cep), uf: v.uf.toUpperCase() };
    const problems = [];
    if (cliente.nome.split(/\s+/).filter(Boolean).length < 2) problems.push("nome completo");
    if (cliente.cpf.length !== 11) problems.push("CPF");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cliente.email)) problems.push("e-mail");
    if (cliente.tel.length < 10 || cliente.tel.length > 11) problems.push("WhatsApp com DDD");
    if (cliente.cep.length !== 8) problems.push("CEP");
    if (!cliente.rua) problems.push("rua");
    if (!cliente.numero) problems.push("número");
    if (!cliente.bairro) problems.push("bairro");
    if (!cliente.cidade) problems.push("cidade");
    if (!/^[A-Za-z]{2}$/.test(cliente.uf)) problems.push("UF");
    if (problems.length) { cartMsg.textContent = `Confira: ${problems.join(", ")}.`; return null; }
    try { localStorage.setItem(CLI_KEY, JSON.stringify(v)); } catch { /* sem armazenamento */ }
    return cliente;
  }
  loadCliente();

  // ---- Pix próprio: código "copia e cola" (BR Code) com o valor do pedido ----
  const pixCfg = window.P3D_PIX || {};
  const pixBtn = $("#cart-pix");
  const pixPanel = $("#cart-pix-panel");
  pixBtn.hidden = !(pixCfg.key && pixCfg.name && pixCfg.city);
  const emv = (id, value) => id + String(value.length).padStart(2, "0") + value;
  const asciiText = (s, max) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ]/g, "").slice(0, max);
  function crc16(str) {
    let crc = 0xFFFF;
    for (let i = 0; i < str.length; i++) {
      crc ^= str.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) & 0xFFFF : (crc << 1) & 0xFFFF;
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }
  function pixCode(amount, txid) {
    const payload = emv("00", "01")
      + emv("26", emv("00", "br.gov.bcb.pix") + emv("01", pixCfg.key))
      + emv("52", "0000") + emv("53", "986")
      + emv("54", amount.toFixed(2)) + emv("58", "BR")
      + emv("59", asciiText(pixCfg.name, 25)) + emv("60", asciiText(pixCfg.city, 15))
      + emv("62", emv("05", txid)) + "6304";
    return payload + crc16(payload);
  }
  function orderBody(extra) {
    return JSON.stringify({ ...extra, items: cart.map(i => ({ id: i.id, qty: i.qty })), ids: cart.flatMap(i => Array(i.qty).fill(i.id)) });
  }
  pixBtn.addEventListener("click", async () => {
    const cfg = window.P3D_SUPABASE;
    if (!cart.length || !cfg) return;
    const cliente = readCliente();
    if (!cliente) return;
    cartMsg.textContent = "";
    pixBtn.disabled = true;
    pixBtn.textContent = "Gerando Pix…";
    try {
      const res = await fetch(`${cfg.url}/functions/v1/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.key },
        body: orderBody({ metodo: "pix", cliente }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.order) throw new Error(data.error || "Não foi possível gerar o Pix.");
      const code = pixCode(Number(data.total), data.order.replace(/-/g, "").slice(0, 25));
      $("#pix-amount").textContent = `Valor: ${moneyBR(Number(data.total))} · Pedido ${data.order.slice(0, 8)}`;
      $("#pix-code").value = code;
      $("#pix-wa").href = WA_BASE + encodeURIComponent(`Olá! Paguei o pedido ${data.order.slice(0, 8)} (${moneyBR(Number(data.total))}) por Pix. Segue o comprovante.`);
      pixPanel.hidden = false;
      cart = [];
      saveCart();
      renderCart();
    } catch (err) {
      cartMsg.textContent = err instanceof TypeError ? "Não foi possível conectar. Tente de novo ou use o WhatsApp." : err.message;
    } finally {
      pixBtn.disabled = false;
      pixBtn.textContent = "Pix direto (chave própria)";
    }
  });
  $("#pix-copy").addEventListener("click", async () => {
    const code = $("#pix-code");
    code.select();
    try { await navigator.clipboard.writeText(code.value); cartMsg.textContent = "Código Pix copiado."; }
    catch { document.execCommand("copy"); cartMsg.textContent = "Código Pix copiado."; }
  });

  // API usada pelo app.js ao montar cada cartão.
  window.P3DShop = {
    inCart: id => cart.some(i => i.id === id),
    // Comprar: põe a peça na sacola (1 unidade, ajustável lá) e abre a sacola.
    buy(item) {
      if (!cart.some(i => i.id === item.id)) {
        cart = [...cart, normalizeItem({ id: item.id, name: item.name, qty: 1, price: item.price, stock: item.stock })];
        saveCart();
        renderCart();
        document.querySelectorAll(`.product-cart[data-id="${CSS.escape(item.id)}"]`).forEach(b => b.setAttribute("aria-pressed", "true"));
      }
      open("cart");
    },
    toggle(item) {
      cart = cart.some(i => i.id === item.id) ? cart.filter(i => i.id !== item.id) : [...cart, normalizeItem({ id: item.id, name: item.name, qty: 1, price: item.price, stock: item.stock })];
      saveCart();
      renderCart();
      document.querySelectorAll(`.product-cart[data-id="${CSS.escape(item.id)}"]`).forEach(b => b.setAttribute("aria-pressed", String(this.inCart(item.id))));
    },
  };
  document.addEventListener("p3d:add", e => addToCart(e.detail));
  renderCart();
  syncMenuCats();
  refreshFilterCount();
})();
