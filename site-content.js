// Edição do site pelo administrador: textos, fotos e links da vitrine.
// Com o administrador logado aparece o botão "Editar site". No modo edição, o texto é escrito no próprio lugar,
// clicar numa foto troca a imagem e Shift+clique num link troca o endereço. As mudanças só valem para o público ao clicar em "Salvar no site".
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
  const HINT = "Modo edição: clique no texto para escrever e na foto para trocar. Shift+clique num link para trocar o endereço.";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "se-toggle";
  toggle.textContent = "Editar site";
  toggle.hidden = true;

  const bar = document.createElement("div");
  bar.className = "se-bar";
  bar.hidden = true;
  bar.innerHTML = `<span class="se-count">${HINT}</span>
    <div class="se-bar-actions"><button type="button" class="se-scene-open">Fotos e vídeos</button><button type="button" class="se-discard">Descartar</button><button type="button" class="se-save">Salvar no site</button><button type="button" class="se-exit">Sair</button></div>`;

  // Seletor de arquivo escondido: clicar numa foto da página abre direto a escolha da nova imagem.
  const photoInput = document.createElement("input");
  photoInput.type = "file";
  photoInput.accept = "image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.heic,.heif";
  photoInput.hidden = true;
  document.body.append(toggle, bar, photoInput);
  let photoTarget = null;

  // Alteração = valor do rascunho diferente do salvo (ou do original da página).
  const changedValue = k => draft[k] !== (saved[k] ?? originals.get(k));
  const count = () => Object.keys(draft).filter(changedValue).length;
  function refreshBar() {
    const n = count();
    bar.querySelector(".se-count").textContent = n
      ? `${n} ${n === 1 ? "alteração não salva" : "alterações não salvas"}. Salve para publicar no site.`
      : HINT;
    bar.querySelector(".se-save").disabled = n === 0;
    bar.querySelector(".se-discard").disabled = n === 0;
  }

  function clearEditables() {
    document.querySelectorAll("[data-se], [data-se-link]").forEach(el => {
      el.removeAttribute("data-se");
      el.removeAttribute("data-se-link");
      el.removeAttribute("contenteditable");
    });
  }

  // Marca cada texto (editável no lugar), foto e link da página.
  function markEditables() {
    clearEditables();
    editables().forEach(item => {
      if (item.type === "href") item.el.dataset.seLink = "1";
      else {
        item.el.dataset.se = item.type;
        if (item.type === "text") item.el.contentEditable = "true";
      }
    });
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
    clearEditables();
    bar.hidden = true;
    toggle.textContent = "Editar site";
    // Desfaz alterações não salvas na tela.
    apply(saved);
  }

  // Modo edição: a página não navega nem dispara botões. Foto abre a troca; Shift+clique num link troca o endereço.
  document.addEventListener("click", event => {
    if (!editing) return;
    const target = event.target;
    if (target.closest(".se-toggle, .se-bar, dialog")) return;
    if (!target.closest(SCOPE)) return;
    event.preventDefault();
    const photo = target.closest('[data-se="img"]');
    if (photo) {
      event.stopPropagation();
      if (!access) return;
      photoTarget = photo;
      photoInput.click();
      return;
    }
    const link = target.closest("[data-se-link]");
    if (event.shiftKey && link) editLink(link);
  }, true);

  // Texto: o que é digitado entra no rascunho na hora.
  document.addEventListener("input", event => {
    if (!editing) return;
    const el = event.target.closest?.('[data-se="text"]');
    if (!el) return;
    draft[`txt:${keyOf(el)}`] = textOf(el);
    refreshBar();
  });
  // Enter quebra a linha (vira <br>), sem criar blocos novos.
  document.addEventListener("keydown", event => {
    if (!editing || event.key !== "Enter" || !event.target.closest?.('[data-se="text"]')) return;
    event.preventDefault();
    document.execCommand("insertLineBreak");
  });
  // Colar entra só como texto simples.
  document.addEventListener("paste", event => {
    if (!editing || !event.target.closest?.('[data-se="text"]')) return;
    event.preventDefault();
    const text = (event.clipboardData?.getData("text/plain") || "").replace(/\s*\n+\s*/g, " ");
    document.execCommand("insertText", false, text);
  });
  // Ao sair do texto: se ficou vazio, volta ao original.
  document.addEventListener("focusout", event => {
    if (!editing) return;
    const el = event.target.closest?.('[data-se="text"]');
    if (!el) return;
    const key = `txt:${keyOf(el)}`;
    if (!textOf(el).trim()) {
      el.prepend(document.createTextNode("x"));
      setText(el, originals.get(key) ?? "");
    }
    draft[key] = textOf(el);
    refreshBar();
  });

  function setPhoto(el, url) {
    el.src = url;
    el.removeAttribute("srcset");
  }

  photoInput.addEventListener("change", async () => {
    const file = photoInput.files[0];
    const el = photoTarget;
    photoTarget = null;
    photoInput.value = "";
    if (!file || !el || !access) return;
    bar.querySelector(".se-count").textContent = "Enviando foto…";
    try {
      const url = await access.upload(file);
      draft[`img:${keyOf(el)}`] = url;
      setPhoto(el, url);
    } catch (err) {
      alert(err.message || "Não foi possível enviar a foto.");
    } finally {
      refreshBar();
    }
  });

  function editLink(el) {
    const key = `href:${keyOf(el)}`;
    const value = window.prompt("Endereço do link (começando com https://)", draft[key] ?? el.getAttribute("href") ?? "");
    if (value === null) return;
    const href = value.trim();
    if (!/^https?:\/\//i.test(href)) return alert("Use um endereço que comece com https://");
    draft[key] = href;
    el.href = href;
    refreshBar();
  }

  bar.querySelector(".se-discard").addEventListener("click", () => { draft = { ...saved }; apply(saved); markEditables(); refreshBar(); });
  bar.querySelector(".se-exit").addEventListener("click", () => { if (count() && !confirm("Sair sem salvar as alterações?")) return; exit(); });
  bar.querySelector(".se-save").addEventListener("click", async () => {
    if (!access) return;
    // Converte o rascunho em valores salvos, só para as chaves que mudaram.
    const next = { ...saved };
    Object.keys(draft).forEach(k => { if (changedValue(k)) next[k] = draft[k]; });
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
