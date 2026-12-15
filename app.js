(() => {
  "use strict";
  const $ = (s, root = document) => root.querySelector(s);
  const PAGE_SIZE = 9;
  const dbConfig = window.P3D_SUPABASE;
  const db = window.supabase && dbConfig ? window.supabase.createClient(dbConfig.url, dbConfig.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: "forma3d-auth" } }) : null;
  const money = value => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(value) ? value : 0);
  const numberPt = (value, digits = 1) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(Number.isFinite(value) ? value : 0);
  // Orçamentos vão direto para o WhatsApp comercial.
  const WHATSAPP = "5599981150506";
  const quoteLink = name => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Olá! Quero um orçamento do modelo: ${name}`)}`;
  // Lista de fotos do modelo (a primeira é a capa); aceita modelos antigos que só têm "image".
  const productImages = item => {
    const list = Array.isArray(item?.images) ? item.images : [];
    const all = [...list, item?.image].map(u => (typeof u === "string" ? u : "")).filter(Boolean);
    return [...new Set(all)].filter(u => /^https?:/i.test(u)).slice(0, 8);
  };
  const safeUrl = value => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } };

  let products = [];
  let view = [];
  let shown = 0;
  let activeCategory = "";
  // Abas da vitrine: "3d" (impressão 3D) e "croche". Peça sem tipo cadastrado conta como 3D.
  let activeKind = "3d";
  const kindOf = p => (p.kind === "croche" ? "croche" : "3d");
  const KIND_INTRO = { "3d": "Peças impressas em 3D", croche: "Peças de crochê" };
  const KIND_DESC = { "3d": "Modelo produzido em impressão 3D.", croche: "Peça feita à mão em crochê." };
  const KIND_FACT = { "3d": "Impresso em 3D camada a camada", croche: "Feito à mão, ponto a ponto" };
  const KIND_HEAD = {
    "3d": ["Impressão 3D", "Modelos prontos e personalizados, feitos sob encomenda."],
    croche: ["Crochê", "Peças feitas à mão, uma a uma. Escolha, adicione à sacola e finalize ali."],
  };
  function setKind(kind) {
    if (kind === activeKind) return;
    activeKind = kind;
    activeCategory = "";
    document.body.classList.toggle("kind-croche", kind === "croche");
    $("#kind-title").textContent = KIND_HEAD[kind][0];
    $("#kind-sub").textContent = KIND_HEAD[kind][1];
    $("#empty-title").textContent = kind === "croche" ? "Peças de crochê em breve." : "Novos modelos estão a caminho.";
    $("#empty-text").textContent = kind === "croche" ? "As peças feitas à mão aparecerão aqui." : "Os modelos disponíveis e seus valores aparecerão aqui.";
    document.querySelectorAll(".kind-tab").forEach(t => {
      const on = t.dataset.kind === kind;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", String(on));
    });
    renderProducts();
  }
  document.querySelectorAll(".kind-tab").forEach(t => t.addEventListener("click", () => setKind(t.dataset.kind)));
  // Cartões grandes na página inicial: trocam a vitrine e levam até as peças.
  document.querySelectorAll("[data-kind-go]").forEach(b => b.addEventListener("click", () => {
    setKind(b.dataset.kindGo);
    $("#colecao").scrollIntoView({ behavior: "smooth" });
  }));
  let featuredItem = null;
  let currentAdmin = null;
  let editId = null;
  let rates = null; // custos internos: visíveis somente para o administrador
  let settings = { brand: "Porto Franco Online", social: ["", ""] };
  // Nome da loja: vem da aba Identidade do admin e aparece no título, no cabeçalho, no rodapé e no visualizador.
  function applyBrand() {
    const brand = (settings.brand || "").trim() || "Porto Franco Online";
    const words = brand.split(/\s+/).filter(Boolean);
    const mark = (words.length > 1 ? words[0][0] + words[1][0] : brand.slice(0, 2)).toUpperCase();
    window.P3DBrand = brand;
    document.title = `${brand} — peças em 3D`;
    document.querySelectorAll("[data-brand]").forEach(el => { el.textContent = brand; });
    document.querySelectorAll("[data-brand-mark]").forEach(el => { el.textContent = mark; });
  }
  applyBrand();

  function toast(message) {
    const old = $(".toast");
    if (old) old.remove();
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    el.setAttribute("role", "status");
    // Com o painel aberto, o aviso precisa ficar dentro dele para aparecer por cima.
    (document.querySelector("dialog[open]") || document.body).append(el);
    setTimeout(() => el.remove(), 3200);
  }

  // Valor da peça: material + energia + máquina + mão de obra, com perdas, e depois a margem do administrador.
  function priceFor(grams, hours, r) {
    if (!r || !(grams > 0) || !(hours > 0)) return null;
    const material = grams * r.spool / 1000;
    // Energia: potência (W) ÷ 1000 × horas × R$/kWh. Só entra quando "Cobrar energia" está marcado.
    const energy = r.chargeEnergy === false ? 0 : r.watts / 1000 * hours * r.kwh;
    const machine = hours * r.machine;
    const cost = (material + energy + machine + r.labor) / (1 - r.waste / 100);
    const price = cost * (1 + r.markup / 100);
    return { material, energy, machine, labor: r.labor, cost, price: Math.round(price * 100) / 100 };
  }

  // A vitrine pública recebe só o que o cliente pode ver. Link de origem, gramas e horas ficam na tabela privada,
  // e o preço só vai para a vitrine quando o admin marca "Mostrar valor na vitrine".
  const publicItem = ({ source, grams, hours, showPrice, manualPrice, price, ...rest }) =>
    ({ ...rest, price: showPrice && Number.isFinite(price) ? price : null });
  // Ao ler a vitrine, descarta qualquer dado interno que tenha ficado salvo nela por versões antigas.
  const withoutSource = ({ source, grams, hours, showPrice, manualPrice, ...rest }) => rest;

  const internalRow = p => ({ id: p.id, url: p.source || null, grams: p.grams ?? null, hours: p.hours ?? null, show_price: !!p.showPrice, manual_price: Number.isFinite(p.manualPrice) ? p.manualPrice : null });
  const internalEmpty = row => !row.url && row.grams === null && row.hours === null && !row.show_price && row.manual_price === null;

  async function loadSources() {
    const { data, error } = await db.from("precificador3d_fontes").select("id,url,grams,hours,show_price,manual_price");
    if (error) return;
    const map = Object.fromEntries((data || []).map(row => [row.id, row]));
    products = products.map(p => {
      const row = map[p.id] || {};
      const grams = row.grams === null || row.grams === undefined ? null : Number(row.grams);
      const hours = row.hours === null || row.hours === undefined ? null : Number(row.hours);
      const manualPrice = row.manual_price === null || row.manual_price === undefined ? null : Number(row.manual_price);
      return { ...p, source: row.url || "", grams, hours, showPrice: !!row.show_price, manualPrice };
    });
  }

  // Recalcula o valor interno de cada peça com os custos atuais.
  function applyPrices() {
    products = products.map(p => {
      const calc = rates && p.grams && p.hours ? priceFor(p.grams, p.hours, rates) : null;
      return { ...p, price: Number.isFinite(p.manualPrice) ? p.manualPrice : (calc ? calc.price : null) };
    });
  }

  // Grava os dados internos (link, gramas, horas, mostrar valor) das peças informadas.
  async function saveInternal(items) {
    const rows = items.map(internalRow);
    const keep = rows.filter(r => !internalEmpty(r));
    const drop = rows.filter(internalEmpty).map(r => r.id);
    const results = [];
    if (keep.length) results.push(await db.from("precificador3d_fontes").upsert(keep));
    if (drop.length) results.push(await db.from("precificador3d_fontes").delete().in("id", drop));
    return !results.some(r => r.error);
  }

  async function persistCatalog(next) {
    if (!currentAdmin || !db) { toast("Entre na área administrativa para publicar modelos."); return false; }
    const { error } = await db.from(dbConfig.table).upsert({ id: "catalogo", data: { items: next.map(withoutSource) } });
    if (error) { toast("Não foi possível salvar no catálogo. Confira seu acesso."); return false; }
    products = next;
    renderProducts();
    return true;
  }

  // Troca a foto de capa direto pelo cartão: a nova foto vira a capa e as outras fotos continuam.
  const cardPhotoInput = document.createElement("input");
  cardPhotoInput.type = "file";
  cardPhotoInput.accept = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif";
  cardPhotoInput.hidden = true;
  document.body.append(cardPhotoInput);
  let cardPhotoTarget = null;
  cardPhotoInput.addEventListener("change", () => {
    const file = cardPhotoInput.files[0];
    if (file && cardPhotoTarget) replaceCover(cardPhotoTarget, file);
    cardPhotoTarget = null;
  });

  async function replaceCover(itemId, file) {
    const item = products.find(p => p.id === itemId);
    if (!item) return;
    if (!currentAdmin || !db) return toast("Entre na área administrativa para trocar a foto.");
    toast("Enviando foto…");
    try {
      const url = await uploadOnePhoto(file);
      const images = [url, ...productImages(item).slice(1).filter(u => u !== url)].slice(0, MAX_PHOTOS);
      const next = products.map(p => (p.id === itemId ? { ...p, image: url, images } : p));
      if (await persistCatalog(next)) toast("Foto de capa trocada.");
    } catch (error) {
      toast("Não foi possível trocar a foto: " + (error?.message || "erro desconhecido"));
    }
  }

  function createCard(item) {
    const card = document.createElement("article");
    card.className = "product-card";
    const imageWrap = document.createElement("div");
    imageWrap.className = "product-image";
    const placeholder = () => { const p = document.createElement("div"); p.className = "product-placeholder"; p.textContent = "◇"; return p; };
    const photos = productImages(item);
    const image = photos[0] || "";
    if (image) {
      const img = document.createElement("img");
      img.src = image;
      img.alt = item.name;
      img.loading = "lazy";
      img.onerror = () => img.replaceWith(placeholder());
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
    // Selos de mídia: quantidade de fotos e visualização 360°.
    const badges = document.createElement("div");
    badges.className = "product-badges";
    if (safeUrl(item.model3d || "")) badges.insertAdjacentHTML("beforeend", '<span class="badge-360">360°</span>');
    if (photos.length > 1) badges.insertAdjacentHTML("beforeend", `<span class="badge-photos">${photos.length} fotos</span>`);
    if (item.readyStock) badges.insertAdjacentHTML("beforeend", '<span class="badge-ready">Pronta entrega</span>');
    if (item.onOffer) badges.insertAdjacentHTML("beforeend", '<span class="badge-offer">Em oferta</span>');
    if (isNewItem(item)) badges.insertAdjacentHTML("beforeend", '<span class="badge-new">Novo</span>');
    if (badges.childElementCount) imageWrap.append(badges);
    const fav = document.createElement("button");
    fav.type = "button";
    fav.className = "product-fav";
    const liked = favorites.includes(item.id);
    fav.setAttribute("aria-pressed", String(liked));
    fav.setAttribute("aria-label", `Favoritar ${item.name}`);
    fav.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>';
    fav.addEventListener("click", event => { event.stopPropagation(); toggleFavorite(item.id); });
    imageWrap.append(fav);
    // Sacola: botão de compra do cartão (o pedido segue pelo WhatsApp).
    const cartBtn = document.createElement("button");
    cartBtn.type = "button";
    cartBtn.className = "product-cart";
    cartBtn.dataset.id = item.id;
    const inCart = window.P3DShop?.inCart(item.id) || false;
    cartBtn.setAttribute("aria-pressed", String(inCart));
    cartBtn.setAttribute("aria-label", `Adicionar à sacola: ${item.name}`);
    cartBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14l-1 13H6z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/></svg>';
    cartBtn.addEventListener("click", event => { event.stopPropagation(); window.P3DShop?.toggle(item); });
    imageWrap.append(cartBtn);
    const zoomHint = document.createElement("span");
    zoomHint.className = "product-zoom";
    zoomHint.textContent = "Ver detalhes";
    imageWrap.append(zoomHint);
    // Clique na foto ou no nome abre a janela com fotos ampliadas e visualização 3D.
    const openView = event => {
      if (event.target.closest(".product-edit, .product-delete, .product-photo, .product-fav, .product-cart")) return;
      openProductView(item);
    };
    imageWrap.addEventListener("click", openView);
    imageWrap.tabIndex = 0;
    imageWrap.setAttribute("role", "button");
    imageWrap.setAttribute("aria-label", `Ver detalhes de ${item.name}`);
    imageWrap.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openView(event); } });
    if (currentAdmin) {
      const edit = document.createElement("button");
      edit.className = "product-edit";
      edit.type = "button";
      edit.textContent = "Editar";
      edit.addEventListener("click", event => {
        event.stopPropagation();
        fillProductForm(item);
        // Abre a área administrativa já na aba da vitrine, com o formulário preenchido.
        selectTab("vitrine");
        const dialog = $("#admin-dialog");
        if (!dialog.open) dialog.showModal();
        $("#product-form").scrollIntoView({ block: "start" });
      });
      const del = document.createElement("button");
      del.className = "product-delete";
      del.type = "button";
      del.textContent = "×";
      del.setAttribute("aria-label", `Excluir ${item.name}`);
      del.addEventListener("click", () => deleteProduct(item));
      const photo = document.createElement("button");
      photo.className = "product-photo";
      photo.type = "button";
      photo.textContent = "Trocar foto";
      photo.addEventListener("click", event => {
        event.stopPropagation();
        cardPhotoTarget = item.id;
        cardPhotoInput.value = "";
        cardPhotoInput.click();
      });
      imageWrap.append(photo, edit, del);
    }
    const info = document.createElement("div");
    info.className = "product-info";
    const title = document.createElement("h3");
    title.textContent = item.name;
    title.addEventListener("click", () => openProductView(item));
    const desc = document.createElement("p");
    desc.textContent = item.description || KIND_DESC[kindOf(item)];
    const meta = document.createElement("div");
    meta.className = "product-meta";
    // O admin vê o valor só das peças marcadas para mostrar, igual ao cliente.
    if (Number.isFinite(item.price) && (!currentAdmin || item.showPrice)) {
      const label = document.createElement("span");
      label.innerHTML = "<small>VALOR</small>";
      const price = document.createElement("strong");
      price.textContent = money(item.price);
      label.append(price);
      const process = document.createElement("span");
      process.className = "product-process";
      process.textContent = currentAdmin && item.grams && item.hours ? `${numberPt(item.grams, 0)} g · ${numberPt(item.hours, 1)} h` : "";
      meta.append(label, process);
      const stockLine = document.createElement("span");
      stockLine.className = "product-stock";
      stockLine.textContent = Number.isInteger(item.stock) && item.stock > 0 ? `Em estoque: ${item.stock}` : "Sob encomenda";
      meta.append(stockLine);
    } else {
      const label = document.createElement("span");
      label.className = "product-onrequest";
      label.textContent = "Sob orçamento";
      meta.append(label);
    }
    const buy = document.createElement("button");
    buy.type = "button";
    buy.className = "product-buy";
    buy.textContent = "Adicionar à sacola";
    buy.setAttribute("aria-label", `Adicionar à sacola: ${item.name}`);
    buy.addEventListener("click", () => window.P3DShop?.buy(item));
    buy.hidden = !(Number.isFinite(item.price) && (!currentAdmin || item.showPrice));
    const quote = document.createElement("a");
    quote.className = "product-quote";
    quote.href = quoteLink(item.name);
    quote.target = "_blank";
    quote.rel = "noopener";
    quote.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z"/></svg>Entrar em contato';
    info.append(title, desc, meta, quote, buy);
    card.append(imageWrap, info);
    return card;
  }

  // Abre a janela de detalhes (product-view.js). Sem ela, abre a foto em nova aba.
  function openProductView(item) {
    const photos = productImages(item);
    const showsPrice = Number.isFinite(item.price) && (!currentAdmin || item.showPrice);
    const data = {
      id: item.id, kind: kindOf(item), priceValue: showsPrice ? item.price : 0, stock: Number.isInteger(item.stock) ? item.stock : null,
      name: item.name, description: item.description || "", category: item.category || "",
      photos, model3d: safeUrl(item.model3d || ""), videos: videosOf(item), price: showsPrice ? money(item.price) : "", quote: quoteLink(item.name),
    };
    if (window.P3DView) window.P3DView.open(data);
    else if (photos[0]) window.open(photos[0], "_blank", "noopener");
  }

  // Rolagem infinita: os modelos entram em blocos conforme a pessoa desce a página.
  function loadMore() {
    const grid = $("#product-grid");
    const next = view.slice(shown, shown + PAGE_SIZE);
    const fragment = document.createDocumentFragment();
    const cards = next.map(item => { const card = createCard(item); fragment.append(card); return card; });
    grid.append(fragment);
    shown += next.length;
    window.P3DMotion?.revealCards(cards);
    const status = $("#feed-status");
    if (!view.length) status.textContent = "";
    else if (shown >= view.length) status.textContent = `${view.length} ${view.length === 1 ? "modelo" : "modelos"} · fim da coleção`;
    else status.textContent = "Carregando mais modelos…";
  }

  const FAV_KEY = "pf3d-favoritos";
  const PRICE_RANGES = { "0-50": [0, 50], "50-100": [50, 100], "100-200": [100, 200], "200-": [200, Infinity] };
  const isNewItem = p => !!p.createdAt && Date.now() - new Date(p.createdAt).getTime() < 14 * 864e5;
  function loadFavorites() {
    try {
      const saved = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
      return Array.isArray(saved) ? saved.filter(id => typeof id === "string") : [];
    } catch { return []; }
  }
  let favorites = loadFavorites();
  function toggleFavorite(id) {
    favorites = favorites.includes(id) ? favorites.filter(x => x !== id) : [...favorites, id];
    try { localStorage.setItem(FAV_KEY, JSON.stringify(favorites)); } catch { /* sem armazenamento: vale só nesta visita */ }
    renderProducts();
  }

  function renderChips() {
    const wrap = $("#chips");
    const counts = new Map();
    const ofKind = products.filter(p => kindOf(p) === activeKind);
    ofKind.forEach(p => { if (p.category) counts.set(p.category, (counts.get(p.category) || 0) + 1); });
    const categories = [...counts.keys()].sort((a, b) => a.localeCompare(b, "pt-BR"));
    wrap.replaceChildren();
    [["", ofKind.length], ...categories.map(c => [c, counts.get(c)])].forEach(([cat, total]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", String(cat === activeCategory));
      b.className = "chip" + (cat === activeCategory ? " is-active" : "");
      b.textContent = `${cat || "Todas"} (${total})`;
      b.addEventListener("click", () => { activeCategory = cat; renderProducts(); });
      wrap.append(b);
    });
    wrap.hidden = categories.length === 0;
  }

  function matchesFilters(p, term) {
    if (kindOf(p) !== activeKind) return false;
    if (activeCategory && p.category !== activeCategory) return false;
    if (!`${p.name} ${p.description || ""} ${p.category || ""}`.toLocaleLowerCase("pt-BR").includes(term)) return false;
    if ($("#f-ready").checked && !p.readyStock) return false;
    if ($("#f-custom").checked && !p.customizable) return false;
    if ($("#f-offer").checked && !p.onOffer) return false;
    if ($("#f-fav").checked && !favorites.includes(p.id)) return false;
    const range = document.querySelector('input[name="price"]:checked')?.value;
    if (range && PRICE_RANGES[range]) {
      // Peças sem valor público ficam fora da faixa de preço.
      if (!Number.isFinite(p.price)) return false;
      const [min, max] = PRICE_RANGES[range];
      if (p.price < min || p.price >= max) return false;
    }
    return true;
  }

  function renderProducts() {
    const term = $("#catalog-search").value.trim().toLocaleLowerCase("pt-BR");
    const sort = $("#catalog-sort").value;
    view = products.filter(p => matchesFilters(p, term));
    // Sem valor público, a peça vai para o fim nas ordenações por preço.
    const priceOrder = (a, b, dir) => (Number.isFinite(a.price) ? 0 : 1) - (Number.isFinite(b.price) ? 0 : 1) || dir * ((a.price || 0) - (b.price || 0));
    if (sort === "name") view.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (sort === "price-asc") view.sort((a, b) => priceOrder(a, b, 1));
    if (sort === "price-desc") view.sort((a, b) => priceOrder(a, b, -1));
    if (sort === "recent") view.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    if (sort === "ready") view.sort((a, b) => (b.readyStock ? 1 : 0) - (a.readyStock ? 1 : 0) || (b.createdAt || "").localeCompare(a.createdAt || ""));
    $("#product-grid").replaceChildren();
    shown = 0;
    renderChips();
    const hasKind = products.some(p => kindOf(p) === activeKind);
    $("#empty-catalog").hidden = hasKind;
    $("#result-count").textContent = hasKind ? `${view.length} ${view.length === 1 ? "modelo" : "modelos"}` : KIND_INTRO[activeKind];
    if (hasKind && !view.length) {
      $("#feed-status").textContent = "Nenhum modelo encontrado com esse filtro.";
      return;
    }
    loadMore();
    renderFeature();
  }

  // Cena de destaque: usa a primeira peça com foto cadastrada.
  function renderFeature() {
    const item = products.find(p => productImages(p).length);
    const bg = $("#feature-bg");
    const open = $("#feature-open");
    if (!item) { bg.hidden = true; open.hidden = true; return; }
    featuredItem = item;
    bg.src = productImages(item)[0];
    bg.alt = item.name;
    bg.hidden = false;
    $("#feature-name").textContent = item.name;
    const showsPrice = Number.isFinite(item.price) && (!currentAdmin || item.showPrice);
    $("#feature-price").textContent = showsPrice ? money(item.price) : "Sob orçamento";
    // Peça com arquivo 3D abre girando em 360°.
    open.textContent = safeUrl(item.model3d || "") ? "Ver em 360°" : "Ver modelo";
    open.hidden = false;
  }
  $("#feature-open").addEventListener("click", () => { if (featuredItem) openProductView(featuredItem); });


  function fillProductForm(item) {
    editId = item.id;
    $("#product-heading").textContent = "Editar modelo";
    $("#product-name").value = item.name || "";
    $("#product-description").value = item.description || "";
    $("#product-category").value = item.category || "";
    $("#product-image").value = "";
    formImages = productImages(item).slice(0, MAX_PHOTOS);
    formModel = safeUrl(item.model3d || "");
    updateCoverPreview();
    updateModelField();
    $("#product-source").value = item.source || "";
    $("#product-video").value = "";
    formVideos = videosOf(item);
    renderVideoList();
    $("#product-stock").value = Number.isInteger(item.stock) ? item.stock : "";
    updateSourceLink();
    $("#product-show-price").checked = !!item.showPrice;
    $("#product-kind").value = kindOf(item);
    $("#product-ready").checked = !!item.readyStock;
    $("#product-custom").checked = !!item.customizable;
    $("#product-offer").checked = !!item.onOffer;
    $("#product-grams").value = item.grams ?? "";
    $("#product-hours").value = item.hours ?? "";
    $("#product-submit").textContent = "Salvar alterações ↗";
    $("#product-delete").hidden = false;
    selectTab("vitrine");
    updatePreview();
    $("#product-name").focus();
  }

  // Link de abertura da página original, visível só dentro da área administrativa.
  function updateSourceLink() {
    const url = safeUrl($("#product-source").value.trim());
    const link = $("#product-source-open");
    link.hidden = !url;
    link.href = url || "#";
  }

  // ---- Capa do modelo: prévia e envio da foto para o Supabase Storage ----
  const COVER_BUCKET = "modelos";
  const COVER_MAX = 1400;

  // Fotos do modelo no formulário: a primeira é a capa.
  const MAX_PHOTOS = 8;
  let formImages = [];
  let formModel = "";

  function updateCoverPreview() {
    const list = $("#photo-list");
    list.replaceChildren();
    if (!formImages.length) {
      const empty = document.createElement("div");
      empty.className = "photo-empty";
      empty.textContent = "Sem fotos";
      list.append(empty);
    }
    formImages.forEach((url, i) => {
      const item = document.createElement("div");
      item.className = "photo-item";
      const img = document.createElement("img");
      img.src = url;
      img.alt = `Foto ${i + 1}`;
      item.append(img);
      if (i === 0) {
        const badge = document.createElement("span");
        badge.className = "photo-badge";
        badge.textContent = "Capa";
        item.append(badge);
      } else {
        const cover = document.createElement("button");
        cover.type = "button";
        cover.className = "photo-cover";
        cover.textContent = "Usar como capa";
        cover.addEventListener("click", () => { formImages.unshift(formImages.splice(i, 1)[0]); updateCoverPreview(); });
        item.append(cover);
      }
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "photo-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remover foto ${i + 1}`);
      remove.addEventListener("click", () => { formImages.splice(i, 1); updateCoverPreview(); });
      item.append(remove);
      list.append(item);
    });
  }

  function addImageUrl(raw) {
    const url = safeUrl((raw || "").trim());
    if (!url) return false;
    if (formImages.length >= MAX_PHOTOS) { toast(`Limite de ${MAX_PHOTOS} fotos por modelo.`); return false; }
    if (!formImages.includes(url)) formImages.push(url);
    updateCoverPreview();
    return true;
  }

  // Vídeos da peça: lista de links (YouTube, Vimeo ou .mp4) e arquivos enviados ao Supabase.
  const MAX_VIDEOS = 4;
  const VIDEO_TYPES = { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime" };
  let formVideos = [];
  function videosOf(item) {
    const list = Array.isArray(item.videos) ? item.videos : (item.video ? [item.video] : []);
    return list.map(url => safeUrl(url || "")).filter(Boolean).slice(0, MAX_VIDEOS);
  }
  function renderVideoList() {
    const list = $("#video-list");
    list.replaceChildren();
    if (!formVideos.length) {
      const empty = document.createElement("div");
      empty.className = "photo-empty";
      empty.textContent = "Sem vídeos";
      list.append(empty);
    }
    formVideos.forEach((url, i) => {
      const item = document.createElement("div");
      item.className = "photo-item video-item";
      const label = document.createElement("span");
      label.className = "video-url";
      label.textContent = `Vídeo ${i + 1}: ${url.replace(/^https?:\/\//, "").slice(0, 46)}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "photo-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `Remover vídeo ${i + 1}`);
      remove.addEventListener("click", () => { formVideos.splice(i, 1); renderVideoList(); });
      item.append(label, remove);
      list.append(item);
    });
  }
  function addVideoUrl(raw) {
    const url = safeUrl((raw || "").trim());
    if (!url) return false;
    if (formVideos.length >= MAX_VIDEOS) { toast(`Limite de ${MAX_VIDEOS} vídeos por modelo.`); return false; }
    if (!formVideos.includes(url)) formVideos.push(url);
    renderVideoList();
    return true;
  }
  // Envia um vídeo para o Supabase e devolve o link público (usado também pela galeria da página inicial).
  async function storeVideo(file) {
    if (!currentAdmin || !db) throw new Error("Entre na área administrativa para enviar vídeos.");
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!VIDEO_TYPES[ext]) throw new Error("Envie um vídeo MP4, WEBM ou MOV.");
    if (file.size > 50 * 1024 * 1024) throw new Error("O vídeo passa de 50 MB.");
    const path = `videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await db.storage.from(COVER_BUCKET).upload(path, file, { contentType: VIDEO_TYPES[ext], cacheControl: "31536000", upsert: false });
    if (error) throw error;
    return db.storage.from(COVER_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async function uploadVideo(file) {
    const status = $("#product-video-status");
    const button = $("#product-video-file").closest("label");
    if (!currentAdmin || !db) return toast("Entre na área administrativa para enviar vídeos.");
    if (!file) return;
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!VIDEO_TYPES[ext]) return toast("Envie um vídeo MP4, WEBM ou MOV.");
    if (file.size > 50 * 1024 * 1024) return toast("O vídeo passa de 50 MB. Comprima o arquivo ou use um link.");
    if (formVideos.length >= MAX_VIDEOS) return toast(`Limite de ${MAX_VIDEOS} vídeos por modelo.`);
    button.classList.add("is-busy");
    status.textContent = "Enviando vídeo…";
    try {
      const path = `videos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await db.storage.from(COVER_BUCKET).upload(path, file, { contentType: VIDEO_TYPES[ext], cacheControl: "31536000", upsert: false });
      if (error) throw error;
      formVideos.push(db.storage.from(COVER_BUCKET).getPublicUrl(path).data.publicUrl);
      renderVideoList();
      status.textContent = "Vídeo enviado. Clique em publicar ou salvar para aplicar no modelo.";
      toast("Vídeo enviado.");
    } catch (error) {
      status.textContent = "Não foi possível enviar o vídeo: " + (error?.message || "erro desconhecido");
    } finally {
      button.classList.remove("is-busy");
      $("#product-video-file").value = "";
    }
  }

  function updateModelField() {
    const name = formModel ? decodeURIComponent(formModel.split("/").pop()).replace(/^\d+-[a-z0-9]+-/, "") : "";
    $("#product-model-name").textContent = name ? `Arquivo: ${name}` : "Nenhum arquivo";
    $("#product-model-remove").hidden = !formModel;
  }

  const MODEL_TYPES = { stl: "model/stl", glb: "model/gltf-binary", "3mf": "model/3mf" };
  async function uploadModel(file) {
    if (!currentAdmin || !db) return toast("Entre na área administrativa para enviar o arquivo 3D.");
    if (!file) return;
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (!MODEL_TYPES[ext]) return toast("Envie um arquivo STL, GLB ou 3MF.");
    if (file.size > 50 * 1024 * 1024) return toast("O arquivo 3D passa de 50 MB.");
    const button = $("#model-button");
    button.classList.add("is-busy");
    $("#product-model-name").textContent = "Enviando arquivo 3D…";
    try {
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9.]+/g, "-").slice(-60);
      const path = `modelos3d/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;
      const { error } = await db.storage.from(COVER_BUCKET).upload(path, file, { contentType: MODEL_TYPES[ext], cacheControl: "31536000", upsert: false });
      if (error) throw error;
      formModel = db.storage.from(COVER_BUCKET).getPublicUrl(path).data.publicUrl;
      toast("Arquivo 3D enviado. Clique em publicar ou salvar para aplicar.");
    } catch (error) {
      toast("Não foi possível enviar o arquivo 3D: " + (error?.message || "erro desconhecido"));
    } finally {
      button.classList.remove("is-busy");
      $("#product-model-file").value = "";
      updateModelField();
    }
  }

  // Reduz fotos grandes para no máximo 1400 px e converte para WEBP (ou JPG), deixando a vitrine leve.
  // Fotos HEIC/HEIF (padrão do iPhone): o Safari abre direto; nos outros navegadores um conversor é carregado só quando preciso.
  const isHeic = file => /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name || "");
  let heicLib = null;
  function loadHeicLib() {
    heicLib ||= new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
      script.onload = () => window.heic2any ? resolve(window.heic2any) : reject(new Error("conversor HEIC indisponível"));
      script.onerror = () => { heicLib = null; reject(new Error("não foi possível carregar o conversor HEIC")); };
      document.head.append(script);
    });
    return heicLib;
  }
  async function decodeImage(file) {
    try {
      return await createImageBitmap(file);
    } catch (error) {
      if (!isHeic(file)) throw error;
      $("#product-image-status").textContent = "Convertendo foto HEIC…";
      const heic2any = await loadHeicLib();
      const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.92 });
      return createImageBitmap(Array.isArray(converted) ? converted[0] : converted);
    }
  }

  async function shrinkImage(file) {
    if (file.type === "image/gif") return { blob: file, ext: "gif", type: file.type };
    const bitmap = await decodeImage(file);
    const scale = Math.min(1, COVER_MAX / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const toBlob = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
    let blob = await toBlob("image/webp", 0.85);
    if (blob && blob.type === "image/webp") return { blob, ext: "webp", type: "image/webp" };
    blob = await toBlob("image/jpeg", 0.85);
    return { blob, ext: "jpg", type: "image/jpeg" };
  }

  async function uploadOnePhoto(file) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type) && !isHeic(file)) throw new Error(`${file.name}: formato não aceito`);
    if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name}: passa de 25 MB`);
    const { blob, ext, type } = await shrinkImage(file);
    if (!blob) throw new Error("não foi possível ler a imagem");
    if (blob.size > 5 * 1024 * 1024) throw new Error("a foto ficou maior que 5 MB mesmo reduzida");
    const path = `capas/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await db.storage.from(COVER_BUCKET).upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
    if (error) throw error;
    return db.storage.from(COVER_BUCKET).getPublicUrl(path).data.publicUrl;
  }

  async function uploadCover(fileList) {
    const status = $("#product-image-status");
    const button = $(".cover-button");
    if (!currentAdmin || !db) return toast("Entre na área administrativa para enviar fotos.");
    const files = [...(fileList || [])].slice(0, Math.max(0, MAX_PHOTOS - formImages.length));
    if (!files.length) return toast(formImages.length >= MAX_PHOTOS ? `Limite de ${MAX_PHOTOS} fotos por modelo.` : "Nenhuma foto escolhida.");
    button.classList.add("is-busy");
    const failed = [];
    for (const [i, file] of files.entries()) {
      status.textContent = `Enviando foto ${i + 1} de ${files.length}…`;
      try { addImageUrl(await uploadOnePhoto(file)); } catch (error) { failed.push(error?.message || file.name); }
    }
    button.classList.remove("is-busy");
    $("#product-image-file").value = "";
    status.textContent = failed.length
      ? `Algumas fotos falharam: ${failed.join("; ")}.`
      : "Fotos enviadas. Clique em publicar ou salvar para aplicar no modelo.";
    if (!failed.length) toast(files.length > 1 ? "Fotos enviadas." : "Foto enviada.");
  }

  function resetProductForm() {
    editId = null;
    $("#product-form").reset();
    updateSourceLink();
    formImages = [];
    formModel = "";
    formVideos = [];
    renderVideoList();
    $("#product-video-status").textContent = "MP4, WEBM ou MOV até 50 MB, ou um link do YouTube, Vimeo ou arquivo .mp4.";
    updateCoverPreview();
    updateModelField();
    $("#product-image-status").textContent = "JPG, PNG, WEBP ou HEIC. Pode escolher várias de uma vez ou arrastar para cá.";
    $("#product-heading").textContent = "Adicionar modelo";
    $("#product-submit").textContent = "Publicar modelo +";
    $("#product-delete").hidden = true;
    $("#product-kind").value = "3d";
    updatePreview();
  }

  // Exclui o modelo do catálogo (some da vitrine) e da lista de custos. Pede confirmação antes.
  async function deleteProduct(item) {
    if (!window.confirm(`Excluir "${item.name}" da vitrine? Essa ação não pode ser desfeita.`)) return false;
    if (!await persistCatalog(products.filter(p => p.id !== item.id))) return false;
    await db.from("precificador3d_fontes").delete().eq("id", item.id);
    renderPieceCosts();
    toast("Modelo removido da vitrine.");
    return true;
  }
  $("#product-delete").addEventListener("click", async () => {
    const item = products.find(p => p.id === editId);
    if (!item) return;
    if (await deleteProduct(item)) resetProductForm();
  });

  // Valor calculado ao vivo no formulário do modelo (custos e margem vêm da aba Custos e margem).
  function updatePreview() {
    const out = $("#product-price-live");
    const note = $("#product-price-note");
    const r = liveRates();
    const g = $("#product-grams").value, h = $("#product-hours").value;
    const calc = r ? priceFor(Number(g), Number(h), r) : null;
    out.textContent = calc ? money(calc.price) : "—";
    if (calc) note.textContent = `Material ${money(calc.material)} · Energia ${money(calc.energy)} · Máquina ${money(calc.machine)} · Custo ${money(calc.cost)} + margem de ${r.markup}%.`;
    else note.textContent = "Informe gramas e horas. O valor usa os custos e a margem da aba Custos e margem.";
  }

  // ---- Valor por peça (aba Custos e margem) ----
  function renderPieceCosts() {
    const box = $("#piece-costs");
    if (!box || !currentAdmin) return;
    const term = ($("#piece-filter").value || "").trim().toLowerCase();
    const list = products.filter(p => !term || p.name.toLowerCase().includes(term));
    box.replaceChildren();
    const head = document.createElement("div");
    head.className = "piece-row is-head";
    ["Peça", "Gramas", "Horas", "Valor manual", "Valor", "Mostrar"].forEach(t => { const s = document.createElement("span"); s.textContent = t; head.append(s); });
    box.append(head);
    if (!list.length) {
      const empty = document.createElement("p");
      empty.className = "muted";
      empty.textContent = products.length ? "Nenhuma peça com esse nome." : "Cadastre peças na aba Modelos.";
      box.append(empty);
      return;
    }
    list.forEach(p => {
      const row = document.createElement("div");
      row.className = "piece-row";
      row.dataset.id = p.id;
      const name = document.createElement("span");
      name.className = "piece-name";
      name.textContent = p.name;
      name.title = p.name;
      const grams = Object.assign(document.createElement("input"), { type: "number", min: ".1", step: ".1", value: p.grams ?? "", placeholder: "g" });
      grams.dataset.field = "grams";
      grams.setAttribute("aria-label", `Gramas de ${p.name}`);
      const hours = Object.assign(document.createElement("input"), { type: "number", min: ".01", step: ".01", value: p.hours ?? "", placeholder: "h" });
      hours.dataset.field = "hours";
      hours.setAttribute("aria-label", `Horas de ${p.name}`);
      const manual = Object.assign(document.createElement("input"), { type: "number", min: "1", step: "0.01", value: p.manualPrice ?? "", placeholder: "R$ fixo" });
      manual.dataset.field = "manual";
      manual.setAttribute("aria-label", `Valor manual de ${p.name}`);
      manual.title = "Opcional: se preencher, este valor substitui o calculado";
      const out = document.createElement("output");
      const show = Object.assign(document.createElement("input"), { type: "checkbox", checked: !!p.showPrice });
      show.dataset.field = "show";
      const showLabel = document.createElement("label");
      showLabel.append(show, "Sim");
      showLabel.title = "Mostrar valor na vitrine";
      const update = () => {
        const calc = priceFor(Number(grams.value), Number(hours.value), liveRates());
        const manualVal = manual.value === "" ? null : Number(manual.value);
        if (Number.isFinite(manualVal) && manualVal > 0) {
          out.textContent = money(manualVal);
          out.title = "Valor manual (substitui o calculado)";
          out.classList.remove("is-empty");
          return;
        }
        out.textContent = calc ? money(calc.price) : "Sem valor";
        out.title = calc ? `Material ${money(calc.material)} · Energia ${money(calc.energy)} · Máquina ${money(calc.machine)} · Custo ${money(calc.cost)}` : "Informe gramas e horas";
        out.classList.toggle("is-empty", !calc);
      };
      grams.addEventListener("input", update);
      hours.addEventListener("input", update);
      manual.addEventListener("input", update);
      row.addEventListener("recalc", update);
      update();
      row.append(name, grams, hours, manual, out, showLabel);
      box.append(row);
    });
  }

  // Lê os custos digitados na tela. Devolve null se algum valor estiver inválido.
  function readRatesForm() {
    const r = {
      spool: Number($("#rate-spool").value), watts: Number($("#rate-watts").value), kwh: Number($("#rate-kwh").value),
      machine: Number($("#rate-machine").value), labor: Number($("#rate-labor").value), waste: Number($("#rate-waste").value),
      markup: Number($("#rate-markup").value),
    };
    const ok = Object.values(r).every(Number.isFinite) && r.spool >= 0 && r.watts >= 0 && r.kwh >= 0 && r.machine >= 0 && r.labor >= 0 && r.waste >= 0 && r.waste < 90 && r.markup >= 0 && r.markup <= 1000;
    return ok ? { ...r, chargeEnergy: $("#rate-energy-on").checked } : null;
  }
  // Custos usados no cálculo ao vivo: o que está na tela; se estiver inválido, os últimos salvos.
  const liveRates = () => readRatesForm() || rates;

  function updateEnergyFields() {
    const on = $("#rate-energy-on").checked;
    $("#rate-watts").disabled = !on;
    $("#rate-kwh").disabled = !on;
    $("#energy-example").textContent = on
      ? `Exemplo: ${numberPt(Number($("#rate-watts").value) || 0, 0)} W em 2 h = ${numberPt((Number($("#rate-watts").value) || 0) / 1000 * 2, 2)} kWh × ${money(Number($("#rate-kwh").value) || 0)} = ${money((Number($("#rate-watts").value) || 0) / 1000 * 2 * (Number($("#rate-kwh").value) || 0))} de energia.`
      : "Energia não entra no valor das peças.";
  }

  // Ao mudar qualquer custo, os valores das peças são recalculados na hora.
  function refreshLivePrices() {
    updateEnergyFields();
    updatePreview();
    document.querySelectorAll("#piece-costs .piece-row[data-id]").forEach(row => row.dispatchEvent(new Event("recalc")));
  }

  async function saveRatesFromForm() {
    const next = readRatesForm();
    if (!next) { toast("Confira os custos. A perda deve ficar abaixo de 90% e a margem entre 0% e 1000%."); return false; }
    const { error } = await db.from("precificador3d_custos").upsert({ id: "padrao", data: next });
    if (error) { toast("Não foi possível salvar os custos."); return false; }
    rates = next;
    return true;
  }

  function fillRatesForm() {
    const r = rates || { spool: 95, watts: 120, kwh: 0.95, machine: 1.5, labor: 0, waste: 8, markup: 35, chargeEnergy: true };
    $("#rate-spool").value = r.spool;
    $("#rate-watts").value = r.watts;
    $("#rate-kwh").value = r.kwh;
    $("#rate-machine").value = r.machine;
    $("#rate-labor").value = r.labor;
    $("#rate-waste").value = r.waste;
    $("#rate-markup").value = r.markup;
    $("#rate-markup-value").textContent = `${r.markup}%`;
    $("#rate-energy-on").checked = r.chargeEnergy !== false;
    updateEnergyFields();
  }

  async function loadRates() {
    if (!db || !currentAdmin) { rates = null; return; }
    const { data, error } = await db.from("precificador3d_custos").select("data").eq("id", "padrao").maybeSingle();
    rates = !error && data?.data && Number.isFinite(data.data.spool) ? data.data : null;
    updatePreview();
  }

  async function loadData() {
    if (!db) return;
    const { data: { session } } = await db.auth.getSession();
    if (session?.user) await checkAdmin(session.user);
    const { data, error } = await db.from(dbConfig.table).select("id,data").in("id", ["catalogo", "configuracoes"]);
    if (error) throw error;
    const docs = Object.fromEntries((data || []).map(row => [row.id, row.data]));
    products = Array.isArray(docs.catalogo?.items)
      ? docs.catalogo.items.filter(p => p && typeof p.id === "string" && typeof p.name === "string" && (p.price === null || (Number.isFinite(p.price) && p.price >= 0 && p.price < 10000000))).slice(0, 2000).map(withoutSource)
      : [];
    if (docs.configuracoes && typeof docs.configuracoes.brand === "string") { settings = docs.configuracoes; applyBrand(); }
    window.P3DSite?.apply(settings.site || {});
    if (currentAdmin) await loadSources();
    await loadRates();
    if (currentAdmin) applyPrices();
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
    window.P3DSite?.setAccess(admin, { upload: file => uploadOnePhoto(file), uploadVideo: file => storeVideo(file), save: saveSite });
    window.P3DPainel?.setAccess(admin, db);
    if (admin) { fillRatesForm(); renderPieceCosts(); }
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
    grid.addEventListener("pointerout", event => {
      const card = event.target.closest?.(".product-card");
      if (card && !card.contains(event.relatedTarget)) { card.style.removeProperty("--rx"); card.style.removeProperty("--ry"); }
    });
  }

  function openAdmin() {
    renderSettings();
    applyAccess();
    selectTab("painel");
    $("#admin-dialog").showModal();
  }

  $("#product-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentAdmin) return toast("Entre na área administrativa.");
    const name = $("#product-name").value.trim();
    const description = $("#product-description").value.trim();
    const category = $("#product-category").value.trim();
    // Um link colado e não adicionado entra como foto ao salvar.
    const rawImage = $("#product-image").value.trim();
    if (rawImage && !addImageUrl(rawImage)) return toast("O link da imagem precisa ser HTTPS ou HTTP válido.");
    $("#product-image").value = "";
    const images = [...formImages];
    const image = images[0] || "";
    const rawSource = $("#product-source").value.trim();
    const source = safeUrl(rawSource);
    const rawVideo = $("#product-video").value.trim();
    if (rawVideo && !addVideoUrl(rawVideo)) return toast("Use um link de vídeo válido (https).");
    $("#product-video").value = "";
    const videos = [...formVideos];
    const rawStock = $("#product-stock").value.trim();
    const stock = rawStock === "" ? null : Number(rawStock);
    if (stock !== null && !(Number.isInteger(stock) && stock >= 0 && stock <= 9999)) return toast("Estoque: use um número inteiro de 0 a 9999.");
    if (rawSource && !source) return toast("O link da página original precisa ser HTTPS ou HTTP válido.");
    if (!name) return toast("Informe o nome do modelo.");
    // Gramas, horas e valor ficam na aba Custos e margem; aqui só se escolhe se o valor aparece.
    const previous = editId ? products.find(p => p.id === editId) : null;
    const showPrice = $("#product-show-price").checked;
    const gRaw = $("#product-grams").value, hRaw = $("#product-hours").value;
    const grams = gRaw === "" ? null : Number(gRaw);
    const hours = hRaw === "" ? null : Number(hRaw);
    if ((grams !== null && !(grams > 0 && grams < 100000)) || (hours !== null && !(hours > 0 && hours < 10000))) {
      return toast("Confira gramas e horas.");
    }
    // Se ainda não há custos salvos, salva os da aba Custos e margem para o valor ficar registrado.
    if (grams && hours && !rates && !await saveRatesFromForm()) return;
    const calc = rates && grams && hours ? priceFor(grams, hours, rates) : null;
    // Peça com valor manual (ex.: crochê, sem gramas e horas) também pode mostrar o valor.
    const hasManual = Number.isFinite(previous?.manualPrice);
    if (showPrice && !calc && !hasManual) return toast("Para mostrar o valor, informe gramas e horas da peça ou um valor manual.");
    const base = {
      id: editId || crypto.randomUUID(), name, description, category, image, images, model3d: formModel || "", source,
      grams, hours, price: calc ? calc.price : null, showPrice, video: videos[0] || "", videos, stock,
      kind: $("#product-kind").value === "croche" ? "croche" : "3d",
      readyStock: $("#product-ready").checked, customizable: $("#product-custom").checked, onOffer: $("#product-offer").checked,
      createdAt: previous?.createdAt || new Date().toISOString(),
    };
    const wasEditing = !!editId;
    const next = wasEditing ? products.map(p => p.id === editId ? base : p) : [base, ...products];
    if (next.length > 2000) return toast("O limite de 2000 modelos foi atingido.");
    if (await persistCatalog(next)) {
      if (!await saveInternal([base])) toast("Modelo salvo, mas não foi possível guardar os dados internos.");
      resetProductForm();
      renderPieceCosts();
      toast(wasEditing ? "Modelo atualizado na vitrine." : "Modelo publicado na vitrine.");
    }
  });

  // Cadastro em lista: uma linha por modelo (nome | imagem | página original | categoria).
  $("#import-run").addEventListener("click", async () => {
    if (!currentAdmin) return toast("Entre na área administrativa.");
    const lines = $("#import-list").value.split("\n").map(l => l.trim()).filter(Boolean);
    if (!lines.length) return toast("Cole pelo menos uma linha.");
    const added = [];
    const ignored = [];
    lines.forEach((line, i) => {
      const [name = "", image = "", source = "", category = ""] = line.split("|").map(s => s.trim());
      const img = image ? safeUrl(image) : "";
      const src = source ? safeUrl(source) : "";
      if (!name || (image && !img) || (source && !src)) { ignored.push(i + 1); return; }
      added.push({
        id: crypto.randomUUID(), name: name.slice(0, 100), description: "", category: category.slice(0, 50),
        image: img, source: src, grams: null, hours: null, price: null, showPrice: false, createdAt: new Date().toISOString(),
      });
    });
    if (!added.length) return toast("Nenhuma linha válida. Confira o formato Nome | imagem | página | categoria.");
    if (products.length + added.length > 2000) return toast("O limite de 2000 modelos seria ultrapassado.");
    if (!await persistCatalog([...added, ...products])) return;
    renderPieceCosts();
    const sources = added.filter(p => p.source).map(p => ({ id: p.id, url: p.source }));
    if (sources.length && (await db.from("precificador3d_fontes").upsert(sources)).error) {
      toast("Modelos cadastrados, mas não foi possível guardar os links de origem.");
    }
    $("#import-list").value = "";
    const note = ignored.length ? ` Linhas ignoradas: ${ignored.join(", ")}.` : "";
    toast(`${added.length} ${added.length === 1 ? "modelo cadastrado" : "modelos cadastrados"}.${note}`);
  });

  $("#product-source").addEventListener("input", updateSourceLink);
  $("#photo-add-link").addEventListener("click", () => {
    if (addImageUrl($("#product-image").value)) $("#product-image").value = "";
    else if ($("#product-image").value.trim()) toast("Cole um link de imagem válido (HTTPS ou HTTP).");
  });
  $("#product-image").addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); $("#photo-add-link").click(); } });
  $("#product-image-file").addEventListener("change", event => uploadCover(event.target.files));
  $("#product-model-file").addEventListener("change", event => uploadModel(event.target.files[0]));
  $("#product-video-file").addEventListener("change", event => uploadVideo(event.target.files[0]));
  $("#video-add-link").addEventListener("click", () => {
    if (addVideoUrl($("#product-video").value)) $("#product-video").value = "";
    else if ($("#product-video").value.trim()) toast("Use um link de vídeo válido (https).");
  });
  $("#product-video").addEventListener("keydown", event => { if (event.key === "Enter") { event.preventDefault(); $("#video-add-link").click(); } });
  $("#product-model-remove").addEventListener("click", () => { formModel = ""; updateModelField(); });
  // Também aceita arrastar a foto para o quadro da capa.
  const coverBox = $(".cover-box");
  coverBox.addEventListener("dragover", event => { event.preventDefault(); coverBox.classList.add("is-dragging"); });
  coverBox.addEventListener("dragleave", () => coverBox.classList.remove("is-dragging"));
  coverBox.addEventListener("drop", event => {
    event.preventDefault();
    coverBox.classList.remove("is-dragging");
    uploadCover(event.dataTransfer.files);
  });
  $("#piece-filter").addEventListener("input", renderPieceCosts);
  $("#product-grams").addEventListener("input", updatePreview);
  $("#product-hours").addEventListener("input", updatePreview);

  // Salva gramas, horas e "mostrar valor" de todas as peças listadas na aba Custos e margem.
  $("#save-pieces").addEventListener("click", async () => {
    if (!currentAdmin) return toast("Entre com uma conta administradora.");
    // Os custos da tela são salvos junto, para o valor bater com o que aparece na lista.
    if (!await saveRatesFromForm()) return;
    const rows = [...document.querySelectorAll("#piece-costs .piece-row[data-id]")];
    const changes = new Map();
    for (const row of rows) {
      const field = name => row.querySelector(`[data-field="${name}"]`);
      const g = field("grams").value, h = field("hours").value;
      const grams = g === "" ? null : Number(g);
      const hours = h === "" ? null : Number(h);
      const showPrice = field("show").checked;
      const pieceName = row.querySelector(".piece-name").textContent;
      const mv = field("manual").value;
      const manualPrice = mv === "" ? null : Number(mv);
      if (manualPrice !== null && !(manualPrice > 0 && manualPrice < 10000000)) return toast(`Confira o valor manual de "${pieceName}".`);
      if ((grams !== null && !(grams > 0 && grams < 100000)) || (hours !== null && !(hours > 0 && hours < 10000))) {
        return toast(`Confira gramas e horas de "${pieceName}".`);
      }
      if (showPrice && manualPrice === null && !(rates && priceFor(grams, hours, rates))) {
        return toast(`Para mostrar o valor de "${pieceName}", informe gramas e horas.`);
      }
      changes.set(row.dataset.id, { grams, hours, showPrice, manualPrice });
    }
    const touched = [];
    products = products.map(p => {
      const c = changes.get(p.id);
      if (!c) return p;
      const calc = rates && c.grams && c.hours ? priceFor(c.grams, c.hours, rates) : null;
      const next = { ...p, ...c, price: Number.isFinite(c.manualPrice) ? c.manualPrice : (calc ? calc.price : null) };
      touched.push(next);
      return next;
    });
    if (!await saveInternal(touched)) return toast("Não foi possível salvar os dados internos das peças.");
    if (!await persistCatalog(products)) return;
    renderPieceCosts();
    toast("Valores das peças salvos.");
  });

  $("#rates-form").addEventListener("submit", event => event.preventDefault());
  $("#rate-markup").addEventListener("input", () => { $("#rate-markup-value").textContent = `${$("#rate-markup").value}%`; });
  document.querySelectorAll("#rates-form input").forEach(input => {
    input.addEventListener("input", refreshLivePrices);
    input.addEventListener("change", refreshLivePrices);
  });

  // Salva os custos e recalcula o preço de todos os modelos com a nova margem.
  $("#save-rates").addEventListener("click", async () => {
    if (!currentAdmin) return toast("Entre com uma conta administradora.");
    if (!await saveRatesFromForm()) return;
    applyPrices();
    if (products.length && !(await persistCatalog(products))) return;
    renderPieceCosts();
    toast("Custos salvos e preços atualizados.");
    updatePreview();
  });

  $("#catalog-search").addEventListener("input", renderProducts);
  ["#f-ready", "#f-custom", "#f-offer", "#f-fav"].forEach(sel => $(sel).addEventListener("change", renderProducts));
  document.querySelectorAll('input[name="price"]').forEach(radio => radio.addEventListener("change", renderProducts));
  $("#filter-clear").addEventListener("click", () => {
    ["#f-ready", "#f-custom", "#f-offer", "#f-fav"].forEach(sel => { $(sel).checked = false; });
    document.querySelector('input[name="price"][value=""]').checked = true;
    activeCategory = "";
    $("#catalog-search").value = "";
    renderProducts();
  });
  // Atalhos de categoria: preenchem a busca e levam até os modelos.
  document.querySelectorAll("[data-search]").forEach(tile => tile.addEventListener("click", () => {
    $("#catalog-search").value = tile.dataset.search;
    activeCategory = "";
    renderProducts();
    $("#colecao").scrollIntoView({ behavior: "smooth" });
  }));
  $("#catalog-sort").addEventListener("change", renderProducts);

  const adminDialog = $("#admin-dialog");
  $("#open-admin").addEventListener("click", openAdmin);
  $("#open-admin-footer").addEventListener("click", openAdmin);
  $("#admin-form .dialog-close").addEventListener("click", () => adminDialog.close());
  adminDialog.addEventListener("click", event => { if (event.target === adminDialog) adminDialog.close(); });
  document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => selectTab(tab.dataset.tab)));

  // Mensagem clara para cada motivo de falha no login.
  function loginFail(message) {
    currentAdmin = null;
    applyAccess();
    $("#admin-auth-status").textContent = message;
    toast(message);
  }

  function loginErrorMessage(error) {
    const code = error?.code || "";
    const msg = (error?.message || "").toLowerCase();
    if (code === "invalid_credentials" || msg.includes("invalid login")) return "E-mail ou senha incorretos.";
    if (code === "email_not_confirmed" || msg.includes("not confirmed")) return "Este e-mail ainda não foi confirmado. Abra o link enviado por e-mail.";
    if (code === "over_request_rate_limit" || error?.status === 429) return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
    if (msg.includes("fetch") || msg.includes("network")) return "Sem conexão com o servidor. Verifique a internet.";
    return "Não foi possível entrar: " + (error?.message || "erro desconhecido") + ".";
  }

  let signingIn = false;
  async function signIn() {
    if (signingIn) return;
    const email = $("#admin-email").value.trim().toLowerCase();
    const password = $("#admin-password").value;
    if (!db) return toast("O site não conseguiu carregar a conexão com o banco. Recarregue a página.");
    if (!email || !password) return toast("Informe e-mail e senha.");
    const button = $("#admin-signin");
    signingIn = true;
    button.disabled = true;
    button.textContent = "Entrando…";
    try {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) return loginFail(loginErrorMessage(error));
      if (!await checkAdmin(data?.user)) {
        await db.auth.signOut();
        return loginFail("Login feito, mas esta conta não tem permissão de administrador.");
      }
      $("#admin-password").value = "";
      await loadData();
      toast("Área administrativa conectada.");
    } catch (error) {
      loginFail(loginErrorMessage(error));
    } finally {
      signingIn = false;
      button.disabled = false;
      button.textContent = "Entrar ↗";
    }
  }
  $("#admin-signin").addEventListener("click", signIn);
  // Enter nos campos de e-mail ou senha também faz o login.
  ["#admin-email", "#admin-password"].forEach(sel => $(sel).addEventListener("keydown", event => {
    if (event.key === "Enter") { event.preventDefault(); signIn(); }
  }));

  $("#admin-signout").addEventListener("click", async () => {
    await db?.auth.signOut();
    currentAdmin = null;
    rates = null;
    applyAccess();
    resetProductForm();
  });

  $("#save-settings").addEventListener("click", async () => {
    if (!currentAdmin) return toast("Entre com uma conta administradora.");
    const brand = $("#brand-name").value.trim().slice(0, 60) || "Porto Franco Online";
    const social = [$("#social-one").value.trim(), $("#social-two").value.trim()];
    if (social.some(url => url && !safeUrl(url))) return toast("Use links de redes sociais válidos.");
    // Mantém o conteúdo editado do site (settings.site) ao salvar a identidade.
    const next = { ...settings, brand, social };
    const { error } = await db.from(dbConfig.table).upsert({ id: "configuracoes", data: next });
    if (error) return toast("Não foi possível salvar as configurações.");
    settings = next;
    applyBrand();
    toast("Identidade atualizada.");
  });

  // Salva o conteúdo editado do site (textos, fotos e links) junto com a identidade.
  async function saveSite(site) {
    if (!currentAdmin) { toast("Entre com uma conta administradora."); return false; }
    const next = { ...settings, site };
    const { error } = await db.from(dbConfig.table).upsert({ id: "configuracoes", data: next });
    if (error) { toast("Não foi possível salvar o site. Confira seu acesso."); return false; }
    settings = next;
    toast("Site atualizado.");
    return true;
  }

  // Carrega o próximo bloco quando o sentinela entra na tela.
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting) && shown < view.length) loadMore();
    }, { rootMargin: "500px 0px" }).observe($("#feed-sentinel"));
  }

  $("#year").textContent = String(new Date().getFullYear());
  bindTilt();
  renderProducts();
  applyAccess();
  loadData().catch(() => toast("Não foi possível carregar a coleção compartilhada."));
  window.P3DPainel?.visita(db).catch(() => {});
})();
