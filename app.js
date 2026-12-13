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
  const safeUrl = value => { try { const url = new URL(value); return ["http:", "https:"].includes(url.protocol) ? url.href : ""; } catch { return ""; } };

  let products = [];
  let view = [];
  let shown = 0;
  let activeCategory = "";
  let currentAdmin = null;
  let editId = null;
  let rates = null; // custos internos: visíveis somente para o administrador
  let settings = { brand: "Porto Franco Online", social: ["", ""] };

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
    const energy = r.watts / 1000 * hours * r.kwh;
    const machine = hours * r.machine;
    const cost = (material + energy + machine + r.labor) / (1 - r.waste / 100);
    const price = cost * (1 + r.markup / 100);
    return { material, energy, machine, labor: r.labor, cost, price: Math.round(price * 100) / 100 };
  }

  // O link da página original (Bambu Studio) nunca vai para a vitrine pública.
  const withoutSource = ({ source, ...rest }) => rest;

  async function loadSources() {
    const { data, error } = await db.from("precificador3d_fontes").select("id,url");
    if (error) return;
    const map = Object.fromEntries((data || []).map(row => [row.id, row.url]));
    products = products.map(p => ({ ...p, source: map[p.id] || "" }));
  }

  async function persistCatalog(next) {
    if (!currentAdmin || !db) { toast("Entre na área administrativa para publicar modelos."); return false; }
    const { error } = await db.from(dbConfig.table).upsert({ id: "catalogo", data: { items: next.map(withoutSource) } });
    if (error) { toast("Não foi possível salvar no catálogo. Confira seu acesso."); return false; }
    products = next;
    renderProducts();
    return true;
  }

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
      del.addEventListener("click", async () => {
        if (!await persistCatalog(products.filter(p => p.id !== item.id))) return;
        await db.from("precificador3d_fontes").delete().eq("id", item.id);
        toast("Modelo removido da vitrine.");
      });
      imageWrap.append(edit, del);
    }
    const info = document.createElement("div");
    info.className = "product-info";
    const title = document.createElement("h3");
    title.textContent = item.name;
    const desc = document.createElement("p");
    desc.textContent = item.description || "Modelo produzido em impressão 3D.";
    const meta = document.createElement("div");
    meta.className = "product-meta";
    if (Number.isFinite(item.price)) {
      const label = document.createElement("span");
      label.innerHTML = "<small>VALOR</small>";
      const price = document.createElement("strong");
      price.textContent = money(item.price);
      label.append(price);
      const process = document.createElement("span");
      process.className = "product-process";
      process.textContent = item.grams && item.hours ? `${numberPt(item.grams, 0)} g · ${numberPt(item.hours, 1)} h` : "";
      meta.append(label, process);
    }
    const quote = document.createElement("a");
    quote.className = "product-quote";
    quote.href = quoteLink(item.name);
    quote.target = "_blank";
    quote.rel = "noopener";
    quote.textContent = "Orçamento no WhatsApp ↗";
    info.append(title, desc, meta, quote);
    card.append(imageWrap, info);
    return card;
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

  function renderChips() {
    const wrap = $("#chips");
    const categories = [...new Set(products.map(p => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
    wrap.replaceChildren();
    ["", ...categories].forEach(cat => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (cat === activeCategory ? " is-active" : "");
      b.textContent = cat || "Todos";
      b.addEventListener("click", () => { activeCategory = cat; renderProducts(); });
      wrap.append(b);
    });
    wrap.hidden = categories.length === 0;
  }

  function renderProducts() {
    const term = $("#catalog-search").value.trim().toLocaleLowerCase("pt-BR");
    const sort = $("#catalog-sort").value;
    view = products.filter(p => (!activeCategory || p.category === activeCategory) && `${p.name} ${p.description || ""} ${p.category || ""}`.toLocaleLowerCase("pt-BR").includes(term));
    if (sort === "name") view.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    if (sort === "price") view.sort((a, b) => a.price - b.price);
    if (sort === "recent") view.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    $("#product-grid").replaceChildren();
    shown = 0;
    renderChips();
    $("#empty-catalog").hidden = products.length > 0;
    if (products.length && !view.length) {
      $("#feed-status").textContent = "Nenhum modelo encontrado com esse filtro.";
      return;
    }
    loadMore();
  }

  function fillProductForm(item) {
    editId = item.id;
    $("#product-heading").textContent = "Editar modelo";
    $("#product-name").value = item.name || "";
    $("#product-description").value = item.description || "";
    $("#product-category").value = item.category || "";
    $("#product-image").value = item.image || "";
    updateCoverPreview();
    $("#product-source").value = item.source || "";
    updateSourceLink();
    $("#product-grams").value = item.grams ?? "";
    $("#product-hours").value = item.hours ?? "";
    $("#product-submit").textContent = "Salvar alterações ↗";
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

  function updateCoverPreview() {
    const url = safeUrl($("#product-image").value.trim());
    const img = $("#product-image-preview");
    img.hidden = !url;
    $("#product-image-empty").hidden = !!url;
    if (url) img.src = url; else img.removeAttribute("src");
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

  async function uploadCover(file) {
    const status = $("#product-image-status");
    const button = $(".cover-button");
    if (!currentAdmin || !db) return toast("Entre na área administrativa para enviar a capa.");
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type) && !isHeic(file)) return toast("Envie uma imagem JPG, PNG, WEBP, GIF ou HEIC.");
    if (file.size > 25 * 1024 * 1024) return toast("A foto passa de 25 MB. Escolha uma menor.");
    button.classList.add("is-busy");
    status.textContent = "Preparando a foto…";
    try {
      const { blob, ext, type } = await shrinkImage(file);
      if (!blob) throw new Error("não foi possível ler a imagem");
      if (blob.size > 5 * 1024 * 1024) throw new Error("a foto ficou maior que 5 MB mesmo reduzida");
      status.textContent = "Enviando…";
      const path = `capas/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { error } = await db.storage.from(COVER_BUCKET).upload(path, blob, { contentType: type, cacheControl: "31536000", upsert: false });
      if (error) throw error;
      const { data } = db.storage.from(COVER_BUCKET).getPublicUrl(path);
      $("#product-image").value = data.publicUrl;
      updateCoverPreview();
      status.textContent = "Capa enviada. Clique em publicar ou salvar para aplicar no modelo.";
      toast("Capa enviada.");
    } catch (error) {
      status.textContent = "Falha no envio: " + (error?.message || "erro desconhecido");
      toast("Não foi possível enviar a capa.");
    } finally {
      button.classList.remove("is-busy");
      $("#product-image-file").value = "";
    }
  }

  function resetProductForm() {
    editId = null;
    $("#product-form").reset();
    updateSourceLink();
    updateCoverPreview();
    $("#product-image-status").textContent = "JPG, PNG, WEBP ou HEIC. A foto é reduzida antes de enviar.";
    $("#product-heading").textContent = "Adicionar modelo";
    $("#product-submit").textContent = "Publicar modelo +";
    updatePreview();
  }

  function updatePreview() {
    const out = $("#product-price-preview");
    const detail = $("#product-price-detail");
    if (!rates) { out.textContent = "Defina os custos"; detail.textContent = "Aba Custos e margem."; return; }
    const gramsRaw = $("#product-grams").value;
    const hoursRaw = $("#product-hours").value;
    if (gramsRaw === "" && hoursRaw === "") { out.textContent = "Sem valor"; detail.textContent = "Só orçamento no WhatsApp."; return; }
    const r = priceFor(Number(gramsRaw), Number(hoursRaw), rates);
    if (!r) { out.textContent = "—"; detail.textContent = "Informe gramas e horas."; return; }
    out.textContent = money(r.price);
    detail.textContent = `Custo ${money(r.cost)} + margem de ${rates.markup}%`;
  }

  function fillRatesForm() {
    const r = rates || { spool: 95, watts: 120, kwh: 0.95, machine: 1.5, labor: 0, waste: 8, markup: 35 };
    $("#rate-spool").value = r.spool;
    $("#rate-watts").value = r.watts;
    $("#rate-kwh").value = r.kwh;
    $("#rate-machine").value = r.machine;
    $("#rate-labor").value = r.labor;
    $("#rate-waste").value = r.waste;
    $("#rate-markup").value = r.markup;
    $("#rate-markup-value").textContent = `${r.markup}%`;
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
    if (docs.configuracoes && typeof docs.configuracoes.brand === "string") settings = docs.configuracoes;
    if (currentAdmin) await loadSources();
    await loadRates();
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
    if (admin) fillRatesForm();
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
    selectTab("vitrine");
    $("#admin-dialog").showModal();
  }

  $("#product-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!currentAdmin) return toast("Entre na área administrativa.");
    const name = $("#product-name").value.trim();
    const description = $("#product-description").value.trim();
    const category = $("#product-category").value.trim();
    const rawImage = $("#product-image").value.trim();
    const image = safeUrl(rawImage);
    const rawSource = $("#product-source").value.trim();
    const source = safeUrl(rawSource);
    if (rawSource && !source) return toast("O link da página original precisa ser HTTPS ou HTTP válido.");
    const gramsRaw = $("#product-grams").value;
    const hoursRaw = $("#product-hours").value;
    const grams = gramsRaw === "" ? null : Number(gramsRaw);
    const hours = hoursRaw === "" ? null : Number(hoursRaw);
    if (!name) return toast("Informe o nome do modelo.");
    if (rawImage && !image) return toast("A imagem precisa usar um endereço HTTPS ou HTTP válido.");
    // Sem gramas e horas, o modelo fica sem valor e só mostra o orçamento no WhatsApp.
    const hasCost = grams !== null || hours !== null;
    if (hasCost && (!rates || !priceFor(grams, hours, rates))) return toast("Para calcular o valor, informe gramas e horas e defina os custos.");
    const calc = hasCost ? priceFor(grams, hours, rates) : null;
    const base = {
      id: editId || crypto.randomUUID(), name, description, category, image, source, grams, hours, price: calc ? calc.price : null,
      createdAt: editId ? products.find(p => p.id === editId)?.createdAt || new Date().toISOString() : new Date().toISOString(),
    };
    const next = editId ? products.map(p => p.id === editId ? base : p) : [base, ...products];
    if (next.length > 2000) return toast("O limite de 2000 modelos foi atingido.");
    if (await persistCatalog(next)) {
      const sourceSave = source
        ? await db.from("precificador3d_fontes").upsert({ id: base.id, url: source })
        : await db.from("precificador3d_fontes").delete().eq("id", base.id);
      if (sourceSave.error) toast("Modelo salvo, mas não foi possível guardar o link do Bambu Studio.");
      resetProductForm();
      toast(editId ? "Modelo atualizado na vitrine." : "Modelo publicado na vitrine.");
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
        image: img, source: src, grams: null, hours: null, price: null, createdAt: new Date().toISOString(),
      });
    });
    if (!added.length) return toast("Nenhuma linha válida. Confira o formato Nome | imagem | página | categoria.");
    if (products.length + added.length > 2000) return toast("O limite de 2000 modelos seria ultrapassado.");
    if (!await persistCatalog([...added, ...products])) return;
    const sources = added.filter(p => p.source).map(p => ({ id: p.id, url: p.source }));
    if (sources.length && (await db.from("precificador3d_fontes").upsert(sources)).error) {
      toast("Modelos cadastrados, mas não foi possível guardar os links de origem.");
    }
    $("#import-list").value = "";
    const note = ignored.length ? ` Linhas ignoradas: ${ignored.join(", ")}.` : "";
    toast(`${added.length} ${added.length === 1 ? "modelo cadastrado" : "modelos cadastrados"}.${note}`);
  });

  $("#product-source").addEventListener("input", updateSourceLink);
  $("#product-image").addEventListener("input", updateCoverPreview);
  $("#product-image-file").addEventListener("change", event => uploadCover(event.target.files[0]));
  // Também aceita arrastar a foto para o quadro da capa.
  const coverBox = $(".cover-box");
  coverBox.addEventListener("dragover", event => { event.preventDefault(); coverBox.classList.add("is-dragging"); });
  coverBox.addEventListener("dragleave", () => coverBox.classList.remove("is-dragging"));
  coverBox.addEventListener("drop", event => {
    event.preventDefault();
    coverBox.classList.remove("is-dragging");
    uploadCover(event.dataTransfer.files[0]);
  });
  $("#product-grams").addEventListener("input", updatePreview);
  $("#product-hours").addEventListener("input", updatePreview);

  $("#rates-form").addEventListener("submit", event => event.preventDefault());
  $("#rate-markup").addEventListener("input", () => { $("#rate-markup-value").textContent = `${$("#rate-markup").value}%`; });

  // Salva os custos e recalcula o preço de todos os modelos com a nova margem.
  $("#save-rates").addEventListener("click", async () => {
    if (!currentAdmin) return toast("Entre com uma conta administradora.");
    const next = {
      spool: Number($("#rate-spool").value), watts: Number($("#rate-watts").value), kwh: Number($("#rate-kwh").value),
      machine: Number($("#rate-machine").value), labor: Number($("#rate-labor").value), waste: Number($("#rate-waste").value),
      markup: Number($("#rate-markup").value),
    };
    const valid = Object.values(next).every(Number.isFinite) && next.spool >= 0 && next.watts >= 0 && next.kwh >= 0 && next.machine >= 0 && next.labor >= 0 && next.waste >= 0 && next.waste < 90 && next.markup >= 0 && next.markup <= 1000;
    if (!valid) return toast("Confira os custos. A perda deve ficar abaixo de 90% e a margem entre 0% e 1000%.");
    const { error } = await db.from("precificador3d_custos").upsert({ id: "padrao", data: next });
    if (error) return toast("Não foi possível salvar os custos.");
    rates = next;
    const recalculated = products.map(p => {
      const calc = p.grams && p.hours ? priceFor(p.grams, p.hours, rates) : null;
      return calc ? { ...p, price: calc.price } : p;
    });
    if (recalculated.length && !(await persistCatalog(recalculated))) return;
    toast("Custos salvos e preços atualizados.");
    updatePreview();
  });

  $("#catalog-search").addEventListener("input", renderProducts);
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
    const next = { brand, social };
    const { error } = await db.from(dbConfig.table).upsert({ id: "configuracoes", data: next });
    if (error) return toast("Não foi possível salvar as configurações.");
    settings = next;
    toast("Identidade atualizada.");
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
  applyAccess();
  loadData().catch(() => toast("Não foi possível carregar a coleção compartilhada."));
})();
