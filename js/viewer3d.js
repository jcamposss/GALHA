/* =========================================================
   GALHA — visualizador 3D em tela cheia
   · "building": a maquete dos pavimentos (reaproveita model3d.js)
   · detalhes construtivos: camadas explodidas, giráveis e clicáveis
   Abre via window.GALHA3D.open(chave, elementoDeOrigem)
   ========================================================= */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createBuilding } from "./model3d.js";

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CUBE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8 20 7.2v9.6l-8 4.4-8-4.4V7.2z M4 7.2l8 4.4 8-4.4 M12 11.6v9.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';

/* ---------------- texturas procedurais ---------------- */
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}
const rnd = (a, b) => a + Math.random() * (b - a);
const speckle = (base, specks, rep) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  specks.forEach(([col, n, r0, r1]) => {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) { g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(r0, r1), 0, 7); g.fill(); }
  });
}, rep);
const tiles = (base, line, cols, rows, rep, jitter = 0) => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(0,0,0,${rnd(0, .035)})`; g.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
  g.strokeStyle = line; g.lineWidth = 3;
  for (let x = 0; x <= cols; x++) { g.beginPath(); g.moveTo((x / cols) * w + rnd(-jitter, jitter), 0); g.lineTo((x / cols) * w + rnd(-jitter, jitter), h); g.stroke(); }
  for (let y = 0; y <= rows; y++) { g.beginPath(); g.moveTo(0, (y / rows) * h + rnd(-jitter, jitter)); g.lineTo(w, (y / rows) * h + rnd(-jitter, jitter)); g.stroke(); }
}, rep);
const fibers = (base, col, rep) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.strokeStyle = col; g.lineWidth = 1.2;
  for (let i = 0; i < 900; i++) { const x = rnd(0, w), y = rnd(0, h), a = rnd(0, 6.3), l = rnd(4, 14); g.globalAlpha = rnd(.2, .7); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
}, rep);

const TEX = {};
const tex = (k) => TEX[k] || (TEX[k] = ({
  concrete: () => speckle("#bdb7ae", [["#a9a297", 900, .6, 1.6], ["#d3cdc4", 600, .5, 1.4]], [2, 1]),
  gravel: () => speckle("#9d978c", [["#7d776d", 380, 2, 5], ["#c2bcb1", 380, 2, 5], ["#6d675e", 200, 1.5, 3.5]], [3, 2]),
  soil: () => speckle("#5a3d29", [["#3f2919", 700, 1, 3], ["#7a573c", 500, 1, 2.6]], [3, 2]),
  stone: () => tiles("#cfc7b9", "#9e9586", 5, 4, [1, 1], 14),
  porcelain: () => tiles("#ede8df", "#cfc7bb", 4, 3, [1, 1]),
  wool: () => fibers("#c9c56e", "#8f8a2f", [2, 2]),
  felt: () => fibers("#dad4c8", "#b3ab9c", [2, 2]),
}[k])());

const mat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, transparent: true, ...o });

/* ---------------- construtores reutilizáveis ---------------- */
const slabBox = (W, h, D, m) => { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(W, h, D), m); b.castShadow = b.receiveShadow = true; g.add(b); return g; };

/* =========================================================
   CATÁLOGO DOS DETALHES
   axis: direção da "explosão" · layers: de baixo/trás para cima/frente
   ========================================================= */
const W = 6, D = 4;
const DETAILS = {
  drenante: {
    title: "Piso drenante",
    img: "assets/img/det-piso-drenante.webp",
    text: "Placa de concreto poroso sobre camadas filtrantes e drenantes — favorece o manejo das águas pluviais e protege as camadas inferiores.",
    axis: "y", gap: 0.55,
    layers: [
      { name: "Laje de concreto", desc: "Estrutura que recebe o sistema.", h: 0.8, m: () => mat({ map: tex("concrete") }) },
      { name: "Impermeabilização", desc: "Manta que impede a passagem de água para a laje.", h: 0.1, m: () => mat({ color: 0x2c2a28, roughness: .5 }) },
      { name: "Isolamento térmico", desc: "Reduz a troca de calor com o ambiente abaixo.", h: 0.28, m: () => mat({ color: 0xe8d59b }) },
      { name: "Proteção contra raízes", desc: "Barreira que protege a impermeabilização.", h: 0.06, m: () => mat({ color: 0x4a4a46, roughness: .6 }) },
      { name: "Camada drenante", desc: "Brita que conduz a água infiltrada até os ralos.", h: 0.3, m: () => mat({ map: tex("gravel") }) },
      { name: "Camada filtrante", desc: "Manta que retém finos e evita entupimentos.", h: 0.06, m: () => mat({ map: tex("felt") }) },
      { name: "Placa de concreto poroso", desc: "Revestimento permeável: a chuva atravessa o piso.", h: 0.24, m: () => mat({ map: tex("stone") }) },
    ],
  },
  verde: {
    title: "Laje verde",
    img: "assets/img/det-laje-verde.webp",
    text: "Permite jardins sobre a estrutura do rooftop, com camadas de drenagem, filtragem e proteção.",
    axis: "y", gap: 0.55,
    layers: [
      { name: "Laje de concreto", desc: "Estrutura dimensionada para a carga do jardim.", h: 0.8, m: () => mat({ map: tex("concrete") }) },
      { name: "Impermeabilização", desc: "Protege a laje da umidade constante.", h: 0.1, m: () => mat({ color: 0x2c2a28, roughness: .5 }) },
      { name: "Proteção contra raízes", desc: "Impede que as raízes perfurem a impermeabilização.", h: 0.06, m: () => mat({ color: 0x3f4a3c, roughness: .6 }) },
      { name: "Camada drenante", desc: "Escoa o excesso de água da irrigação e da chuva.", h: 0.3, m: () => mat({ map: tex("gravel") }) },
      { name: "Manta geotêxtil", desc: "Separa o substrato da drenagem.", h: 0.05, m: () => mat({ map: tex("felt") }) },
      { name: "Substrato vegetal", desc: "Terra preparada para o crescimento das plantas.", h: 0.36, m: () => mat({ map: tex("soil") }) },
      { name: "Vegetação", desc: "Grama e forrações do jardim do rooftop.", h: 0.08, build: grass },
    ],
  },
  deck: {
    title: "Deck drenante",
    img: "assets/img/det-deck.webp",
    text: "Réguas de madeira WPC sobre estrutura elevada com apoios reguláveis — a água escoa por baixo e as camadas ficam acessíveis para manutenção.",
    axis: "y", gap: 0.6,
    layers: [
      { name: "Laje de concreto", desc: "Base estrutural do rooftop.", h: 0.8, m: () => mat({ map: tex("concrete") }) },
      { name: "Impermeabilização", desc: "Superfície por onde a água escoa sob o deck.", h: 0.1, m: () => mat({ color: 0x2c2a28, roughness: .5 }) },
      { name: "Apoios reguláveis", desc: "Pedestais que nivelam o deck e criam o vão de drenagem.", h: 0.45, build: pedestals },
      { name: "Barrotes de alumínio", desc: "Estrutura que recebe as réguas.", h: 0.1, build: joists },
      { name: "Réguas de madeira WPC", desc: "Madeira composta, resistente à água e ao sol.", h: 0.1, build: planks },
    ],
  },
  nervurada: {
    title: "Laje nervurada bidirecional protendida",
    img: "assets/img/det-laje-nervurada.webp",
    text: "Nervuras em duas direções distribuem os esforços e vencem os grandes vãos — é o que permite o térreo aberto do GALHA.",
    axis: "y", gap: 0.6,
    layers: [
      { name: "Nervuras bidirecionais", desc: "Vigas cruzadas protendidas: leveza com grandes vãos.", h: 0.55, build: ribs },
      { name: "Capa de concreto", desc: "Mesa de compressão que une as nervuras.", h: 0.18, m: () => mat({ map: tex("concrete") }) },
      { name: "Camada de regularização", desc: "Nivela a superfície para o acabamento.", h: 0.1, m: () => mat({ color: 0xcfc8bc }) },
      { name: "Porcelanato Kalks Off White", desc: "Acabamento claro especificado no projeto.", h: 0.06, m: () => mat({ map: tex("porcelain"), roughness: .35 }) },
    ],
  },
  acustica: {
    title: "Parede acústica",
    img: "assets/img/det-parede-acustica.webp",
    text: "Vedação dos estúdios: placas duplas de gesso acartonado, lã de rocha e câmara de ar reduzem a propagação de ruídos.",
    axis: "x", gap: 0.7, H: 4.2, D: 3,
    layers: [
      { name: "Placa dupla de gesso", desc: "Massa nas faces: bloqueia a passagem do som.", h: 0.24, m: () => mat({ color: 0xf4f1ea, roughness: .7 }) },
      { name: "Lã de rocha", desc: "Absorve a energia sonora dentro da parede.", h: 0.5, m: () => mat({ map: tex("wool") }) },
      { name: "Câmara de ar", desc: "Desacopla as faces e melhora o isolamento.", h: 0.45, build: airGap },
      { name: "Lã de rocha", desc: "Segunda camada absorvente.", h: 0.5, m: () => mat({ map: tex("wool") }) },
      { name: "Placa dupla de gesso", desc: "Face voltada para o estúdio.", h: 0.24, m: () => mat({ color: 0xf4f1ea, roughness: .7 }) },
    ],
  },
  brise30: {
    title: "Brise inclinado 30°",
    img: "assets/img/det-brise.webp",
    text: "Na fachada leste, brises metálicos verticais em metalon marrom, inclinados a 30°, compõem a fachada e controlam a exposição dos ambientes.",
    axis: "z", gap: 0.9, H: 5,
    slider: { label: "Inclinação dos brises", min: 0, max: 75, value: 30, unit: "°" },
    layers: [
      { name: "Pilar em concreto", desc: "Elemento de apoio na fachada.", h: 1.0, build: (c) => slabBox(1.0, c.H, 1.0, mat({ map: tex("concrete") })) },
      { name: "Mãos-francesas metálicas", desc: "Suportes que afastam os brises da fachada.", h: 0.6, build: brackets },
      { name: "Brises em metalon marrom", desc: "Lâminas verticais inclinadas a 30° no projeto.", h: 1.0, build: slats(6, 0.12, 0.8, 0x8a4a12, 0.42) },
    ],
  },
  brisemovel: {
    title: "Brise-soleil móvel",
    img: "assets/img/det-brise-movel.webp",
    text: "Na fachada oeste, painéis pivotantes com rotação axial ajustam a entrada de sol nos vidros. Gire os painéis e veja a sombra mudar.",
    axis: "z", gap: 1.1, H: 4.6, sun: true,
    slider: { label: "Rotação dos painéis", min: 0, max: 90, value: 40, unit: "°" },
    layers: [
      { name: "Fachada envidraçada", desc: "Vidro protegido do sol da tarde.", h: 0.1, build: glassWall },
      { name: "Eixos pivotantes", desc: "Permitem a rotação axial de cada painel.", h: 0.1, build: axles },
      { name: "Painéis em madeira", desc: "Lâminas móveis: abertas, deixam a luz entrar; fechadas, sombreiam.", h: 0.6, build: slats(10, 0.06, 0.55, 0x9a5a24, 0.6) },
    ],
  },
  escada: {
    title: "Escada externa retrátil",
    img: "assets/img/det-escada.webp",
    text: "Escada de emergência do rooftop na fachada lateral. O último lance é retrátil: fica recolhido e desce quando necessário.",
    axis: "z", gap: 1.2, H: 7,
    slider: { label: "Lance retrátil", min: 0, max: 100, value: 100, unit: "%", labels: ["Fechada", "Aberta"] },
    layers: [
      { name: "Fachada lateral", desc: "Plano em que a escada se apoia.", h: 0.2, build: (c) => slabBox(5, c.H, 0.2, mat({ color: 0xe9e3d8 })) },
      { name: "Lances fixos e patamares", desc: "Estrutura metálica com guarda-corpo.", h: 1.0, build: stairs },
      { name: "Lance retrátil", desc: "Desliza para baixo até o chão quando aberto.", h: 0.4, build: ladder },
    ],
  },
};

/* ---------------- construtores das peças especiais ---------------- */
function grass(c) {
  const g = new THREE.Group();
  const n = 1800;
  const geo = new THREE.ConeGeometry(0.025, 0.28, 3);
  geo.translate(0, 0.14, 0);
  const m = mat({ color: 0xffffff, roughness: .8 });
  const inst = new THREE.InstancedMesh(geo, m, n);
  const o = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    o.position.set(rnd(-c.W / 2 + .05, c.W / 2 - .05), -0.04, rnd(-c.D / 2 + .05, c.D / 2 - .05));
    o.rotation.set(rnd(-.35, .35), rnd(0, 6.3), rnd(-.35, .35));
    o.scale.setScalar(rnd(.6, 1.3));
    o.updateMatrix(); inst.setMatrixAt(i, o.matrix);
    inst.setColorAt(i, col.setHSL(rnd(.24, .3), rnd(.35, .55), rnd(.28, .42)));
  }
  inst.castShadow = true;
  g.add(inst);
  return g;
}
function pedestals(c) {
  const g = new THREE.Group();
  const m = mat({ color: 0x3d3b38, roughness: .5 });
  const geo = new THREE.CylinderGeometry(0.09, 0.16, c.h, 18);
  const head = new THREE.CylinderGeometry(0.22, 0.22, 0.04, 18);
  for (let x = -2.2; x <= 2.21; x += 1.1) for (let z = -1.4; z <= 1.41; z += 1.4) {
    const p = new THREE.Mesh(geo, m); p.position.set(x, 0, z); p.castShadow = true; g.add(p);
    const h = new THREE.Mesh(head, m); h.position.set(x, c.h / 2, z); g.add(h);
  }
  return g;
}
function joists(c) {
  const g = new THREE.Group();
  const m = mat({ color: 0xb9bcc0, roughness: .35, metalness: .6 });
  for (let x = -2.2; x <= 2.21; x += 1.1) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, c.h, c.D - .2), m); b.position.x = x; b.castShadow = true; g.add(b); }
  return g;
}
function planks(c) {
  const g = new THREE.Group();
  const n = 9, gap = 0.05, w = (c.D - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const m = mat({ color: new THREE.Color().setHSL(.07, .5, rnd(.3, .36)), roughness: .7 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(c.W, c.h, w), m);
    b.position.z = -c.D / 2 + w / 2 + i * (w + gap); b.castShadow = b.receiveShadow = true; g.add(b);
  }
  return g;
}
function ribs(c) {
  const g = new THREE.Group();
  const m = mat({ map: tex("concrete") });
  const t = 0.16;
  for (let x = -c.W / 2 + t / 2; x <= c.W / 2; x += (c.W - t) / 6) { const b = new THREE.Mesh(new THREE.BoxGeometry(t, c.h, c.D), m); b.position.x = x; b.castShadow = b.receiveShadow = true; g.add(b); }
  for (let z = -c.D / 2 + t / 2; z <= c.D / 2; z += (c.D - t) / 4) { const b = new THREE.Mesh(new THREE.BoxGeometry(c.W, c.h, t), m); b.position.z = z; b.castShadow = b.receiveShadow = true; g.add(b); }
  return g;
}
function airGap(c) {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(c.h, c.H, c.D);
  const m = mat({ color: 0xbfe0e6, opacity: .18, depthWrite: false });
  g.add(new THREE.Mesh(geo, m));
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineDashedMaterial({ color: 0x0b3644, dashSize: .12, gapSize: .08, transparent: true }));
  e.computeLineDistances(); g.add(e);
  return g;
}
function brackets(c) {
  const g = new THREE.Group();
  const m = mat({ color: 0x5a3b22, roughness: .45, metalness: .4 });
  [-1.7, 0, 1.7].forEach((y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, c.h), m); b.position.y = y; b.castShadow = true; g.add(b); });
  return g;
}
function slats(n, t, depth, color, spacing) {
  return (c) => {
    const g = new THREE.Group();
    g.userData.rotors = [];
    for (let i = 0; i < n; i++) {
      const piv = new THREE.Group();
      piv.position.x = (i - (n - 1) / 2) * spacing;
      const m = mat({ color: new THREE.Color(color).offsetHSL(0, 0, rnd(-.03, .03)), roughness: .65 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(t, c.H - 0.3, depth), m);
      b.castShadow = b.receiveShadow = true;
      piv.add(b); g.add(piv); g.userData.rotors.push(piv);
    }
    g.userData.apply = (v) => g.userData.rotors.forEach((r) => (r.rotation.y = THREE.MathUtils.degToRad(v)));
    return g;
  };
}
function glassWall(c) {
  const g = new THREE.Group();
  const w = 6.4;
  g.add(new THREE.Mesh(new THREE.BoxGeometry(w, c.H, 0.05), mat({ color: 0x9cc3ca, opacity: .35, roughness: .1, metalness: .1, depthWrite: false })));
  const fm = mat({ color: 0x2f3a3d, roughness: .4, metalness: .5 });
  for (let x = -w / 2; x <= w / 2 + .01; x += w / 4) { const b = new THREE.Mesh(new THREE.BoxGeometry(.06, c.H, .08), fm); b.position.x = x; g.add(b); }
  [-c.H / 2, c.H / 2].forEach((y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, .08, .08), fm); b.position.y = y; g.add(b); });
  return g;
}
function axles(c) {
  const g = new THREE.Group();
  const m = mat({ color: 0x3a3a3a, roughness: .3, metalness: .7 });
  for (let i = 0; i < 10; i++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, c.H, 8), m); r.position.x = (i - 4.5) * 0.6; g.add(r); }
  return g;
}
function stairs(c) {
  const g = new THREE.Group();
  const steel = mat({ color: 0x8d9295, roughness: .4, metalness: .6 });
  const rail = new THREE.LineBasicMaterial({ color: 0x2f3a3d, transparent: true });
  const landY = [2.2, 3.8, 5.4, 7.0].map((y) => y - c.H / 2);
  landY.forEach((y, i) => {
    const x = i % 2 ? 1.4 : -1.4;
    const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, .08, 1), steel); l.position.set(x, y, 0); l.castShadow = true; g.add(l);
    if (i < landY.length - 1) {
      const x2 = -x, dy = landY[i + 1] - y, len = Math.hypot(1.6, dy);
      const f = new THREE.Mesh(new THREE.BoxGeometry(len, .08, .9), steel);
      f.position.set(0, y + dy / 2, 0); f.rotation.z = Math.atan2(dy, x2 - x); f.castShadow = true; g.add(f);
      for (let k = 1; k < 8; k++) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(.12, .05, .9), steel);
        s.position.set(x + (x2 - x) * (k / 8), y + dy * (k / 8) + .06, 0); g.add(s);
      }
      const pts = [new THREE.Vector3(x, y + 1, .45), new THREE.Vector3(x2, y + dy + 1, .45)];
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), rail));
    }
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.2, 1, 1)), rail);
    box.position.set(x, y + .5, 0); g.add(box);
  });
  return g;
}
function ladder(c) {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  const steel = mat({ color: 0x6f767a, roughness: .35, metalness: .7 });
  const L = 2.3;
  [-.3, .3].forEach((x) => { const r = new THREE.Mesh(new THREE.BoxGeometry(.05, L, .05), steel); r.position.set(x, 0, 0); r.castShadow = true; inner.add(r); });
  for (let k = 0; k < 8; k++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(.02, .02, .6, 6), steel); s.rotation.z = Math.PI / 2; s.position.y = -L / 2 + .15 + k * (L - .3) / 7; inner.add(s); }
  g.add(inner);
  g.position.x = -1.4;
  const topY = 2.2 - c.H / 2;
  g.userData.apply = (v) => { const t = v / 100; inner.position.y = (topY - 0.2 + L / 2) * (1 - t) + (-c.H / 2 + L / 2) * t; };
  return g;
}

/* =========================================================
   MODAL
   ========================================================= */
let modal, current = null, lastFocus = null, lockY = 0;
const lockScroll = (on) => {
  const b = document.body;
  if (on) {
    lockY = scrollY;
    Object.assign(b.style, { position: "fixed", top: `-${lockY}px`, left: "0", right: "0", width: "100%" });
  } else {
    Object.assign(b.style, { position: "", top: "", left: "", right: "", width: "" });
    scrollTo(0, lockY);
  }
};

function ensureModal() {
  if (modal) return modal;
  modal = document.createElement("div");
  modal.className = "v3d";
  modal.setAttribute("data-lenis-prevent", "");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.hidden = true;
  modal.innerHTML = `
    <div class="v3d__panel">
      <div class="v3d__stage"></div>
      <aside class="v3d__side">
        <div class="v3d__head">
          <p class="v3d__k">${CUBE}<span>Visualização 3D</span></p>
          <h3 class="v3d__title"></h3>
          <p class="v3d__text"></p>
        </div>
        <div class="v3d__controls"></div>
        <ol class="v3d__legend"></ol>
        <figure class="v3d__orig"><img alt="" /><figcaption>Desenho original da prancha</figcaption></figure>
      </aside>
      <button class="v3d__close" aria-label="Fechar visualização 3D">×</button>
      <p class="v3d__hint">Arraste para girar · role ou pince para aproximar</p>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelector(".v3d__close").addEventListener("click", close);
  modal.addEventListener("click", (e) => e.target === modal && close());
  addEventListener("keydown", (e) => e.key === "Escape" && !modal.hidden && close());
  return modal;
}

function close() {
  if (!modal || modal.hidden) return;
  modal.classList.remove("is-open");
  document.documentElement.classList.remove("v3d-open");
  lockScroll(false);
  window.dispatchEvent(new CustomEvent("galha:modal", { detail: false }));
  setTimeout(() => {
    modal.hidden = true;
    current && current.destroy();
    current = null;
    modal.querySelector(".v3d__stage").innerHTML = "";
  }, 350);
  lastFocus && lastFocus.focus && lastFocus.focus();
}

async function open(key, from) {
  ensureModal();
  lastFocus = from || document.activeElement;
  const stage = modal.querySelector(".v3d__stage");
  const legend = modal.querySelector(".v3d__legend");
  const controls = modal.querySelector(".v3d__controls");
  const orig = modal.querySelector(".v3d__orig");
  stage.innerHTML = ""; legend.innerHTML = ""; controls.innerHTML = "";
  if (modal.hidden) lockScroll(true);
  modal.hidden = false;
  document.documentElement.classList.add("v3d-open");
  window.dispatchEvent(new CustomEvent("galha:modal", { detail: true }));
  requestAnimationFrame(() => modal.classList.add("is-open"));
  modal.querySelector(".v3d__close").focus();

  if (key === "building") {
    modal.querySelector(".v3d__title").textContent = "Maquete dos pavimentos";
    modal.querySelector(".v3d__text").textContent = "Os quatro níveis do GALHA com as plantas do projeto. Gire, aproxime, explodir ou montar, e toque em um andar para isolá-lo.";
    orig.hidden = true;
    stage.innerHTML = `<div class="model model--modal"><div class="model__canvas"></div><div class="model__tags"></div>
      <div class="model__top"><span></span><span class="model__actions"><button class="model__explode" aria-pressed="true"><span class="model__explode-on">Montar</span><span class="model__explode-off">Explodir</span></button></span></div>
      <div class="model__info"><b></b><span></span></div><button class="model__activate" hidden></button></div>`;
    const api = await createBuilding(stage.querySelector(".model"), { linked: false, modal: true });
    current = api;
    const names = ["Térreo", "1º Pavimento", "2º Pavimento", "Cobertura"];
    const items = ["Todos", ...names].map((n, i) => {
      const li = document.createElement("li");
      li.innerHTML = `<button><i>${i === 0 ? "∗" : i === 4 ? "R" : i - 1}</i><span><b>${n}</b>${i ? api.floors[i - 1].sub : "Visão completa do edifício"}</span></button>`;
      li.querySelector("button").addEventListener("click", () => { api.select(i ? String(i - 1) : "all"); mark(i); });
      legend.appendChild(li);
      return li;
    });
    const mark = (i) => items.forEach((li, k) => li.classList.toggle("is-on", k === i));
    mark(0);
    return;
  }

  const spec = DETAILS[key];
  if (!spec) return;
  modal.querySelector(".v3d__title").textContent = spec.title;
  modal.querySelector(".v3d__text").textContent = spec.text;
  orig.hidden = false;
  orig.querySelector("img").src = spec.img;
  current = createLayers(stage, spec, { legend, controls });
}

/* =========================================================
   VISUALIZADOR DE CAMADAS
   ========================================================= */
function createLayers(stage, spec, ui) {
  const H = spec.H || 4, DD = spec.D || D;
  const canvasWrap = document.createElement("div");
  canvasWrap.className = "v3d__canvas";
  const tagLayer = document.createElement("div");
  tagLayer.className = "v3d__tags";
  const bar = document.createElement("div");
  bar.className = "v3d__bar";
  bar.innerHTML = `<button class="v3d__explode" aria-pressed="true"><span class="on">Montar</span><span class="off">Explodir</span></button><button class="v3d__reset">Ver todas</button>`;
  const info = document.createElement("div");
  info.className = "v3d__info";
  info.innerHTML = "<b></b><span></span>";
  stage.append(canvasWrap, tagLayer, bar, info);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  canvasWrap.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0xcdb597, 1.2));
  const sun = new THREE.DirectionalLight(0xffe0bd, spec.sun ? 3 : 2.2);
  sun.position.set(spec.sun ? -9 : 8, spec.sun ? 9 : 14, spec.sun ? 8 : 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, far: 60 });
  sun.shadow.radius = 5; sun.shadow.bias = -0.0006;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xbcd6de, .55); fill.position.set(-8, 6, -8); scene.add(fill);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: spec.sun ? .28 : .14 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  scene.add(ground);

  /* camadas */
  const layers = spec.layers.map((L, i) => {
    const ctx = { W, D: DD, H, h: L.h };
    let obj;
    if (L.build) obj = L.build(ctx);
    else {
      const geo = spec.axis === "x" ? new THREE.BoxGeometry(L.h, H, DD) : new THREE.BoxGeometry(W, L.h, DD);
      obj = slabBox(1, 1, 1, L.m());
      obj.children[0].geometry.dispose();
      obj.children[0].geometry = geo;
    }
    const outer = new THREE.Group();
    outer.add(obj);
    scene.add(outer);
    const mats = [];
    outer.traverse((o) => {
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.userData.base = m.opacity; mats.push(m); });
      if (o.isMesh || o.isInstancedMesh) o.userData.layer = i;
    });
    return { L, i, outer, obj, mats, op: 1, opT: 1, lift: 0, liftT: 0 };
  });
  const n = layers.length;

  /* posições */
  const sizes = spec.layers.map((L) => L.h);
  const total0 = sizes.reduce((a, b) => a + b, 0);
  let explode = 0, explodeT = 0, sel = null;
  const place = () => {
    const g = spec.gap * explode;
    const total = total0 + g * (n - 1);
    let acc = 0;
    layers.forEach((ly, i) => {
      const c = acc + sizes[i] / 2 + i * g + ly.lift;
      acc += sizes[i];
      if (spec.axis === "y") ly.outer.position.set(0, c, 0);
      else if (spec.axis === "x") ly.outer.position.set(c - total / 2, H / 2, 0);
      else ly.outer.position.set(0, H / 2, c - total / 2);
    });
    return total;
  };

  /* parâmetro (slider) */
  let param = spec.slider ? spec.slider.value : 0, paramT = param;
  const applyParam = () => layers.forEach((ly) => ly.obj.userData.apply && ly.obj.userData.apply(param));
  if (spec.slider) {
    const s = spec.slider;
    const wrap = document.createElement("label");
    wrap.className = "v3d__slider";
    wrap.innerHTML = `<span><b>${s.label}</b><em></em></span><input type="range" min="${s.min}" max="${s.max}" value="${s.value}" />${s.labels ? `<small><i>${s.labels[0]}</i><i>${s.labels[1]}</i></small>` : ""}`;
    const input = wrap.querySelector("input"), out = wrap.querySelector("em");
    const show = () => (out.textContent = s.labels ? (input.value > 50 ? s.labels[1] : s.labels[0]) : input.value + s.unit);
    input.addEventListener("input", () => { paramT = +input.value; show(); });
    show();
    ui.controls.appendChild(wrap);
  }
  applyParam();

  /* legenda + etiquetas */
  const tags = layers.map((ly, i) => {
    const b = document.createElement("button");
    b.className = "mtag";
    b.innerHTML = `<b>${i + 1}</b>${ly.L.name}`;
    b.addEventListener("click", () => select(sel === i ? null : i));
    tagLayer.appendChild(b);
    const li = document.createElement("li");
    li.innerHTML = `<button><i>${i + 1}</i><span><b>${ly.L.name}</b>${ly.L.desc}</span></button>`;
    li.querySelector("button").addEventListener("click", () => select(sel === i ? null : i));
    ui.legend.appendChild(li);
    ly.li = li;
    return b;
  });

  const infoB = info.querySelector("b"), infoS = info.querySelector("span");
  function select(i) {
    sel = i;
    layers.forEach((ly) => { ly.opT = sel === null || ly.i === sel ? 1 : 0.12; ly.liftT = sel === ly.i ? spec.gap * 0.6 : 0; ly.li.classList.toggle("is-on", sel === ly.i); });
    tags.forEach((t, k) => { t.classList.toggle("is-on", sel === k); t.classList.toggle("is-dim", sel !== null && sel !== k); });
    infoB.textContent = sel === null ? `${n} camadas` : spec.layers[sel].name;
    infoS.textContent = sel === null ? "Toque numa camada para destacá-la" : spec.layers[sel].desc;
    if (sel !== null) setExplode(true);
    if (sel !== null && ly(sel)) ly(sel).li.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  const ly = (i) => layers[i];
  const btnEx = bar.querySelector(".v3d__explode");
  function setExplode(on) { explodeT = on ? 1 : 0; btnEx.setAttribute("aria-pressed", String(on)); }
  btnEx.addEventListener("click", () => setExplode(explodeT < .5));
  bar.querySelector(".v3d__reset").addEventListener("click", () => select(null));
  select(null);

  /* câmera */
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = .07; controls.enablePan = false;
  controls.minPolarAngle = .15; controls.maxPolarAngle = 1.5;
  controls.autoRotate = !reduced; controls.autoRotateSpeed = .8;
  let idle;
  controls.addEventListener("start", () => { controls.autoRotate = false; clearTimeout(idle); });
  controls.addEventListener("end", () => { clearTimeout(idle); idle = setTimeout(() => (controls.autoRotate = !reduced), 7000); });

  const fitRadius = () => {
    const ext = total0 + spec.gap * (n - 1);
    const dims = spec.axis === "y" ? [W, ext, DD] : spec.axis === "x" ? [ext, H, DD] : [Math.max(W, 6.4), H, ext];
    return Math.hypot(...dims) / 2 + .4;
  };
  const resize = () => {
    const w = canvasWrap.clientWidth, h = canvasWrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    const r = fitRadius();
    const dist = r / (Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.min(1, camera.aspect));
    controls.minDistance = dist * .45; controls.maxDistance = dist * 2;
    if (!camera.userData.placed) {
      camera.userData.placed = true;
      const az = spec.axis === "x" ? .9 : .65, pol = spec.axis === "y" ? 1.0 : 1.18;
      camera.position.set(dist * 1.25 * Math.sin(pol) * Math.sin(az), dist * 1.25 * Math.cos(pol), dist * 1.25 * Math.sin(pol) * Math.cos(az));
      camera.userData.dist = dist;
    }
  };
  const ro = new ResizeObserver(resize); ro.observe(canvasWrap); resize();

  /* picking */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const pickables = [];
  layers.forEach((l) => l.outer.traverse((o) => (o.isMesh || o.isInstancedMesh) && pickables.push(o)));
  let down = null;
  renderer.domElement.addEventListener("pointerdown", (e) => (down = { x: e.clientX, y: e.clientY }));
  renderer.domElement.addEventListener("pointerup", (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); down = null;
    if (moved > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(pickables, false).find((h) => layers[h.object.userData.layer].op > .3);
    select(hit ? (sel === hit.object.userData.layer ? null : hit.object.userData.layer) : null);
  });

  /* entrada */
  setTimeout(() => setExplode(true), reduced ? 0 : 500);
  const v = new THREE.Vector3(), box = new THREE.Box3(), clock = new THREE.Clock();
  let introT = reduced ? 1 : 0;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), .05);
    const k = reduced ? 1 : 1 - Math.exp(-dt * 5);
    explode += (explodeT - explode) * k;
    param += (paramT - param) * (reduced ? 1 : 1 - Math.exp(-dt * 8));
    applyParam();
    layers.forEach((l) => {
      l.op += (l.opT - l.op) * k;
      l.lift += (l.liftT - l.lift) * k;
      l.mats.forEach((m) => { m.opacity = (m.userData.base ?? 1) * l.op; m.depthWrite = l.op > .5 && m.userData.base !== undefined && m.userData.base > .5; });
    });
    const total = place();
    const ty = spec.axis === "y" ? total / 2 : H / 2;
    controls.target.y += (ty - controls.target.y) * k;
    if (introT < 1) {
      introT = Math.min(1, introT + dt / 1.6);
      const d = camera.userData.dist * (1.25 - .25 * (1 - Math.pow(1 - introT, 3)));
      v.subVectors(camera.position, controls.target).setLength(d);
      camera.position.copy(controls.target).add(v);
    }
    controls.update();
    renderer.render(scene, camera);

    const w = canvasWrap.clientWidth, h = canvasWrap.clientHeight;
    layers.forEach((l, i) => {
      box.setFromObject(l.outer);
      v.set(box.max.x, (box.min.y + box.max.y) / 2, box.max.z).project(camera);
      const tw = tags[i].offsetWidth || 100;
      const x = Math.min(w - tw - 12, Math.max(12, (v.x * .5 + .5) * w + 14));
      const y = Math.min(h - 30, Math.max(20, (-v.y * .5 + .5) * h));
      tags[i]._x = x; tags[i]._y = y;
    });
    spreadTags(tags, h);
  });

  return {
    destroy() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        const m = o.material;
        (Array.isArray(m) ? m : m ? [m] : []).forEach((mm) => mm.dispose());
      });
      renderer.dispose();
    },
  };
}

/* empurra etiquetas que se sobrepõem na vertical */
export function spreadTags(tags, h, gap = 30) {
  const list = tags.filter((t) => t._y !== undefined).sort((a, b) => a._y - b._y);
  for (let i = 1; i < list.length; i++) {
    const prev = list[i - 1], cur = list[i];
    const overlapX = Math.abs(cur._x - prev._x) < Math.max(prev.offsetWidth, cur.offsetWidth);
    if (overlapX && cur._y - prev._y < gap) cur._y = prev._y + gap;
  }
  const over = list.length ? list[list.length - 1]._y - (h - 24) : 0;
  if (over > 0) list.forEach((t) => (t._y -= over));
  list.forEach((t) => (t.style.transform = `translate(${t._x.toFixed(1)}px, ${t._y.toFixed(1)}px) translateY(-50%)`));
}

window.GALHA3D = { open, close };
