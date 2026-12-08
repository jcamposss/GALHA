/* =========================================================
   GALHA — maquete 3D interativa (Three.js)
   4 lajes com as plantas reais como textura, volumes de vidro,
   brises de madeira e elevador panorâmico.
   Fala com main.js via eventos "galha:floor" (entrada) e "galha:pick" (saída).
   ========================================================= */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const mainHost = document.querySelector("[data-model]");
if (mainHost) createBuilding(mainHost).catch((err) => { console.warn("Maquete 3D indisponível:", err); mainHost.classList.add("is-fallback"); });

/**
 * Cria uma maquete dentro de `host` (estrutura .model).
 * opts.linked: conversa com a página (eventos galha:floor / galha:pick)
 * opts.modal:  versão tela cheia (zoom liberado, sem botão de ativar no toque)
 */
export async function createBuilding(host, opts = {}) {
  const linked = opts.linked !== false;
  const modal = !!opts.modal;
  const wrap = host.querySelector(".model__canvas");
  const tagsLayer = host.querySelector(".model__tags");
  const infoB = host.querySelector(".model__info b");
  const infoS = host.querySelector(".model__info span");
  const btnExplode = host.querySelector(".model__explode");
  const btnActivate = host.querySelector(".model__activate");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const coarse = matchMedia("(pointer: coarse)").matches;
  const touchGate = coarse && !modal;
  const cleanups = [];

  const FLOORS = [
    { name: "Térreo", sub: "Cafeteria · recepção · lounge · vão livre", tex: "assets/3d/piso-0.webp" },
    { name: "1º Pavimento", sub: "Coworking e administração", tex: "assets/3d/piso-1.webp" },
    { name: "2º Pavimento", sub: "Produção audiovisual e eventos", tex: "assets/3d/piso-2.webp" },
    { name: "Cobertura", sub: "Rooftop · contemplação do Banhado", tex: "assets/3d/piso-3.webp" },
  ];
  const W = 8.4, D = 10.12, T = 0.3;
  const GAP_IN = 2.3, GAP_OUT = 4.4;

  /* ---------- renderer ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  wrap.appendChild(renderer.domElement);
  host.classList.remove("is-fallback");

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 300);

  /* ---------- luzes ---------- */
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0xcfb595, 1.25));
  const sun = new THREE.DirectionalLight(0xffe0bd, 2.4);
  sun.position.set(14, 26, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
  sun.shadow.camera.far = 80;
  sun.shadow.radius = 6;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd6de, 0.6);
  fill.position.set(-14, 10, -12);
  scene.add(fill);

  /* ---------- chão ---------- */
  const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.ShadowMaterial({ opacity: 0.16 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xb4783d, transparent: true, opacity: 0.35 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(9.2, 9.25, 128), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.005;
  scene.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(10.4, 10.42, 128), ringMat.clone());
  ring2.material.opacity = 0.18; ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.005;
  scene.add(ring2);

  /* ---------- texturas ---------- */
  const loader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const textures = await Promise.all(
    FLOORS.map((f) => new Promise((res) => loader.load(f.tex, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      res(t);
    }, undefined, () => res(null))))
  );

  /* ---------- pavimentos ---------- */
  const slabGeo = new THREE.BoxGeometry(W, T, D);
  const slabEdges = new THREE.EdgesGeometry(slabGeo);
  const volH = GAP_IN - T;
  const volGeo = new THREE.BoxGeometry(W - 0.04, volH, D - 0.04);
  const volEdges = new THREE.EdgesGeometry(volGeo);
  const sideColor = 0xeadcc8;

  const floors = FLOORS.map((f, i) => {
    const g = new THREE.Group();
    const top = new THREE.MeshStandardMaterial({ map: textures[i], color: textures[i] ? 0xffffff : 0xe9dcc9, roughness: 0.92, metalness: 0 });
    const side = new THREE.MeshStandardMaterial({ color: sideColor, roughness: 0.95 });
    const bottom = new THREE.MeshStandardMaterial({ color: 0xd8c6ad, roughness: 1 });
    const slab = new THREE.Mesh(slabGeo, [side, side, top, bottom, side, side]);
    slab.castShadow = true; slab.receiveShadow = true;
    slab.userData.floor = i;
    g.add(slab);
    const edge = new THREE.LineSegments(slabEdges, new THREE.LineBasicMaterial({ color: 0xb4783d, transparent: true, opacity: 0.9 }));
    g.add(edge);

    const glassMats = [];
    const fade = []; // materiais que somem quando a maquete explode
    if (i < 3) {
      const glass = new THREE.MeshStandardMaterial({ color: 0x8fb7bf, transparent: true, opacity: 0.1, roughness: 0.15, metalness: 0.1, depthWrite: false, side: THREE.DoubleSide });
      const vol = new THREE.Mesh(volGeo, glass);
      vol.position.y = T / 2 + volH / 2;
      vol.userData.floor = i;
      g.add(vol);
      const vEdge = new THREE.LineSegments(volEdges, new THREE.LineBasicMaterial({ color: 0x0b3644, transparent: true, opacity: 0.35 }));
      vEdge.position.copy(vol.position);
      g.add(vEdge);
      glassMats.push(glass);
      fade.push({ m: glass, base: 0.1 }, { m: vEdge.material, base: 0.35 });
    }
    if (i === 1 || i === 2) {
      // brises verticais de madeira na fachada
      const n = 38;
      const bMat = new THREE.MeshStandardMaterial({ color: 0x9a5a24, roughness: 0.7, transparent: true });
      const bGeo = new THREE.BoxGeometry(0.07, volH - 0.1, 0.16);
      const inst = new THREE.InstancedMesh(bGeo, bMat, n);
      const m = new THREE.Matrix4();
      for (let k = 0; k < n; k++) {
        m.makeTranslation(-W / 2 + 0.2 + k * ((W - 0.4) / (n - 1)), T / 2 + volH / 2, D / 2 + 0.1);
        inst.setMatrixAt(k, m);
      }
      inst.castShadow = true;
      g.add(inst);
      fade.push({ m: bMat, base: 1 });
    }
    if (i === 3) {
      // guarda-corpo de vidro do rooftop + pergolado
      const railGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(W - 0.06, 0.5, D - 0.06));
      const rail = new THREE.LineSegments(railGeo, new THREE.LineBasicMaterial({ color: 0x0b3644, transparent: true, opacity: 0.45 }));
      rail.position.y = T / 2 + 0.25;
      g.add(rail);
      const pg = new THREE.Group();
      const wood = new THREE.MeshStandardMaterial({ color: 0x8a4a12, roughness: 0.75, transparent: true });
      const post = new THREE.BoxGeometry(0.08, 1, 0.08);
      [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]].forEach(([x, z]) => {
        const p = new THREE.Mesh(post, wood); p.position.set(x, 0.5, z); p.castShadow = true; pg.add(p);
      });
      for (let k = 0; k < 9; k++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.06), wood);
        b.position.set(0, 1.02, -0.8 + k * 0.2); b.castShadow = true; pg.add(b);
      }
      // centro do pergolado na planta do rooftop (~49% x, ~47% y da textura)
      pg.position.set((0.49 - 0.5) * W, T / 2, (0.47 - 0.5) * D);
      g.add(pg);
      fade.push({ m: wood, base: 1 });
    }

    scene.add(g);
    return {
      i, g, slab, top,
      mats: [top, side, bottom, edge.material],
      fade, glassMats,
      opacity: 1, opacityT: 1, lift: 0, liftT: 0, glow: 0, glowT: 0,
    };
  });

  /* elevador panorâmico (cilindro de vidro que acompanha a altura) */
  const elevMat = new THREE.MeshStandardMaterial({ color: 0x8fb7bf, transparent: true, opacity: 0.14, roughness: 0.1, depthWrite: false });
  const elev = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1, 40, 1, true), elevMat);
  const elevEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.42, 0.42, 1, 32, 1), 30), new THREE.LineBasicMaterial({ color: 0x0b3644, transparent: true, opacity: 0.3 }));
  elev.position.set(W / 2 - 0.05, 0, D / 2 + 0.55);
  elevEdge.position.copy(elev.position);
  scene.add(elev, elevEdge);

  /* ---------- etiquetas HTML ---------- */
  const tags = FLOORS.map((f, i) => {
    const b = document.createElement("button");
    b.className = "mtag";
    b.type = "button";
    b.innerHTML = `<b>${i === 3 ? "R" : i}</b>${f.name}`;
    b.addEventListener("click", () => { select(String(i)); emit(String(i)); });
    tagsLayer.appendChild(b);
    return b;
  });

  /* ---------- câmera / controles ---------- */
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.enablePan = false;
  controls.enableZoom = modal;
  controls.minDistance = 14;
  controls.maxDistance = 90;
  controls.rotateSpeed = 0.7;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = 1.38;
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.7;
  const target = new THREE.Vector3(0, 4, 0);
  controls.target.copy(target);

  let baseDist = 36;
  const setCamera = (dist) => {
    const az = THREE.MathUtils.degToRad(38), pol = THREE.MathUtils.degToRad(60);
    camera.position.set(
      target.x + dist * Math.sin(pol) * Math.sin(az),
      target.y + dist * Math.cos(pol),
      target.z + dist * Math.sin(pol) * Math.cos(az)
    );
    camera.lookAt(target);
  };

  let idleTimer;
  controls.addEventListener("start", () => { controls.autoRotate = false; clearTimeout(idleTimer); intro.done = true; });
  controls.addEventListener("end", () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => (controls.autoRotate = !reduced), 6000); });

  // toque: só gira depois de ativar, para não travar a rolagem da página
  if (touchGate) {
    host.classList.add("is-touch");
    controls.enabled = false;
    btnActivate.addEventListener("click", () => { host.classList.add("is-active"); controls.enabled = true; });
  }

  /* ---------- estado ---------- */
  let explode = 0, explodeT = 0, sel = null;
  let focusY = 0, focusYT = 0;

  function select(n) {
    sel = n === "all" || n == null ? null : +n;
    floors.forEach((f) => {
      f.opacityT = sel === null || f.i === sel ? 1 : 0.12;
      f.liftT = sel === f.i ? 0.9 : 0;
    });
    tags.forEach((t, i) => { t.classList.toggle("is-on", sel === i); t.classList.toggle("is-dim", sel !== null && sel !== i); });
    if (sel !== null) setExplode(true);
    infoB.textContent = sel === null ? "Todos os pavimentos" : FLOORS[sel].name;
    infoS.textContent = sel === null ? (coarse ? "Toque num andar para isolar" : "Arraste para girar · clique num andar") : FLOORS[sel].sub;
  }
  function setExplode(on) {
    explodeT = on ? 1 : 0;
    btnExplode.setAttribute("aria-pressed", String(on));
  }
  const emit = (n) => linked && window.dispatchEvent(new CustomEvent("galha:pick", { detail: n }));
  if (linked) {
    const onFloor = (e) => select(e.detail);
    window.addEventListener("galha:floor", onFloor);
    cleanups.push(() => window.removeEventListener("galha:floor", onFloor));
  }
  btnExplode.addEventListener("click", () => {
    const on = explodeT < 0.5;
    setExplode(on);
    if (!on && sel !== null) { select("all"); emit("all"); }
  });
  select("all");

  /* ---------- picking ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pickables = floors.flatMap((f) => f.g.children.filter((c) => c.isMesh && c.userData.floor !== undefined));
  const hit = (e) => {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(pickables, false).filter((h) => floors[h.object.userData.floor].opacity > 0.3);
    return hits.length ? hits[0].object.userData.floor : null;
  };
  let down = null, hover = null;
  renderer.domElement.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 6) return;
    const f = hit(e);
    const n = f === null || f === sel ? "all" : String(f);
    select(n); emit(n);
  });
  if (!coarse) {
    renderer.domElement.addEventListener("pointermove", (e) => {
      if (down) return;
      hover = hit(e);
      host.classList.toggle("is-hover", hover !== null);
    });
    renderer.domElement.addEventListener("pointerleave", () => { hover = null; host.classList.remove("is-hover"); });
  }

  /* ---------- tamanho ---------- */
  const resize = () => {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const fitR = 11.2;
    baseDist = fitR / (Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect * 1.05));
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  cleanups.push(() => ro.disconnect());
  resize();
  setCamera(baseDist + 14);

  /* ---------- entrada + visibilidade ---------- */
  const intro = { t: 0, running: false, done: false };
  let visible = false, started = false;
  const io = new IntersectionObserver((ents) => {
    visible = ents[0].isIntersecting;
    if (visible && !started) {
      started = true;
      intro.running = !reduced;
      setTimeout(() => setExplode(true), reduced ? 0 : 900);
      if (reduced) setCamera(baseDist);
    }
    if (!visible && touchGate) { host.classList.remove("is-active"); controls.enabled = false; }
  }, { threshold: 0.25 });
  io.observe(host);
  cleanups.push(() => io.disconnect());

  /* ---------- loop ---------- */
  const v = new THREE.Vector3();
  const clock = new THREE.Clock();
  const dir = new THREE.Vector3();
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible) return;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 5);

    explode += (explodeT - explode) * k;
    const gap = GAP_IN + (GAP_OUT - GAP_IN) * explode;
    const stackH = gap * 3 + T;

    floors.forEach((f) => {
      f.opacity += (f.opacityT - f.opacity) * k;
      f.lift += (f.liftT - f.lift) * k;
      f.glowT = hover === f.i && sel !== f.i ? 1 : 0;
      f.glow += (f.glowT - f.glow) * k;
      f.g.position.y = T / 2 + f.i * gap + f.lift;
      const op = f.opacity;
      const tr = op < 0.995;
      f.mats.forEach((m) => {
        if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true; }
        m.opacity = op; m.depthWrite = op > 0.5;
      });
      f.slab.castShadow = op > 0.5;
      f.fade.forEach(({ m, base }) => { m.opacity = base * op * (1 - explode * 0.85); m.visible = m.opacity > 0.01; });
      f.top.emissive.setHex(0xb4783d);
      f.top.emissiveIntensity = f.glow * 0.18;
    });
    elev.scale.y = elevEdge.scale.y = stackH + 0.6;
    elev.position.y = elevEdge.position.y = (stackH + 0.6) / 2;
    elevMat.opacity = 0.14 * (sel === null ? 1 : 0.4);

    focusYT = sel === null ? stackH / 2 : T / 2 + sel * gap + 0.9;
    focusY += (focusYT - focusY) * k;
    const dy = focusY - controls.target.y;
    controls.target.y += dy;
    camera.position.y += dy;

    if (intro.running && !intro.done) {
      intro.t = Math.min(1, intro.t + dt / 2.4);
      dir.subVectors(camera.position, controls.target).normalize();
      const dist = baseDist + 14 * (1 - easeOut(intro.t));
      camera.position.copy(controls.target).addScaledVector(dir, dist);
      if (intro.t >= 1) intro.running = false;
    }

    controls.update();
    renderer.render(scene, camera);

    // etiquetas
    const w = wrap.clientWidth, h = wrap.clientHeight;
    floors.forEach((f, i) => {
      v.set(-W / 2, f.g.position.y + T / 2, D / 2).project(camera);
      const tw = tags[i].offsetWidth || 90;
      const x = Math.max(tw + 10, Math.min(w - 10, (v.x * 0.5 + 0.5) * w));
      const y = Math.max(60, Math.min(h - 90, (-v.y * 0.5 + 0.5) * h));
      tags[i]._x = x - tw - 6; tags[i]._y = y;
    });
    const list = [...tags].sort((a, b) => a._y - b._y);
    for (let i = 1; i < list.length; i++) if (list[i]._y - list[i - 1]._y < 30) list[i]._y = list[i - 1]._y + 30;
    list.forEach((t) => (t.style.transform = `translate(${t._x.toFixed(1)}px, ${t._y.toFixed(1)}px) translateY(-50%)`));
  });

  return {
    select,
    setExplode,
    floors: FLOORS,
    destroy() {
      renderer.setAnimationLoop(null);
      cleanups.forEach((f) => f());
      controls.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const m = o.material;
        (Array.isArray(m) ? m : m ? [m] : []).forEach((mm) => { if (mm.map) mm.map.dispose(); mm.dispose(); });
      });
      renderer.dispose();
      renderer.domElement.remove();
      tagsLayer.innerHTML = "";
    },
  };
}
