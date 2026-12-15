// Cena de rolagem da página inicial: fotos e vídeos entram um após o outro conforme a página rola.
// A lista vem do site (chave "cena"); sem lista salva, mostra a foto padrão.
(() => {
  const scene = document.getElementById("cena");
  if (!scene) return;
  const stage = document.getElementById("scene-media");
  const lines = [...scene.querySelectorAll(".scene-line")];
  const DEFAULT = [{ type: "img", url: "fotos-home/impressao-3d.jpg" }];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let media = DEFAULT;
  let items = [];
  let frame = 0;

  const isVideo = url => /\.(mp4|webm|mov)(\?|$)/i.test(url);
  const kindOf = m => m.type === "video" || isVideo(m.url) ? "video" : "img";

  function build(list) {
    stage.replaceChildren();
    items = list.map(m => {
      const el = document.createElement(kindOf(m) === "video" ? "video" : "img");
      if (el.tagName === "VIDEO") { el.muted = true; el.loop = true; el.playsInline = true; el.preload = "metadata"; }
      else { el.alt = "Peça impressa em 3D"; el.loading = "lazy"; }
      el.src = m.url;
      stage.append(el);
      return el;
    });
  }

  function update() {
    frame = 0;
    if (!items.length) return;
    const range = scene.offsetHeight - innerHeight;
    const p = Math.min(1, Math.max(0, -scene.getBoundingClientRect().top / range));
    const seg = p * items.length;
    const idx = Math.min(items.length - 1, Math.floor(seg));
    const local = Math.min(1, seg - idx);
    items.forEach((el, i) => {
      const on = i === idx;
      el.classList.toggle("is-active", on);
      if (el.tagName === "VIDEO") { on ? el.play().catch(() => {}) : el.pause(); }
      if (on) el.style.transform = `scale(${(0.85 + local * 0.2).toFixed(3)})`;
    });
    lines.forEach(line => line.classList.toggle("is-on", p >= parseFloat(line.dataset.at)));
  }

  function setMedia(list) {
    media = Array.isArray(list) && list.length ? list : DEFAULT;
    build(reduce ? media.slice(0, 1) : media);
    if (reduce) { items[0].classList.add("is-active"); lines.forEach(l => l.classList.add("is-on")); return; }
    update();
  }

  if (!reduce) {
    addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
    addEventListener("resize", update);
  }
  window.P3DScene = { setMedia, kindOf, isVideo };
  setMedia(DEFAULT);
})();
