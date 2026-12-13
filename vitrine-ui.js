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
  function loadCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      return Array.isArray(saved) ? saved.filter(i => i && typeof i.id === "string" && typeof i.name === "string") : [];
    } catch { return []; }
  }
  let cart = loadCart();
  const saveCart = () => { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* sem armazenamento */ } };
  function renderCart() {
    const list = $("#cart-list");
    list.replaceChildren();
    cart.forEach(item => {
      const li = document.createElement("li");
      li.className = "ui-cart-item";
      const name = document.createElement("span");
      name.textContent = item.name;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "rh-link";
      remove.textContent = "Remover";
      remove.setAttribute("aria-label", `Remover ${item.name} da sacola`);
      remove.addEventListener("click", () => P3DShop.toggle({ id: item.id, name: item.name }));
      li.append(name, remove);
      list.append(li);
    });
    $("#cart-empty").hidden = cart.length > 0;
    const send = $("#cart-send");
    send.setAttribute("aria-disabled", String(cart.length === 0));
    send.href = cart.length ? WA_BASE + encodeURIComponent(`Olá! Quero fazer este pedido:\n${cart.map(i => `- ${i.name}`).join("\n")}`) : "#";
    const badge = $("#cart-count");
    badge.hidden = cart.length === 0;
    badge.textContent = String(cart.length);
    $("#open-cart").setAttribute("aria-label", `Sacola, ${cart.length} ${cart.length === 1 ? "item" : "itens"}`);
  }
  $("#open-cart").addEventListener("click", () => open("cart"));
  $("#cart-send").addEventListener("click", e => { if (!cart.length) e.preventDefault(); });

  // Pagamento: o servidor monta a cobrança com os preços do catálogo e devolve o link do Mercado Pago.
  const checkoutBtn = $("#cart-checkout");
  const cartMsg = $("#cart-msg");
  checkoutBtn.addEventListener("click", async () => {
    const cfg = window.P3D_SUPABASE;
    if (!cart.length || !cfg) return;
    cartMsg.textContent = "";
    checkoutBtn.disabled = true;
    checkoutBtn.textContent = "Abrindo pagamento…";
    try {
      const res = await fetch(`${cfg.url}/functions/v1/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.key },
        body: JSON.stringify({ ids: cart.map(i => i.id) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.init_point) throw new Error(data.error || "Não foi possível iniciar o pagamento.");
      location.href = data.init_point;
    } catch (err) {
      cartMsg.textContent = err instanceof TypeError ? "Pagamento online ainda não está ligado neste site. Use o WhatsApp por enquanto." : err.message;
      checkoutBtn.disabled = false;
      checkoutBtn.textContent = "Pagar com Mercado Pago";
    }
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

  // API usada pelo app.js ao montar cada cartão.
  window.P3DShop = {
    inCart: id => cart.some(i => i.id === id),
    toggle(item) {
      cart = cart.some(i => i.id === item.id) ? cart.filter(i => i.id !== item.id) : [...cart, { id: item.id, name: item.name }];
      saveCart();
      renderCart();
      document.querySelectorAll(`.product-cart[data-id="${CSS.escape(item.id)}"]`).forEach(b => b.setAttribute("aria-pressed", String(this.inCart(item.id))));
    },
  };
  renderCart();
  syncMenuCats();
  refreshFilterCount();
})();
