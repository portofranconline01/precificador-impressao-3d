// Edição do site pelo administrador: textos, fotos e links da vitrine.
// Com o administrador logado aparece o botão "Editar site". No modo edição, cada texto, foto ou link
// fica destacado; clicar abre um campo para trocar. As mudanças só valem para o público ao clicar em "Salvar no site".
// Os valores ficam em configuracoes.data.site, com chaves geradas pela posição do elemento na página.
(() => {
  "use strict";
  const $ = (s, root = document) => root.querySelector(s);
  const SCOPE = "main, header.rh-header, footer.rh-footer, .rh-wa-float";
  // Partes montadas pelo catálogo ou pelo próprio sistema não são editadas aqui.
  const SKIP = "#product-grid, #chips, #result-count, #feed-status, #feed-sentinel, #empty-catalog, #year, #feature-bg, #feature-name, #feature-price, #feature-open, #scene-media, #kind-title, #kind-sub, #empty-title, #empty-text, #filters, .ui-drawer, [data-brand], [data-brand-mark], input, select, textarea, dialog, .cart-fab";
  const TEXT_TAGS = new Set(["H1", "H2", "H3", "H4", "H5", "H6", "P", "A", "BUTTON", "SPAN", "STRONG", "SMALL", "LI", "EM", "B", "I", "LABEL", "LEGEND", "FIGCAPTION", "DT", "DD", "TD", "TH"]);

  let access = null; // { upload(file), save(site) } quando o administrador está logado
  let editing = false;
  let saved = {};   // conteúdo publicado
  let draft = {};   // alterações ainda não salvas
  let active = null; // elemento aberto no editor

  // Chave estável: caminho de tags e posições (sem classes, que mudam com animações).
  function keyOf(el) {
    const parts = [];
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      let seg = node.tagName.toLowerCase() + (node.id ? `#${node.id}` : "");
      if (node.parentElement) {
        const same = [...node.parentElement.children].filter(c => c.tagName === node.tagName);
        seg += `:${same.indexOf(node)}`;
      }
      parts.unshift(seg);
    }
    return parts.join(">");
  }

  const inScope = el => el.closest(SCOPE) && !el.closest(SKIP) && !el.matches(SKIP) && !el.closest("dialog");
  const directText = el => [...el.childNodes].filter(n => n.nodeType === 3 && n.nodeValue.trim());
  const hasDirectText = el => TEXT_TAGS.has(el.tagName) && directText(el).length > 0;

  // Lista tudo que pode ser editado nesta página.
  function editables() {
    const out = [];
    document.querySelectorAll(`:is(${SCOPE}) *`).forEach(el => {
      if (!inScope(el)) return;
      if (el.tagName === "IMG" && !el.closest("#feature-bg")) out.push({ el, type: "img", key: `img:${keyOf(el)}` });
      else if (hasDirectText(el)) out.push({ el, type: "text", key: `txt:${keyOf(el)}` });
      if (el.tagName === "A" && el.getAttribute("href")) out.push({ el, type: "href", key: `href:${keyOf(el)}` });
    });
    return out;
  }

  // Texto de um elemento: os trechos soltos e as quebras de linha (<br>), sem mexer em ícones ou elementos internos.
  function textOf(el) {
    let out = "";
    el.childNodes.forEach(n => {
      if (n.nodeType === 3) out += n.nodeValue.replace(/\s+/g, " ");
      else if (n.nodeType === 1 && n.tagName === "BR") out += "\n";
    });
    return out.split("\n").map(line => line.trim()).filter(Boolean).join("\n");
  }

  // Troca o texto solto do elemento; as quebras de linha viram <br>, e ícones ou elementos internos ficam como estavam.
  function setText(el, value) {
    const kids = [...el.childNodes];
    const first = kids.find(n => n.nodeType === 3 && n.nodeValue.trim());
    if (!first) return;
    // O texto novo entra no lugar do primeiro trecho: antes do próximo elemento (ícone, por exemplo).
    const isText = n => n.nodeType === 3 || (n.nodeType === 1 && n.tagName === "BR");
    const ref = kids.slice(kids.indexOf(first) + 1).find(n => !isText(n)) || null;
    kids.forEach(n => { if (isText(n)) n.remove(); });
    const frag = document.createDocumentFragment();
    value.split("\n").forEach((line, i) => {
      if (i) frag.append(document.createElement("br"));
      frag.append(document.createTextNode(line));
    });
    el.insertBefore(frag, ref);
  }

  function applyOne(item, value) {
    if (value === undefined || value === null) return;
    if (item.type === "text") setText(item.el, value);
    if (item.type === "img") { item.el.src = value; item.el.removeAttribute("srcset"); }
    if (item.type === "href") item.el.href = value;
  }

  // Valor original de cada item (antes de qualquer alteração), para voltar ao padrão quando um valor não está salvo.
  const originals = new Map();
  const valueOf = item => (item.type === "text" ? textOf(item.el) : item.type === "img" ? item.el.getAttribute("src") : item.el.getAttribute("href"));

  // Aplica o conteúdo salvo; chamado ao carregar a página e ao descartar alterações.
  function apply(site) {
    saved = { ...(site || {}) };
    editables().forEach(item => {
      if (!originals.has(item.key)) originals.set(item.key, valueOf(item));
      applyOne(item, saved[item.key] ?? originals.get(item.key));
    });
    // Galeria da página inicial (chave "cena"): sem lista salva, volta para a foto padrão.
    window.P3DScene?.setMedia(saved.cena);
  }

  // ---------- Barra e editor ----------
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "se-toggle";
  toggle.textContent = "Editar site";
  toggle.hidden = true;

  const bar = document.createElement("div");
  bar.className = "se-bar";
  bar.hidden = true;
  bar.innerHTML = `<span class="se-count">Modo edição: clique em um texto, foto ou botão para trocar.</span>
    <div class="se-bar-actions"><button type="button" class="se-scene-open">Fotos e vídeos</button><button type="button" class="se-discard">Descartar</button><button type="button" class="se-save">Salvar no site</button><button type="button" class="se-exit">Sair</button></div>`;

  const dialog = document.createElement("dialog");
  dialog.className = "se-dialog";
  dialog.innerHTML = `<form method="dialog" class="se-form">
    <h3 class="se-title">Editar</h3>
    <label class="se-field se-text-field">Texto<textarea class="se-text" rows="3"></textarea></label>
    <label class="se-field se-href-field">Link (endereço)<input class="se-href" type="text" placeholder="https://..."></label>
    <div class="se-field se-img-field">
      <img class="se-preview" alt="">
      <label class="se-file-label">Trocar foto<input class="se-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif" hidden></label>
      <label class="se-field">ou cole o link da imagem<input class="se-src" type="url" placeholder="https://..."></label>
      <small class="se-status"></small>
    </div>
    <div class="se-actions"><button type="button" class="se-cancel">Cancelar</button><button type="button" class="se-apply">Aplicar</button></div>
  </form>`;

  document.body.append(toggle, bar, dialog);

  const count = () => Object.keys(draft).filter(k => draft[k] !== saved[k]).length;
  function refreshBar() {
    const n = count();
    bar.querySelector(".se-count").textContent = n
      ? `${n} ${n === 1 ? "alteração não salva" : "alterações não salvas"}. Salve para publicar no site.`
      : "Modo edição: clique em um texto, foto ou botão para trocar.";
    bar.querySelector(".se-save").disabled = n === 0;
    bar.querySelector(".se-discard").disabled = n === 0;
  }

  function markEditables() {
    document.querySelectorAll("[data-se]").forEach(el => { el.removeAttribute("data-se"); });
    editables().forEach(item => item.el.setAttribute("data-se", item.type));
  }

  function enter() {
    editing = true;
    draft = { ...saved };
    markEditables();
    document.documentElement.classList.add("se-on");
    bar.hidden = false;
    toggle.textContent = "Sair da edição";
    refreshBar();
  }
  function exit() {
    editing = false;
    document.documentElement.classList.remove("se-on");
    document.querySelectorAll("[data-se]").forEach(el => el.removeAttribute("data-se"));
    bar.hidden = true;
    toggle.textContent = "Editar site";
    // Desfaz alterações não salvas na tela.
    apply(saved);
  }

  // Clique no modo edição: abre o editor do item, sem acionar o botão ou link.
  document.addEventListener("click", event => {
    if (!editing) return;
    const target = event.target;
    if (target.closest(".se-toggle, .se-bar, dialog")) return;
    const hit = target.closest("[data-se]");
    if (!hit && target.closest(SCOPE)) { event.preventDefault(); event.stopPropagation(); return; }
    if (!hit) return;
    event.preventDefault();
    event.stopPropagation();
    open(hit);
  }, true);

  function open(el) {
    const item = editables().find(i => i.el === el);
    if (!item) return;
    active = item;
    const hrefKey = el.tagName === "A" ? `href:${keyOf(el)}` : null;
    const f = s => dialog.querySelector(s);
    f(".se-title").textContent = item.type === "img" ? "Trocar foto" : el.tagName === "A" ? "Editar botão ou link" : "Editar texto";
    f(".se-text-field").hidden = item.type !== "text" && !(el.tagName === "A" && hasDirectText(el));
    f(".se-text").value = item.type === "text" ? (draft[item.key] ?? textOf(el)) : (draft[item.key] ?? textOf(el));
    f(".se-href-field").hidden = !hrefKey;
    f(".se-href").value = hrefKey ? (draft[hrefKey] ?? el.getAttribute("href")) : "";
    f(".se-img-field").hidden = item.type !== "img";
    if (item.type === "img") {
      f(".se-preview").src = draft[item.key] ?? el.src;
      f(".se-src").value = "";
      f(".se-status").textContent = "";
    }
    dialog.showModal();
  }

  dialog.querySelector(".se-cancel").addEventListener("click", () => dialog.close());
  dialog.querySelector(".se-apply").addEventListener("click", () => {
    if (!active) return dialog.close();
    const { el, type, key } = active;
    if (type === "img") {
      const src = dialog.querySelector(".se-src").value.trim();
      if (src) {
        if (!/^https?:\/\//i.test(src)) { dialog.querySelector(".se-status").textContent = "Use um link que comece com https://"; return; }
        draft[key] = src;
      }
    } else {
      const text = dialog.querySelector(".se-text").value;
      if (!dialog.querySelector(".se-text-field").hidden) draft[`txt:${keyOf(el)}`] = text.trim() || textOf(el);
      if (el.tagName === "A" && dialog.querySelector(".se-href-field").hidden === false) {
        const href = dialog.querySelector(".se-href").value.trim();
        if (href) draft[`href:${keyOf(el)}`] = href;
      }
    }
    applyDraft(el, type);
    dialog.close();
    refreshBar();
  });

  // Mostra na tela o que foi escrito no rascunho, sem salvar ainda.
  function applyDraft(el, type) {
    const k = type === "img" ? `img:${keyOf(el)}` : type === "href" ? `href:${keyOf(el)}` : `txt:${keyOf(el)}`;
    if (draft[k] === undefined) return;
    if (type === "img") el.src = draft[k];
    else if (type === "href") el.href = draft[k];
    else setText(el, draft[k]);
    if (el.tagName === "A") {
      const h = draft[`href:${keyOf(el)}`];
      if (h) el.href = h;
    }
  }

  dialog.querySelector(".se-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file || !active || !access) return;
    const status = dialog.querySelector(".se-status");
    status.textContent = "Enviando foto…";
    try {
      const url = await access.upload(file);
      dialog.querySelector(".se-preview").src = url;
      dialog.querySelector(".se-src").value = url;
      status.textContent = "Foto enviada. Clique em Aplicar.";
    } catch (err) {
      status.textContent = err.message || "Não foi possível enviar a foto.";
    }
  });

  // Mesmo que o campo de link seja preenchido sem apertar Enter, a foto segue o link.
  dialog.querySelector(".se-src").addEventListener("change", event => {
    const src = event.target.value.trim();
    if (/^https?:\/\//i.test(src)) dialog.querySelector(".se-preview").src = src;
  });

  bar.querySelector(".se-discard").addEventListener("click", () => { draft = { ...saved }; apply(saved); markEditables(); refreshBar(); });
  bar.querySelector(".se-exit").addEventListener("click", () => { if (count() && !confirm("Sair sem salvar as alterações?")) return; exit(); });
  bar.querySelector(".se-save").addEventListener("click", async () => {
    if (!access) return;
    // Converte o rascunho em valores salvos, só para as chaves que mudaram.
    const next = { ...saved };
    Object.keys(draft).forEach(k => { if (draft[k] !== saved[k]) next[k] = draft[k]; });
    const ok = await access.save(next);
    if (!ok) return;
    saved = next;
    toggle.textContent = "Sair da edição";
    refreshBar();
  });

  toggle.addEventListener("click", () => (editing ? exit() : enter()));

  // Chamado pelo app.js quando o acesso muda (entrou ou saiu do admin).
  function setAccess(admin, api) {
    access = admin ? api : null;
    toggle.hidden = !admin;
    const entry = $("#admin-edit-site");
    if (entry) {
      entry.hidden = !admin;
      entry.onclick = () => { $("#admin-dialog")?.close(); if (!editing) enter(); window.scrollTo({ top: 0 }); };
    }
    if (!admin && editing) exit();
  }

  // ---------- Galeria de fotos e vídeos da página inicial ----------
  const sceneDialog = document.createElement("dialog");
  sceneDialog.className = "se-dialog";
  sceneDialog.innerHTML = `<form method="dialog" class="se-form">
    <h3 class="se-title">Fotos e vídeos da página inicial</h3>
    <p class="se-help">Eles aparecem um após o outro conforme a página rola. Até 8 itens.</p>
    <ul class="se-scene-list"></ul>
    <div class="se-scene-add">
      <label class="se-file-label">Enviar foto<input class="se-scene-img-file" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif" hidden></label>
      <label class="se-file-label">Enviar vídeo (MP4, WEBM ou MOV, até 50 MB)<input class="se-scene-vid-file" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" hidden></label>
      <label class="se-field">Ou cole o link de uma foto ou de um vídeo .mp4<input class="se-scene-link" type="url" placeholder="https://..."></label>
      <button type="button" class="se-scene-add-link">Adicionar link</button>
      <small class="se-status"></small>
    </div>
    <div class="se-actions"><button type="button" class="se-cancel">Cancelar</button><button type="button" class="se-scene-apply">Aplicar</button></div>
  </form>`;
  document.body.append(sceneDialog);

  const DEFAULT_SCENE = [{ type: "img", url: "fotos-home/impressao-3d.jpg" }];
  let sceneList = [];
  const sceneQ = s => sceneDialog.querySelector(s);
  const MAX_SCENE = 8;
  const isVideoUrl = url => /\.(mp4|webm|mov)(\?|$)/i.test(url);
  const sceneStatus = text => { sceneQ(".se-status").textContent = text; };

  function renderScene() {
    const list = sceneQ(".se-scene-list");
    list.replaceChildren();
    if (!sceneList.length) { const li = document.createElement("li"); li.textContent = "Nenhum item. Adicione uma foto ou vídeo."; list.append(li); }
    sceneList.forEach((m, i) => {
      const li = document.createElement("li");
      const video = m.type === "video" || isVideoUrl(m.url);
      const thumb = document.createElement(video ? "video" : "img");
      thumb.src = m.url;
      if (video) { thumb.muted = true; thumb.preload = "metadata"; } else thumb.alt = "";
      const name = document.createElement("span");
      name.textContent = `${i + 1}. ${video ? "Vídeo" : "Foto"}: ${m.url.split("/").pop().split("?")[0].slice(0, 40)}`;
      const move = (dir, label) => {
        const b = document.createElement("button"); b.type = "button"; b.textContent = label;
        b.setAttribute("aria-label", dir < 0 ? "Subir" : "Descer");
        b.addEventListener("click", () => { const j = i + dir; if (j < 0 || j >= sceneList.length) return; [sceneList[i], sceneList[j]] = [sceneList[j], sceneList[i]]; renderScene(); });
        return b;
      };
      const del = document.createElement("button"); del.type = "button"; del.textContent = "×"; del.setAttribute("aria-label", "Remover");
      del.addEventListener("click", () => { sceneList.splice(i, 1); renderScene(); });
      li.append(thumb, name, move(-1, "↑"), move(1, "↓"), del);
      list.append(li);
    });
  }

  function addScene(url) {
    if (sceneList.length >= MAX_SCENE) { sceneStatus(`Limite de ${MAX_SCENE} itens.`); return false; }
    if (!/^https?:\/\//i.test(url)) { sceneStatus("Use um link que comece com https://"); return false; }
    sceneList.push({ type: isVideoUrl(url) ? "video" : "img", url });
    renderScene();
    return true;
  }

  function openScene() {
    const current = draft.cena || saved.cena || DEFAULT_SCENE;
    sceneList = current.map(m => ({ ...m }));
    sceneQ(".se-scene-link").value = "";
    sceneStatus("");
    renderScene();
    sceneDialog.showModal();
  }
  bar.querySelector(".se-scene-open").addEventListener("click", openScene);
  sceneDialog.querySelector(".se-cancel").addEventListener("click", () => sceneDialog.close());
  sceneQ(".se-scene-add-link").addEventListener("click", () => {
    const v = sceneQ(".se-scene-link").value.trim();
    if (addScene(v)) sceneQ(".se-scene-link").value = "";
  });
  sceneQ(".se-scene-img-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file || !access) return;
    sceneStatus("Enviando foto…");
    try { addScene(await access.upload(file)); sceneStatus("Foto adicionada. Clique em Aplicar."); }
    catch (err) { sceneStatus(err.message || "Não foi possível enviar a foto."); }
    finally { event.target.value = ""; }
  });
  sceneQ(".se-scene-vid-file").addEventListener("change", async event => {
    const file = event.target.files?.[0];
    if (!file || !access?.uploadVideo) return;
    sceneStatus("Enviando vídeo…");
    try { addScene(await access.uploadVideo(file)); sceneStatus("Vídeo adicionado. Clique em Aplicar."); }
    catch (err) { sceneStatus(err.message || "Não foi possível enviar o vídeo."); }
    finally { event.target.value = ""; }
  });
  sceneQ(".se-scene-apply").addEventListener("click", () => {
    if (!sceneList.length) { sceneStatus("Adicione pelo menos uma foto ou vídeo."); return; }
    draft.cena = sceneList.map(m => ({ ...m }));
    window.P3DScene?.setMedia(draft.cena);
    refreshBar();
    sceneDialog.close();
  });

  window.P3DSite = { apply, setAccess };
})();
