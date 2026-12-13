// Movimento de rolagem com GSAP + ScrollTrigger: capítulos, reveal 3D e parallax.
(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Contador de abertura: conta de 000 a 100 e some quando a página carregou.
  const loader = document.getElementById("loader");
  if (loader) {
    const count = document.getElementById("loader-count");
    const bar = document.getElementById("loader-bar");
    const finish = () => loader.classList.add("is-done");
    if (reduce) {
      finish();
    } else {
      const duration = 1600;
      const t0 = performance.now();
      let loaded = document.readyState === "complete";
      window.addEventListener("load", () => { loaded = true; }, { once: true });
      const tick = now => {
        const k = Math.min(1, (now - t0) / duration);
        // Para em 99 até a página terminar de carregar, com limite de 3 segundos.
        const value = Math.round((1 - Math.pow(1 - k, 3)) * (loaded || now - t0 > 3000 ? 100 : 99));
        count.textContent = String(value).padStart(3, "0");
        bar.style.width = value + "%";
        if (value >= 100) setTimeout(finish, 250);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }

  if (!window.gsap || !window.ScrollTrigger) {
    // Sem GSAP, o primeiro capítulo aparece e os cartões ficam visíveis.
    document.documentElement.classList.add("no-gsap");
    window.P3DMotion = { revealCards() {} };
    return;
  }
  gsap.registerPlugin(ScrollTrigger);

  // Progresso da cena 3D acompanha a rolagem da seção fixa.
  ScrollTrigger.create({
    trigger: "#stage",
    start: "top top",
    end: "bottom bottom",
    scrub: 0.2,
    onUpdate: self => window.dispatchEvent(new CustomEvent("hero:progress", { detail: { p: self.progress } })),
  });

  // Capítulos: cada texto entra, fica e sai conforme o rolar.
  const chapters = gsap.utils.toArray(".chapter");
  if (!reduce && chapters.length) {
    const tl = gsap.timeline({
      scrollTrigger: { trigger: "#stage", start: "top top", end: "bottom bottom", scrub: 0.3 },
    });
    chapters.forEach((chapter, i) => {
      if (i === 0) {
        // O primeiro capítulo já aparece ao abrir a página.
        gsap.set(chapter, { opacity: 1, y: 0, rotateX: 0, filter: "blur(0px)" });
      } else {
        tl.fromTo(chapter,
          { opacity: 0, y: 70, rotateX: 28, filter: "blur(10px)" },
          { opacity: 1, y: 0, rotateX: 0, filter: "blur(0px)", duration: 1, ease: "power3.out" });
      }
      if (i < chapters.length - 1) {
        tl.to(chapter, { opacity: 0, y: -70, rotateX: -22, filter: "blur(10px)", duration: 1, ease: "power2.in" }, "+=0.4");
      }
    });
  } else {
    // Sem animação: mostra só o primeiro capítulo, para os textos não se sobreporem.
    chapters.forEach((c, i) => gsap.set(c, { opacity: i === 0 ? 1 : 0 }));
  }

  // Textos e blocos entram em 3D a cada seção.
  function revealCards(elements) {
    if (reduce || !elements.length) return;
    gsap.fromTo(elements,
      { opacity: 0, y: 60, rotateX: 18, transformPerspective: 1000 },
      { opacity: 1, y: 0, rotateX: 0, duration: 1, ease: "expo.out", stagger: 0.08, clearProps: "transform" });
  }
  if (!reduce) {
    gsap.utils.toArray(".reveal-3d").forEach(el => {
      gsap.fromTo(el,
        { opacity: 0, y: 80, rotateX: 18, transformPerspective: 1000 },
        { opacity: 1, y: 0, rotateX: 0, duration: 0.6, ease: "power2.out", clearProps: "transform",
          scrollTrigger: { trigger: el, start: "top 88%" } });
    });
    // Parallax das camadas de fundo da seção "Sobre".
    gsap.to(".about-orbit", { yPercent: -35, ease: "none", scrollTrigger: { trigger: ".about", start: "top bottom", end: "bottom top", scrub: true } });
    // Cena de destaque: a foto sobe devagar enquanto a cena passa (formato de cenas em tela cheia).
    gsap.to(".scene-bg", { yPercent: -12, ease: "none", scrollTrigger: { trigger: ".scene-feature", start: "top bottom", end: "bottom top", scrub: true } });
    // Textos e cartões de vidro de cada cena entram ao aparecer.
    gsap.utils.toArray(".scene-copy, .scene-glass").forEach(el => {
      gsap.fromTo(el,
        { opacity: 0, y: 50, filter: "blur(8px)" },
        { opacity: 1, y: 0, filter: "blur(0px)", duration: 0.9, ease: "power3.out", clearProps: "filter",
          scrollTrigger: { trigger: el, start: "top 85%" } });
    });
    // Fundo em grade desce conforme a página rola: sensação de profundidade.
    gsap.to(".bg-grid span", { y: -120, ease: "none", scrollTrigger: { trigger: "body", start: "top top", end: "bottom bottom", scrub: true } });
  }

  window.P3DMotion = { revealCards };
})();
