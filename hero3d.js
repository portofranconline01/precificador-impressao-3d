// Cena 3D do topo: peça em camadas girando, com brilho vermelho e reação ao ponteiro.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";

const canvas = document.getElementById("hero-3d");
const stage = canvas?.parentElement;

function fallback() {
  document.documentElement.classList.add("no-webgl");
}

if (!canvas || !stage) {
  fallback();
} else {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    fallback();
  }

  if (renderer) {
    document.documentElement.classList.add("has-3d");
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0.2, 7.4);

    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.7);
    key.position.set(3, 4, 5);
    scene.add(key);
    const red = new THREE.PointLight(0xff6b2c, 6, 16);
    red.position.set(-3, 0.8, 2.5);
    scene.add(red);
    const cool = new THREE.PointLight(0x2dd4bf, 3, 16);
    cool.position.set(3, -1.5, -2);
    scene.add(cool);

    // Perfil de vaso: a peça é uma revolução de uma curva, como uma peça impressa.
    const profile = [];
    for (let i = 0; i <= 64; i++) {
      const t = i / 64;
      const y = -1.5 + t * 3;
      const r = 0.42 + 0.38 * Math.sin(t * Math.PI) * (1 - 0.25 * t) + 0.08 * Math.sin(t * Math.PI * 4);
      profile.push(new THREE.Vector2(Math.max(r, 0.05), y));
    }
    const geometry = new THREE.LatheGeometry(profile, 128);
    // Cada faixa de altura recebe uma cor de filamento, como em uma impressão multicolorida.
    const filament = [0xff6b2c, 0xf1e7d6, 0xff8a4c, 0x2dd4bf, 0x7c8799, 0xf1e7d6].map(c => new THREE.Color(c));
    const positions = geometry.attributes.position;
    const colors = new Float32Array(positions.count * 3);
    for (let i = 0; i < positions.count; i++) {
      const band = Math.floor(((positions.getY(i) + 1.5) / 3) * 10);
      const c = filament[((band % filament.length) + filament.length) % filament.length];
      colors.set([c.r, c.g, c.b], i * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const body = new THREE.Mesh(
      geometry,
      new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12, emissive: 0x14041a, emissiveIntensity: 0.25 })
    );
    const layers = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.12 })
    );
    layers.scale.setScalar(1.004);

    const group = new THREE.Group();
    group.add(body, layers);
    scene.add(group);

    const base = new THREE.Mesh(
      new THREE.TorusGeometry(2.2, 0.008, 8, 160),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08 })
    );
    base.rotation.x = Math.PI / 2;
    base.position.y = -1.6;
    scene.add(base);

    const dustCount = 140;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount * 3; i++) dustPos[i] = (Math.random() - 0.5) * 9;
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.02, transparent: true, opacity: 0.5 }));
    scene.add(dust);

    const resize = () => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    new ResizeObserver(resize).observe(stage);
    resize();

    let px = 0;
    let py = 0;
    window.addEventListener("pointermove", (event) => {
      px = event.clientX / window.innerWidth - 0.5;
      py = event.clientY / window.innerHeight - 0.5;
    }, { passive: true });

    // Progresso da rolagem (0 a 1), enviado pelo motion.js.
    let progress = 0;
    window.addEventListener("hero:progress", (event) => {
      progress = event.detail.p;
      // Com animação reduzida, ou fora da tela, desenha um quadro sob demanda.
      if (reduceMotion || !visible) requestAnimationFrame(draw);
    });

    const start = performance.now();
    let visible = true;
    let frameId = 0;

    function draw(now) {
      const t = (now - start) / 1000;
      group.rotation.y = t * 0.2 + progress * Math.PI * 2.4 + px * 0.6;
      group.rotation.x = Math.sin(t * 0.5) * 0.08 + py * 0.3 + progress * 0.4;
      // Em telas estreitas a peça sobe e diminui, para não cobrir o texto.
      const narrow = stage.clientWidth <= 700;
      group.position.y = Math.sin(t * 0.9) * 0.06 - progress * 0.4 + (narrow ? 1.95 : 0);
      // Em telas largas a peça fica à direita, deixando espaço para os capítulos.
      const side = stage.clientWidth > 700 ? 2.3 : 0;
      group.position.x += (side - group.position.x) * 0.08;
      const zoom = (narrow ? 0.5 : 0.78) + 0.12 * Math.sin(progress * Math.PI);
      group.scale.setScalar(zoom);
      camera.position.z = 9.4 - progress * 2.0;
      dust.rotation.y = t * 0.02;
      renderer.render(scene, camera);
      if (visible && !reduceMotion) frameId = requestAnimationFrame(draw);
    }

    // Pausa a animação quando a cena sai da tela, para poupar bateria.
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !reduceMotion) {
        cancelAnimationFrame(frameId);
        frameId = requestAnimationFrame(draw);
      }
    }).observe(stage);

    frameId = requestAnimationFrame(draw);
  }
}
