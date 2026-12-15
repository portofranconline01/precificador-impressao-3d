// Janela de detalhes da peça: galeria de fotos com zoom e visualização 3D em 360° (STL, GLB ou 3MF).
// O Three.js e os leitores de arquivo 3D só são baixados quando a pessoa abre a aba 3D.

const $ = (sel, root = document) => root.querySelector(sel);

const dialog = document.createElement("dialog");
dialog.className = "pv";
dialog.setAttribute("aria-label", "Detalhes da peça");
dialog.innerHTML = `
  <button type="button" class="pv-close" aria-label="Fechar">×</button>
  <div class="pv-media">
    <div class="pv-tabs" role="tablist">
      <button type="button" data-mode="photos" role="tab">Fotos</button>
      <button type="button" data-mode="3d" role="tab">3D 360°</button>
      <button type="button" data-mode="video" role="tab" hidden>Vídeo</button>
    </div>
    <div class="pv-stage">
      <div class="pv-photo"><img alt=""></div>
      <div class="pv-empty">Sem fotos desta peça.</div>
      <div class="pv-video" hidden></div>
      <canvas class="pv-canvas" aria-label="Modelo 3D: arraste para girar, use a roda ou pinça para aproximar"></canvas>
      <div class="pv-loading" hidden><span></span>Carregando modelo 3D…</div>
      <button type="button" class="pv-nav pv-prev" aria-label="Foto anterior">‹</button>
      <button type="button" class="pv-nav pv-next" aria-label="Próxima foto">›</button>
      <div class="pv-hint"></div>
    </div>
    <div class="pv-thumbs"></div>
  </div>
  <div class="pv-info">
    <span class="pv-category"></span>
    <h2 class="pv-name"></h2>
    <div class="pv-price"></div>
    <div class="pv-buy" hidden>
      <p class="pv-stock"></p>
      <div class="pv-qty"><span>Quantidade</span>
        <div class="pv-stepper">
          <button type="button" class="pv-minus" aria-label="Diminuir quantidade">−</button>
          <output class="pv-count" aria-live="polite">1</output>
          <button type="button" class="pv-plus" aria-label="Aumentar quantidade">+</button>
        </div>
      </div>
      <p class="pv-order-note"></p>
      <button type="button" class="pv-add">Adicionar à sacola</button>
    </div>
    <p class="pv-desc"></p>
    <ul class="pv-facts">
      <li>Impresso em 3D camada a camada</li>
      <li>Cor e tamanho combinados com você</li>
      <li>Feito sob encomenda em <span class="pv-brand">Porto Franco</span></li>
    </ul>
    <a class="pv-quote" target="_blank" rel="noopener">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z"/></svg>
      <span>Entrar em contato <span class="pv-quote-long">com o vendedor</span></span>
    </a>
  </div>`;
document.body.append(dialog);

const stage = $(".pv-stage", dialog);
const photoBox = $(".pv-photo", dialog);
const photoImg = $(".pv-photo img", dialog);
const canvas = $(".pv-canvas", dialog);
const loading = $(".pv-loading", dialog);
const hint = $(".pv-hint", dialog);
const thumbs = $(".pv-thumbs", dialog);

// ---------- Compra: quantidade, estoque e encomenda ----------
const buy = $(".pv-buy", dialog);
const BUY_MAX = 20;
let buyQty = 1;
function renderBuy() {
  const stock = Number.isInteger(current.stock) ? current.stock : 0;
  const ready = Math.min(buyQty, stock);
  const order = buyQty - ready;
  $(".pv-stock", dialog).textContent = stock > 0 ? `${stock} ${stock === 1 ? "unidade pronta" : "unidades prontas"} em estoque` : "Sob encomenda";
  $(".pv-count", dialog).textContent = String(buyQty);
  $(".pv-minus", dialog).disabled = buyQty <= 1;
  $(".pv-plus", dialog).disabled = buyQty >= BUY_MAX;
  const note = $(".pv-order-note", dialog);
  note.hidden = order === 0 && stock > 0;
  note.textContent = ready > 0
    ? `${ready} pronta(s) para envio e ${order} sob encomenda.`
    : `${order} sob encomenda: o prazo é combinado com o vendedor.`;
}
$(".pv-minus", dialog).addEventListener("click", () => { buyQty = Math.max(1, buyQty - 1); renderBuy(); });
$(".pv-plus", dialog).addEventListener("click", () => { buyQty = Math.min(BUY_MAX, buyQty + 1); renderBuy(); });
$(".pv-add", dialog).addEventListener("click", () => {
  document.dispatchEvent(new CustomEvent("p3d:add", {
    detail: { id: current.id, name: current.name, price: current.priceValue, stock: Number.isInteger(current.stock) ? current.stock : null, qty: buyQty },
  }));
  const add = $(".pv-add", dialog);
  add.textContent = "Adicionado à sacola ✓";
  setTimeout(() => { add.textContent = "Adicionar à sacola"; }, 1800);
});

let current = null;
let index = 0;
let mode = "photos";

// ---------- Fotos com zoom ----------
function setZoomOrigin(event) {
  const rect = photoBox.getBoundingClientRect();
  const x = Math.min(100, Math.max(0, ((event.clientX - rect.left) / rect.width) * 100));
  const y = Math.min(100, Math.max(0, ((event.clientY - rect.top) / rect.height) * 100));
  photoImg.style.transformOrigin = `${x}% ${y}%`;
}
photoBox.addEventListener("click", event => {
  if (!current?.photos.length) return;
  const zoomed = photoBox.classList.toggle("is-zoomed");
  setZoomOrigin(event);
  hint.textContent = zoomed ? "Mova para ver os detalhes · clique para reduzir" : "Clique na foto para ampliar";
});
photoBox.addEventListener("pointermove", event => { if (photoBox.classList.contains("is-zoomed")) setZoomOrigin(event); });
photoBox.addEventListener("pointerleave", () => { photoImg.style.transformOrigin = "50% 50%"; });

// Efeito de profundidade: a foto acompanha o mouse e parece sair da tela.
photoBox.addEventListener("pointermove", event => {
  if (event.pointerType === "touch" || photoBox.classList.contains("is-zoomed")) return;
  const rect = photoBox.getBoundingClientRect();
  const px = (event.clientX - rect.left) / rect.width - 0.5;
  const py = (event.clientY - rect.top) / rect.height - 0.5;
  photoBox.style.setProperty("--rx", `${(-py * 12).toFixed(2)}deg`);
  photoBox.style.setProperty("--ry", `${(px * 14).toFixed(2)}deg`);
});
photoBox.addEventListener("pointerleave", () => { photoBox.style.setProperty("--rx", "0deg"); photoBox.style.setProperty("--ry", "0deg"); });

function showPhoto(i) {
  const photos = current.photos;
  if (!photos.length) return;
  index = (i + photos.length) % photos.length;
  photoBox.classList.remove("is-zoomed");
  photoImg.style.transformOrigin = "50% 50%";
  photoImg.src = photos[index];
  photoImg.alt = `${current.name} — foto ${index + 1} de ${photos.length}`;
  thumbs.querySelectorAll(".pv-thumb").forEach((t, n) => t.classList.toggle("is-active", mode === "photos" && n === index));
}
$(".pv-prev", dialog).addEventListener("click", () => showPhoto(index - 1));
$(".pv-next", dialog).addEventListener("click", () => showPhoto(index + 1));

// Arrastar o dedo para os lados troca a foto (quando não está ampliada).
let swipeX = null;
photoBox.addEventListener("pointerdown", event => { swipeX = event.pointerType === "touch" ? event.clientX : null; });
photoBox.addEventListener("pointerup", event => {
  if (swipeX === null || photoBox.classList.contains("is-zoomed")) return;
  const dx = event.clientX - swipeX;
  if (Math.abs(dx) > 50) showPhoto(index + (dx < 0 ? 1 : -1));
  swipeX = null;
});

dialog.addEventListener("keydown", event => {
  if (mode !== "photos") return;
  if (event.key === "ArrowRight") showPhoto(index + 1);
  if (event.key === "ArrowLeft") showPhoto(index - 1);
});

// ---------- Visualização 3D ----------
let viewer = null;
let loadedUrl = "";

async function createViewer() {
  const THREE = await import("three");
  const { OrbitControls } = await import("three/addons/controls/OrbitControls.js");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9cbb8, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 1.8);
  key.position.set(3, 5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffd23f, 0.8);
  rim.position.set(-4, 2, -3);
  scene.add(rim);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 2.2;
  controls.addEventListener("start", () => { controls.autoRotate = false; });
  const holder = new THREE.Group();
  scene.add(holder);
  const v = { THREE, renderer, scene, camera, controls, holder, running: false };
  v.resize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(v.resize).observe(stage);
  v.loop = () => {
    if (!v.running) return;
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(v.loop);
  };
  return v;
}

function disposeObject(obj) {
  obj.traverse(child => {
    child.geometry?.dispose?.();
    const mats = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    mats.forEach(m => { m.map?.dispose?.(); m.dispose?.(); });
  });
}

async function loadModel(url) {
  const { THREE, holder, camera, controls } = viewer;
  const ext = (url.split("?")[0].split(".").pop() || "").toLowerCase();
  let object;
  if (ext === "stl") {
    const { STLLoader } = await import("three/addons/loaders/STLLoader.js");
    const geometry = await new STLLoader().loadAsync(url);
    geometry.computeVertexNormals();
    object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xff6b2c, roughness: 0.45, metalness: 0.05 }));
    object.rotation.x = -Math.PI / 2; // arquivos de impressão usam o eixo Z para cima
  } else if (ext === "3mf") {
    const { ThreeMFLoader } = await import("three/addons/loaders/3MFLoader.js");
    object = await new ThreeMFLoader().loadAsync(url);
    object.rotation.x = -Math.PI / 2;
    object.traverse(child => {
      if (child.isMesh && (!child.material || child.material.type === "MeshBasicMaterial")) {
        child.material = new THREE.MeshStandardMaterial({ color: 0xff6b2c, roughness: 0.45 });
      }
    });
  } else {
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    object = (await new GLTFLoader().loadAsync(url)).scene;
  }
  holder.children.slice().forEach(child => { holder.remove(child); disposeObject(child); });
  const wrap = new THREE.Group();
  wrap.add(object);
  // Centraliza a peça e ajusta a câmera ao tamanho dela.
  const box = new THREE.Box3().setFromObject(wrap);
  const center = box.getCenter(new THREE.Vector3());
  object.position.sub(center);
  const size = box.getSize(new THREE.Vector3()).length() || 1;
  holder.add(wrap);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(size * 0.6, 64),
    new THREE.MeshBasicMaterial({ color: 0x2b2d42, transparent: true, opacity: 0.06 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -box.getSize(new THREE.Vector3()).y / 2 - size * 0.01;
  holder.add(ground);
  camera.near = size / 100;
  camera.far = size * 100;
  camera.position.set(size * 0.85, size * 0.55, size * 1.15);
  camera.updateProjectionMatrix();
  controls.target.set(0, 0, 0);
  controls.minDistance = size * 0.3;
  controls.maxDistance = size * 4;
  controls.autoRotate = true;
  controls.update();
}

async function show3D() {
  loading.hidden = false;
  hint.textContent = matchMedia("(pointer: coarse)").matches ? "Arraste para girar · pinça para aproximar" : "Arraste para girar 360° · roda do mouse aproxima";
  try {
    viewer ||= await createViewer();
    viewer.resize();
    if (loadedUrl !== current.model3d) {
      await loadModel(current.model3d);
      loadedUrl = current.model3d;
    }
    if (mode === "3d" && !viewer.running) { viewer.running = true; viewer.loop(); }
  } catch (error) {
    hint.textContent = "Não foi possível abrir o modelo 3D.";
    console.error(error);
  } finally {
    loading.hidden = true;
  }
}

function stop3D() {
  if (viewer) viewer.running = false;
}

// ---------- Modo, miniaturas e abertura ----------
// Converte o link do vídeo em player: YouTube e Vimeo viram iframe; arquivo .mp4/.webm vira <video>.
function videoPlayer(url) {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return `<iframe src="https://www.youtube-nocookie.com/embed/${yt[1]}" title="Vídeo da peça" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
  const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vm) return `<iframe src="https://player.vimeo.com/video/${vm[1]}" title="Vídeo da peça" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
  if (/\.(mp4|webm)(\?|$)/i.test(url)) return `<video src="${url.replace(/"/g, "&quot;")}" controls playsinline preload="metadata"></video>`;
  return "";
}

// Vídeos da peça: o primeiro abre; quando há mais de um, botões trocam de vídeo.
let videoIndex = 0;
function playableVideos() {
  return (current?.videos || []).filter(url => videoPlayer(url));
}

function renderVideo(videoBox) {
  const list = playableVideos();
  videoIndex = Math.min(videoIndex, list.length - 1);
  videoBox.innerHTML = videoPlayer(list[videoIndex] || "");
  if (list.length > 1) {
    const picker = document.createElement("div");
    picker.className = "pv-video-picker";
    list.forEach((_, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = i === videoIndex ? "is-active" : "";
      btn.textContent = `Vídeo ${i + 1}`;
      btn.addEventListener("click", () => { videoIndex = i; renderVideo(videoBox); });
      picker.append(btn);
    });
    videoBox.append(picker);
  }
}

function setMode(next) {
  const wantVideo = next === "video" && playableVideos().length > 0;
  mode = wantVideo ? "video" : next === "3d" && current.model3d ? "3d" : "photos";
  dialog.classList.toggle("is-video", mode === "video");
  const videoBox = $(".pv-video", dialog);
  if (mode === "video") {
    stop3D();
    renderVideo(videoBox);
    videoBox.hidden = false;
    dialog.querySelectorAll(".pv-tabs button").forEach(b => b.classList.toggle("is-active", b.dataset.mode === "video"));
    hint.textContent = "";
    return;
  }
  videoBox.hidden = true;
  videoBox.innerHTML = "";
  dialog.classList.toggle("is-3d", mode === "3d");
  dialog.querySelectorAll(".pv-tabs button").forEach(b => b.classList.toggle("is-active", b.dataset.mode === mode));
  thumbs.querySelector(".pv-thumb-3d")?.classList.toggle("is-active", mode === "3d");
  if (mode === "3d") {
    show3D();
  } else {
    stop3D();
    hint.textContent = current.photos.length ? "Clique na foto para ampliar" : "";
    showPhoto(index);
  }
}
dialog.querySelectorAll(".pv-tabs button").forEach(b => b.addEventListener("click", () => setMode(b.dataset.mode)));

function renderThumbs() {
  thumbs.replaceChildren();
  current.photos.forEach((url, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pv-thumb";
    b.setAttribute("aria-label", `Foto ${i + 1}`);
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    img.loading = "lazy";
    b.append(img);
    b.addEventListener("click", () => { if (mode !== "photos") setMode("photos"); showPhoto(i); });
    thumbs.append(b);
  });
  if (current.model3d) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pv-thumb pv-thumb-3d";
    b.textContent = "360°";
    b.setAttribute("aria-label", "Ver em 3D");
    b.addEventListener("click", () => setMode("3d"));
    thumbs.append(b);
  }
  thumbs.hidden = current.photos.length + (current.model3d ? 1 : 0) < 2;
}

function open(data) {
  current = { ...data, photos: data.photos || [] };
  videoIndex = 0;
  index = 0;
  buyQty = 1;
  buy.hidden = !(current.id && current.priceValue > 0);
  if (!buy.hidden) renderBuy();
  $(".pv-category", dialog).textContent = current.category;
  $(".pv-category", dialog).hidden = !current.category;
  $(".pv-name", dialog).textContent = current.name;
  $(".pv-brand", dialog).textContent = window.P3DBrand || "Porto Franco";
  const croche = current.kind === "croche";
  $(".pv-desc", dialog).textContent = current.description || (croche ? "Peça feita à mão em crochê, sob encomenda." : "Peça produzida em impressão 3D, sob encomenda.");
  $(".pv-facts li", dialog).textContent = croche ? "Feita à mão, ponto a ponto" : "Impresso em 3D camada a camada";
  const price = $(".pv-price", dialog);
  price.replaceChildren();
  if (current.price) {
    price.innerHTML = "<small>VALOR</small>";
    const strong = document.createElement("strong");
    strong.textContent = current.price;
    price.append(strong);
  } else {
    price.innerHTML = '<span class="pv-onrequest">Sob orçamento</span>';
  }
  $(".pv-quote", dialog).href = current.quote;
  dialog.classList.toggle("has-3d", !!current.model3d);
  const hasVideo = playableVideos().length > 0;
  $(".pv-tabs [data-mode=\"video\"]", dialog).hidden = !hasVideo;
  dialog.classList.toggle("has-photos", current.photos.length > 0);
  dialog.classList.toggle("single-photo", current.photos.length < 2);
  renderThumbs();
  if (current.photos.length) photoImg.src = current.photos[0]; else photoImg.removeAttribute("src");
  dialog.showModal();
  // A peça sobe da vitrine para a frente da tela (animação CSS .is-entering).
  dialog.classList.remove("is-entering");
  void dialog.offsetWidth;
  dialog.classList.add("is-entering");
  // Com arquivo 3D, a peça abre girando em 360°; sem ele, abre nas fotos.
  setMode(current.model3d ? "3d" : "photos");
}

function close() { dialog.close(); }
$(".pv-close", dialog).addEventListener("click", close);
dialog.addEventListener("click", event => { if (event.target === dialog) close(); });
dialog.addEventListener("close", () => { stop3D(); photoBox.classList.remove("is-zoomed"); });

window.P3DView = { open };
