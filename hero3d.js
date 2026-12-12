// Vitrine 3D do topo: uma peça impressa em destaque sobre o selo, as outras flutuando em volta.
// A rolagem troca a peça em destaque, como um carrossel.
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
    camera.position.set(0, 0, 10);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(3, 4, 5);
    scene.add(key);
    const warm = new THREE.PointLight(0xffd23f, 4, 20);
    warm.position.set(-3, 2, 3);
    scene.add(warm);
    const cool = new THREE.PointLight(0x4cc9f0, 3, 20);
    cool.position.set(3, -2, 2);
    scene.add(cool);

    const C = { orange: 0xff6b2c, yellow: 0xffd23f, pink: 0xff7eb6, sky: 0x4cc9f0, mint: 0x06d6a0, purple: 0x8b5cf6, ink: 0x2b2d42 };
    const layerMat = new THREE.MeshBasicMaterial({ color: C.ink, wireframe: true, transparent: true, opacity: 0.07 });
    const plastic = color => new THREE.MeshPhysicalMaterial({ color, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.25 });

    // Cada peça recebe as linhas de camada da impressão por cima, para lembrar o processo.
    function part(geometry, color, position = [0, 0, 0]) {
      const g = new THREE.Group();
      const lines = new THREE.Mesh(geometry, layerMat);
      lines.scale.setScalar(1.004);
      g.add(new THREE.Mesh(geometry, plastic(color)), lines);
      g.position.set(...position);
      return g;
    }

    function extruded(shape, depth = 0.25) {
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, curveSegments: 16 });
      geo.center();
      return geo;
    }

    function starShape(outer, inner) {
      const s = new THREE.Shape();
      for (let i = 0; i <= 10; i++) {
        const a = Math.PI / 2 + (i / 10) * Math.PI * 2;
        const r = i % 2 ? inner : outer;
        if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      return s;
    }

    // ---- Peças ----
    function vase() {
      const profile = [];
      for (let i = 0; i <= 64; i++) {
        const t = i / 64;
        const r = 0.3 + 0.22 * Math.sin(t * Math.PI) * (1 - 0.25 * t) + 0.05 * Math.sin(t * Math.PI * 4);
        profile.push(new THREE.Vector2(Math.max(r, 0.05), -0.9 + t * 1.8));
      }
      const geo = new THREE.LatheGeometry(profile, 96);
      const bands = [C.orange, C.yellow, C.pink, C.sky, C.mint, C.purple].map(c => new THREE.Color(c));
      const pos = geo.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const c = bands[Math.floor(((pos.getY(i) + 0.9) / 1.8) * 8) % bands.length];
        colors.set([c.r, c.g, c.b], i * 3);
      }
      geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.8, side: THREE.DoubleSide })));
      return g;
    }

    function figure() {
      const g = new THREE.Group();
      g.add(part(new THREE.BoxGeometry(0.55, 0.65, 0.42), C.purple));
      g.add(part(new THREE.SphereGeometry(0.3, 32, 24), C.yellow, [0, 0.6, 0]));
      g.add(part(new THREE.SphereGeometry(0.05, 12, 8), C.ink, [-0.11, 0.66, 0.27]));
      g.add(part(new THREE.SphereGeometry(0.05, 12, 8), C.ink, [0.11, 0.66, 0.27]));
      g.add(part(new THREE.BoxGeometry(0.16, 0.3, 0.2), C.pink, [-0.15, -0.47, 0]));
      g.add(part(new THREE.BoxGeometry(0.16, 0.3, 0.2), C.pink, [0.15, -0.47, 0]));
      g.add(part(new THREE.BoxGeometry(0.14, 0.4, 0.16), C.purple, [-0.36, 0.05, 0]));
      g.add(part(new THREE.BoxGeometry(0.14, 0.4, 0.16), C.purple, [0.36, 0.05, 0]));
      return g;
    }

    function keychain() {
      const g = new THREE.Group();
      const s = new THREE.Shape();
      s.absarc(0, 0, 0.42, 0, Math.PI * 2);
      const hole = new THREE.Path();
      hole.absarc(0, 0.28, 0.07, 0, Math.PI * 2, true);
      s.holes.push(hole);
      g.add(part(extruded(s, 0.1), C.sky));
      g.add(part(extruded(starShape(0.22, 0.1), 0.06), C.yellow, [0, -0.06, 0.1]));
      g.add(part(new THREE.TorusGeometry(0.16, 0.035, 12, 40), C.pink, [0, 0.58, 0]));
      return g;
    }

    function gear() {
      const shape = new THREE.Shape();
      const teeth = 12;
      for (let i = 0; i <= teeth * 4; i++) {
        const a = (i / (teeth * 4)) * Math.PI * 2;
        const r = Math.floor(i / 2) % 2 === 0 ? 0.62 : 0.48;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const hole = new THREE.Path();
      hole.absarc(0, 0, 0.16, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      return part(extruded(shape, 0.22), C.mint);
    }

    function heart() {
      const s = new THREE.Shape();
      s.moveTo(0, -0.55);
      s.bezierCurveTo(-0.15, -0.38, -0.6, -0.15, -0.6, 0.15);
      s.bezierCurveTo(-0.6, 0.45, -0.25, 0.6, 0, 0.32);
      s.bezierCurveTo(0.25, 0.6, 0.6, 0.45, 0.6, 0.15);
      s.bezierCurveTo(0.6, -0.15, 0.15, -0.38, 0, -0.55);
      return part(extruded(s, 0.3), C.pink);
    }

    function spool() {
      const g = new THREE.Group();
      g.add(part(new THREE.CylinderGeometry(0.3, 0.3, 0.62, 40), C.purple));
      for (let i = 0; i < 5; i++) {
        const ring = part(new THREE.TorusGeometry(0.31, 0.04, 10, 40), C.purple, [0, -0.24 + i * 0.12, 0]);
        ring.rotation.x = Math.PI / 2;
        g.add(ring);
      }
      g.add(part(new THREE.CylinderGeometry(0.5, 0.5, 0.07, 48), C.orange, [0, 0.35, 0]));
      g.add(part(new THREE.CylinderGeometry(0.5, 0.5, 0.07, 48), C.orange, [0, -0.35, 0]));
      g.rotation.x = 0.35;
      return g;
    }

    function cube() {
      const faces = [C.orange, C.yellow, C.pink, C.sky, C.mint, C.purple].map(plastic);
      const geo = new THREE.BoxGeometry(0.7, 0.7, 0.7);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(geo, faces), new THREE.Mesh(geo, layerMat));
      g.rotation.set(0.5, 0, 0.35);
      return g;
    }

    const catalog = [
      ["Vaso arco-íris", vase],
      ["Bonequinho", figure],
      ["Chaveiro estrela", keychain],
      ["Coração", heart],
      ["Engrenagem", gear],
      ["Estrela", () => part(extruded(starShape(0.62, 0.28), 0.25), C.yellow)],
      ["Carretel de filamento", spool],
      ["Cubo colorido", cube],
    ];

    // Centraliza cada peça e normaliza o tamanho, para todas ocuparem o mesmo espaço.
    const items = catalog.map(([name, build], i) => {
      const model = build();
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      model.position.sub(center);
      const inner = new THREE.Group();
      inner.add(model);
      const holder = new THREE.Group();
      holder.add(inner);
      holder.scale.setScalar(0.001);
      scene.add(holder);
      return { name, holder, inner, norm: 1 / Math.max(size.x, size.y, size.z), spin: 0.35 + (i % 3) * 0.12, scale: 0.001 };
    });
    const N = items.length;

    const dustCount = 120;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount * 3; i++) dustPos[i] = (Math.random() - 0.5) * 12;
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
    const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: C.pink, size: 0.05, transparent: true, opacity: 0.6 }));
    dust.position.z = -3;
    scene.add(dust);

    // ---- Posições na tela ----
    const seal = document.getElementById("seal");
    const labelBox = document.querySelector(".showcase-label");
    const labelName = document.getElementById("showcase-name");
    const labelCount = document.getElementById("showcase-count");

    // Espaços das peças menores, em fração da largura e altura da cena.
    const SLOTS_WIDE = [[0.52, 0.14], [0.72, 0.1], [0.9, 0.16], [0.96, 0.44], [0.94, 0.74], [0.5, 0.82], [0.42, 0.08]];
    const SLOTS_NARROW = [[0.1, 0.6], [0.9, 0.58], [0.08, 0.82], [0.92, 0.84]];

    let featurePoint = new THREE.Vector3();
    let featureSize = 2;
    let smallSize = 0.7;
    let slotPoints = [];

    // Converte um ponto da tela (0 a 1) em posição no mundo, num plano de profundidade z.
    function toWorld(fx, fy, z) {
      const v = new THREE.Vector3(fx * 2 - 1, -(fy * 2 - 1), 0.5).unproject(camera);
      const dir = v.sub(camera.position).normalize();
      return camera.position.clone().add(dir.multiplyScalar((z - camera.position.z) / dir.z));
    }

    function layout() {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const narrow = w <= 620;
      // Medidas sem a rotação do selo: o centro é o "left" (o selo usa translateX(-50%)).
      const cx = seal ? seal.offsetLeft / w : 0.67;
      const visibleTop = seal ? seal.offsetTop / h : 0.75;
      // A peça em destaque fica apoiada sobre o selo.
      const worldHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
      const sealWorld = seal ? (seal.offsetWidth / w) * worldHeight * camera.aspect : 4;
      featureSize = Math.min(narrow ? 1.1 : 2.5, worldHeight * 0.36, worldHeight * camera.aspect * 0.5, sealWorld * 0.5);
      featurePoint = toWorld(cx, visibleTop - (featureSize / worldHeight) * 0.28, 0);
      smallSize = featureSize * (narrow ? 0.45 : 0.34);
      slotPoints = (narrow ? SLOTS_NARROW : SLOTS_WIDE).map(([x, y]) => toWorld(x, y, -1.2));
    }
    new ResizeObserver(layout).observe(stage);
    layout();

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
    let featured = -1;
    window.addEventListener("hero:progress", (event) => {
      progress = event.detail.p;
      if (reduceMotion || !visible) requestAnimationFrame(draw);
    });

    function setFeatured(index) {
      if (index === featured) return;
      featured = index;
      if (labelName) labelName.textContent = items[index].name;
      if (labelCount) labelCount.textContent = `${String(index + 1).padStart(2, "0")} / ${String(N).padStart(2, "0")}`;
      if (labelBox) {
        labelBox.classList.remove("is-changing");
        void labelBox.offsetWidth;
        labelBox.classList.add("is-changing");
      }
    }

    const start = performance.now();

    function draw(now) {
      const t = (now - start) / 1000;
      setFeatured(Math.min(N - 1, Math.floor(progress * N)));
      const ease = reduceMotion ? 1 : 0.09;
      const slots = slotPoints.length;

      items.forEach((item, i) => {
        // Posição no carrossel: 0 é o destaque, as demais seguem a ordem dos espaços.
        const order = (i - featured + N) % N;
        let target;
        let size;
        if (order === 0) {
          target = featurePoint.clone();
          target.y += Math.sin(t * 1.2) * 0.06;
          size = featureSize;
        } else if (order - 1 < slots) {
          target = slotPoints[order - 1].clone();
          target.y += Math.sin(t * 0.9 + i) * 0.08;
          size = smallSize;
        } else {
          target = featurePoint.clone();
          size = 0.001;
        }
        item.holder.position.lerp(target, ease);
        item.scale += (size * item.norm - item.scale) * ease;
        item.holder.scale.setScalar(Math.max(item.scale, 0.001));
        const turn = order === 0 ? progress * Math.PI * 4 : 0;
        item.inner.rotation.y = t * item.spin + turn + (order === 0 ? px * 0.6 : 0);
        item.inner.rotation.x = order === 0 ? py * 0.3 : Math.sin(t * 0.7 + i) * 0.25;
      });

      if (seal) seal.style.transform = `translateX(-50%) rotate(${progress * 300 + (reduceMotion ? 0 : t * 5)}deg)`;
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
