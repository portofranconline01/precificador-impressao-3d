// Cena de rolagem da página inicial: a foto avança em direção a quem rola e os textos entram em sequência.
(() => {
  const scene = document.getElementById("cena");
  if (!scene) return;
  const img = document.getElementById("scene-img");
  const lines = [...scene.querySelectorAll(".scene-line")];
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    lines.forEach(line => line.classList.add("is-on"));
    return;
  }
  let frame = 0;
  const update = () => {
    frame = 0;
    const range = scene.offsetHeight - innerHeight;
    const p = Math.min(1, Math.max(0, -scene.getBoundingClientRect().top / range));
    img.style.transform = `scale(${(1.05 + p * 0.35).toFixed(3)}) translateY(${(-p * 6).toFixed(2)}%)`;
    lines.forEach(line => line.classList.toggle("is-on", p >= parseFloat(line.dataset.at)));
  };
  addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
  addEventListener("resize", update);
  update();
})();
