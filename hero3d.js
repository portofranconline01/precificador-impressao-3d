// Cena 3D do topo: peças típicas de impressão 3D (vaso, carretel, engrenagem, bonequinho, chaveiro, cubo) girando juntas.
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
    camera.position.set(0, 0.4, 9.4);

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(3, 4, 5);
    scene.add(key);
    const warm = new THREE.PointLight(0xffd23f, 4, 20);
    warm.position.set(-3, 2, 3);
    scene.add(warm);
    const cool = new THREE.PointLight(0x4cc9f0, 3, 20);
    cool.position.set(3, -2, 2);
    scene.add(cool);

    const C = { orange: 0xff6b2c, yellow: 0xffd23f, pink: 0xff7eb6, sky: 0x4cc9f0, mint: 0x06d6a0, purple: 0x8b5cf6, ink: 0x2b2d42 };
    const layerMat = new THREE.MeshBasicMaterial({ color: C.ink, wireframe: true, transparent: true, opacity: 0.08 });

    // Cada peça recebe as linhas de camada da impressão por cima, para lembrar o processo.
    function part(geometry, color, position = [0, 0, 0]) {
      const solid = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.25 }));
      const lines = new THREE.Mesh(geometry, layerMat);
      lines.scale.setScalar(1.004);
      const g = new THREE.Group();
      g.add(solid, lines);
      g.position.set(...position);
      return g;
    }

    const cluster = new THREE.Group();
    scene.add(cluster);
    const spinners = [];
    const place = (obj, position, speed) => {
      obj.position.set(...position);
      cluster.add(obj);
      spinners.push({ obj, speed });
      return obj;
    };

    // Vaso em faixas coloridas.
    const profile = [];
    for (let i = 0; i <= 64; i++) {
      const t = i / 64;
      const y = -0.9 + t * 1.8;
      const r = 0.3 + 0.22 * Math.sin(t * Math.PI) * (1 - 0.25 * t) + 0.05 * Math.sin(t * Math.PI * 4);
      profile.push(new THREE.Vector2(Math.max(r, 0.05), y));
    }
    const vaseGeo = new THREE.LatheGeometry(profile, 96);
    const bands = [C.orange, C.yellow, C.pink, C.sky, C.mint, C.purple].map(c => new THREE.Color(c));
    const pos = vaseGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const band = Math.floor(((pos.getY(i) + 0.9) / 1.8) * 8);
      const c = bands[((band % bands.length) + bands.length) % bands.length];
      colors.set([c.r, c.g, c.b], i * 3);
    }
    vaseGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const vase = new THREE.Group();
    vase.add(new THREE.Mesh(vaseGeo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.8 })));
    place(vase, [0, 0.1, 0], 0.25);

    // Carretel de filamento.
    const spool = new THREE.Group();
    spool.add(part(new THREE.CylinderGeometry(0.22, 0.22, 0.7, 40), C.yellow));
    spool.add(part(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 40), C.orange, [0, 0.38, 0]));
    spool.add(part(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 40), C.orange, [0, -0.38, 0]));
    place(spool, [-1.5, -0.2, 0.4], 0.35);

    // Engrenagem com dentes.
    const gearShape = new THREE.Shape();
    const teeth = 12;
    for (let i = 0; i <= teeth * 4; i++) {
      const a = (i / (teeth * 4)) * Math.PI * 2;
      const r = (Math.floor(i / 2) % 2 === 0) ? 0.62 : 0.48;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) gearShape.moveTo(x, y); else gearShape.lineTo(x, y);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.16, 0, Math.PI * 2, true);
    gearShape.holes.push(hole);
    const gearGeo = new THREE.ExtrudeGeometry(gearShape, { depth: 0.22, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, curveSegments: 6 });
    gearGeo.center();
    place(part(gearGeo, C.mint), [1.4, 1.1, -0.3], -0.4);

    // Bonequinho.
    const figure = new THREE.Group();
    figure.add(part(new THREE.BoxGeometry(0.55, 0.65, 0.42), C.purple, [0, 0, 0]));
    figure.add(part(new THREE.SphereGeometry(0.3, 32, 24), C.yellow, [0, 0.6, 0]));
    figure.add(part(new THREE.SphereGeometry(0.05, 12, 8), C.ink, [-0.11, 0.66, 0.26]));
    figure.add(part(new THREE.SphereGeometry(0.05, 12, 8), C.ink, [0.11, 0.66, 0.26]));
    figure.add(part(new THREE.BoxGeometry(0.16, 0.3, 0.2), C.pink, [-0.15, -0.47, 0]));
    figure.add(part(new THREE.BoxGeometry(0.16, 0.3, 0.2), C.pink, [0.15, -0.47, 0]));
    place(figure, [1.5, -1.2, 0.2], 0.3);

    // Chaveiro: anel e argola.
    const keychain = new THREE.Group();
    keychain.add(part(new THREE.TorusGeometry(0.34, 0.09, 20, 60), C.sky));
    keychain.add(part(new THREE.TorusGeometry(0.12, 0.05, 12, 30), C.pink, [0, 0.55, 0]));
    place(keychain, [-1.1, 1.3, -0.6], 0.5);

    // Cubo colorido.
    place(part(new THREE.BoxGeometry(0.6, 0.6, 0.6), C.orange), [0, -1.5, 0.5], 0.45);

    const base = new THREE.Mesh(
      new THREE.TorusGeometry(2.6, 0.01, 8, 160),
      new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.16 })
    );
    base.rotation.x = Math.PI / 2;
    base.position.y = -1.9;
    scene.add(base);

    const dustCount = 120;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount * 3; i++) dustPos[i] = (Math.random() - 0.5) * 9;
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: C.pink, size: 0.05, transparent: true, opacity: 0.6 }));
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
    let visible = true;
    let frameId = 0;
    window.addEventListener("hero:progress", (event) => {
      progress = event.detail.p;
      if (reduceMotion || !visible) requestAnimationFrame(draw);
    });

    const start = performance.now();

    function draw(now) {
      const t = (now - start) / 1000;
      cluster.rotation.y = t * 0.15 + progress * Math.PI * 2 + px * 0.5;
      cluster.rotation.x = Math.sin(t * 0.5) * 0.06 + py * 0.25 + progress * 0.3;
      // Em telas largas o conjunto fica à direita, deixando espaço para os capítulos. Em telas estreitas sobe.
      const narrow = stage.clientWidth <= 700;
      const targetX = narrow ? 0 : 1.45;
      const targetY = (Math.sin(t * 0.9) * 0.05 - progress * 0.3) + (narrow ? 1.9 : 0);
      cluster.position.x += (targetX - cluster.position.x) * 0.08;
      cluster.position.y += (targetY - cluster.position.y) * 0.2;
      cluster.scale.setScalar((narrow ? 0.42 : 0.55) + 0.05 * Math.sin(progress * Math.PI));
      for (const s of spinners) s.obj.rotation.y = t * s.speed;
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
