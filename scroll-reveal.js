// Efeitos ao rolar a página (mesmo padrão da proposta de publicidade):
// blocos sobem com fade, cartões entram em sequência e elementos laterais deslizam.
// Com "reduzir movimento" ativo, ou sem IntersectionObserver, a página fica como está.
(() => {
  "use strict";
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const root = document.documentElement;
  const pending = new Set();

  const show = el => {
    io.unobserve(el);
    pending.delete(el);
    el.classList.add("sr-show");
    // Depois da animação, limpa as classes para não interferir em hover e transições da peça.
    setTimeout(() => el.classList.remove("sr", "sr-l", "sr-z", "sr-show"), 1400);
  };

  const io = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) show(e.target); });
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

  // Prepara um elemento: começa escondido e entra quando aparece na tela.
  function prep(el, { cls = "", delay = 0 } = {}) {
    if (el.dataset.sr || el.classList.contains("sr-show")) return;
    // Gavetas, cabeçalho e botão flutuante têm posição própria: ficam fora dos efeitos.
    if (el.matches(".ui-drawer, .ui-drawer *, .cart-fab, .rh-header, .rh-header *, .ui-overlay")) return;
    el.dataset.sr = "1";
    el.classList.add("sr");
    if (cls) el.classList.add(cls);
    el.style.setProperty("--sr-d", `${delay}s`);
    pending.add(el);
    io.observe(el);
  }

  // Cartões da vitrine: entram em sequência dentro de cada linha, inclusive os carregados depois.
  const prepCard = (card, index) => prep(card, { delay: (index % 3) * 0.09 });
  const grid = document.querySelector("#product-grid");
  if (grid) {
    [...grid.children].forEach((card, i) => { if (card.classList.contains("product-card")) prepCard(card, i); });
    new MutationObserver(records => {
      records.forEach(r => r.addedNodes.forEach(node => {
        if (node.nodeType === 1 && node.classList.contains("product-card")) prepCard(node, [...grid.children].indexOf(node));
      }));
    }).observe(grid, { childList: true });
  }

  const groups = [
    [".rh-hero-card, .rh-hero h1, .rh-hero .rh-btn", ""],
    [".kind-card", "sr-z"],
    [".kind-head, .rh-count", ""],
    [".rh-cat", ""],
    [".rh-steps h2, .rh-steps .eyebrow, .rh-steps h3, .rh-steps p", ""],
    [".rh-steps > *", ""],
  ];
  groups.forEach(([selector, cls]) => {
    document.querySelectorAll(selector).forEach((el, i) => {
      if (el.closest("#product-grid")) return;
      prep(el, { cls, delay: Math.min(i % 4, 3) * 0.09 });
    });
  });

  root.classList.add("sr-on");

  // Se a pessoa pular rápido (menu, rolagem forte), mostra o que já passou da tela.
  let frame = 0;
  const sweep = () => {
    frame = 0;
    pending.forEach(el => {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.94) show(el);
    });
  };
  window.addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(sweep); }, { passive: true });
  setTimeout(sweep, 300);
  // Profundidade ao rolar: as fotos da página inicial crescem e se aproximam conforme chegam ao centro da tela.
  const depthImages = [...document.querySelectorAll(".rh-feature-img img, .kind-photo")];
  let depthFrame = 0;
  const depth = () => {
    depthFrame = 0;
    const vh = window.innerHeight;
    depthImages.forEach(img => {
      const r = img.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      // p vai de -1 (saindo por cima) a 1 (entrando por baixo); 0 quando a imagem está no centro.
      const p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2)));
      img.style.scale = (1 + (1 - Math.abs(p)) * 0.07).toFixed(3);
      img.style.translate = `0 ${(-p * 14).toFixed(1)}px`;
    });
  };
  if (depthImages.length) {
    window.addEventListener("scroll", () => { if (!depthFrame) depthFrame = requestAnimationFrame(depth); }, { passive: true });
    window.addEventListener("resize", depth);
    depth();
  }
})();
