/* =========================================================
   GALHA — um passeio com a Júlia
   Mundo aberto em Three.js com o modelo do Revit (FBX → GLB).
   Física em ./physics.js (testada por bot), pontos em ./points.js.
   ========================================================= */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Sky } from "three/addons/objects/Sky.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as PH from "./physics.js";
import { POINTS, SPAWN, LIFT_SPOTS } from "./points.js";

const { P, FLOOR_Y, FLOOR_NAMES, groundY, fbm, isWater, EDGE, FOOT, DROP } = PH;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const params = new URLSearchParams(location.search);
const coarse = matchMedia("(pointer: coarse)").matches;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const store = { get(k, d) { try { const v = localStorage.getItem("galha." + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem("galha." + k, JSON.stringify(v)); } catch {} } };
const rand = (a, b) => a + Math.random() * (b - a);
const U = { time: { value: 0 } };

/* ---------------- qualidade ---------------- */
const TIERS = ["auto", "leve", "media", "alta"];
const TIER_LABEL = { auto: "auto", leve: "leve", media: "média", alta: "alta" };
const autoTier = () => (coarse || Math.min(innerWidth, innerHeight) < 600) ? "leve" : ((navigator.hardwareConcurrency || 4) >= 8 ? "alta" : "media");
let qPref = params.get("q") || store.get("q", "auto");
let tier = qPref === "auto" ? autoTier() : qPref;

/* ---------------- renderer / cena ---------------- */
const canvas = $("#game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: tier === "leve", powerPreference: "high-performance", stencil: false });
const MAX_PR = () => Math.min(devicePixelRatio, tier === "leve" ? 1.25 : tier === "media" ? 1.5 : 2);
let pr = MAX_PR();
renderer.setPixelRatio(pr);
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.58;
if (params.has("debug") && params.get("exp")) renderer.toneMappingExposure = +params.get("exp");
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(innerWidth < innerHeight ? 70 : 55, innerWidth / innerHeight, 0.1, 6000);
const noAO = (o) => { o.traverse((c) => (c.userData.noAO = true)); return o; };

/* ---------------- céu de fim de tarde: sol baixo a oeste, sobre o Banhado ---------------- */
const sky = new Sky();
sky.scale.setScalar(5000);
const su = sky.material.uniforms;
su.turbidity.value = 6.5; su.rayleigh.value = 2.2; su.mieCoefficient.value = 0.0055; su.mieDirectionalG.value = 0.88;
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(82.5), THREE.MathUtils.degToRad(-100));
su.sunPosition.value.copy(sunDir);
scene.add(noAO(sky));
const pmrem = new THREE.PMREMGenerator(renderer);
{
  const envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(5000);
  Object.keys(su).forEach((k) => sky2.material.uniforms[k].value = su[k].value);
  envScene.add(sky2);
  scene.environment = pmrem.fromScene(envScene, 0.03).texture;
}
scene.fog = new THREE.Fog(0xd8b48f, 160, 1700);

const hemi = new THREE.HemisphereLight(0xdcd0c4, 0x5b4a3a, 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffc387, 3.4);
sun.castShadow = true;
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.065; // sol rasante: evita "acne" nas fachadas
Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 420 });
scene.add(sun, sun.target);

/* nuvens (domo procedural, acompanha a câmera) */
const clouds = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.BackSide, fog: false,
  uniforms: { uTime: U.time, uSun: { value: sunDir }, uSunCol: { value: new THREE.Color(1.0, 0.62, 0.32) } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform float uTime; uniform vec3 uSun; uniform vec3 uSunCol; varying vec3 vDir;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * n(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
    void main(){
      vec3 d = normalize(vDir); if (d.y < 0.005) discard;
      vec2 uv = d.xz / (d.y + .12) * .7 + vec2(uTime * .004, uTime * .0015);
      float c = fbm(uv * 1.5);
      float cov = smoothstep(.52, .8, c) * smoothstep(0.01, .2, d.y);
      float s = pow(max(dot(d, normalize(uSun)), 0.), 5.);
      vec3 base = mix(vec3(.55, .48, .55), vec3(1.05, .86, .74), smoothstep(.5, .85, c));
      vec3 col = base * 1.25 + uSunCol * s * 2.4;
      gl_FragColor = vec4(col, cov * .85);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
clouds.renderOrder = -1;
scene.add(noAO(clouds));

/* serra ao fundo (silhueta azulada no horizonte) */
{
  const seg = 320, R0 = 2300, g = new THREE.BufferGeometry(), pos = [], col = [], idx = [];
  const top = new THREE.Color(0x8c8098), bot = new THREE.Color(0xc9a58f);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
    const west = Math.max(0, -x); // a Mantiqueira aparece mais alta ao norte/oeste
    const hgt = 40 + fbm(a * 3, 1.3) * 160 + fbm(a * 9, 4.1) * 60 + west * 60;
    pos.push(x * R0, -20, z * R0, x * R0, hgt, z * R0);
    col.push(bot.r, bot.g, bot.b, top.r, top.g, top.b);
    if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  m.renderOrder = -1;
  scene.add(noAO(m));
}

/* ---------------- texturas procedurais ---------------- */
function canvasTex(w, h, draw, { repeat = [1, 1], srgb = true } = {}) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, w, h, base, amp, blur = 1) {
  const img = g.createImageData(w, h), a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = Math.random();
  for (let b = 0; b < blur; b++) { // box blur com repetição nas bordas (textura contínua)
    const o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += a[((y + dy + h) % h) * w + ((x + dx + w) % w)];
      o[y * w + x] = s / 9;
    }
    a.set(o);
  }
  for (let i = 0; i < a.length; i++) {
    const v = base + (a[i] - .5) * amp * (blur ? 3 : 1) + (Math.random() - .5) * amp * .35;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = Math.max(0, Math.min(255, v)); img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
const detailTex = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, 225, 70, 2), { repeat: [420, 420] });
const asphaltTex = canvasTex(256, 256, (g, w, h) => speckle(g, w, h, 92, 46, 1), { repeat: [2, 160] });
const pavingTex = canvasTex(256, 256, (g, w, h) => {
  speckle(g, w, h, 214, 26, 1);
  g.strokeStyle = "rgba(120,100,80,.28)"; g.lineWidth = 2;
  for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); }
}, { repeat: [40, 400] });
const glowTex = canvasTex(128, 128, (g) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(.35, "rgba(255,255,255,.45)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
}, { srgb: false });
const waterNormal = canvasTex(256, 256, (g, w, h) => {
  const img = g.createImageData(w, h), H = (x, y) => {
    let s = 0; const T = Math.PI * 2 / w;
    for (const [a, b, ph, amp] of [[1, 2, .3, 1], [3, -1, 1.1, .6], [-2, 5, 2.2, .35], [7, 3, .7, .2], [-9, -6, 1.9, .12], [13, 11, .4, .08]]) s += Math.sin((a * x + b * y) * T + ph) * amp;
    return s;
  };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = H(x + 1, y) - H(x - 1, y), dy = H(x, y + 1) - H(x, y - 1);
    const n = new THREE.Vector3(-dx * 2, -dy * 2, 1).normalize(), i = (y * w + x) * 4;
    img.data[i] = (n.x * .5 + .5) * 255; img.data[i + 1] = (n.y * .5 + .5) * 255; img.data[i + 2] = (n.z * .5 + .5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}, { repeat: [70, 70], srgb: false });

/* ---------------- terreno: praça, avenida, encosta e Banhado ---------------- */
{
  const size = 2600, seg = 260;
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(-size / 2 + 260, 0, 0);
  const pos = g.attributes.position, col = [];
  const c = new THREE.Color(), A = new THREE.Color(), B = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let y = groundY(x, z);
    if (isWater(x, z)) { y -= .6; c.set(0x55705f); }
    else if (x > EDGE) c.set(0xc9bd9d).lerp(B.set(0xa9ad80), fbm(x * .05, z * .05) * .6);
    else if (x > FOOT) c.set(0x6f8f45).lerp(B.set(0x4f6e35), fbm(x * .08, z * .08));
    else { // várzea: capim verde-oliva, manchas secas cor de palha e úmidas mais escuras perto das lagoas
      const wet = fbm(x * .008 + 40, z * .008 + 7);
      c.set(0x8d9a52).lerp(B.set(0x5f7a3c), fbm(x * .02, z * .02)).lerp(A.set(0xb9a868), Math.max(0, fbm(x * .006 + 3, z * .006) - .5) * 1.8);
      c.lerp(A.set(0x4c5f33), THREE.MathUtils.smoothstep(wet, .45, .6) * .75).multiplyScalar(.92 + fbm(x * .09, z * .09) * .16);
    }
    pos.setY(i, y);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const ground = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: detailTex }));
  ground.receiveShadow = true;
  scene.add(ground);

  // espelhos d'água do Banhado: refletem o céu do pôr do sol
  const water = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color: 0x2f5560, roughness: .07, metalness: .1, normalMap: waterNormal, normalScale: new THREE.Vector2(.35, .35), transparent: true, opacity: .9, envMapIntensity: 1.4 }));
  water.rotation.x = -Math.PI / 2; water.position.set(-size / 2 + 260 - 70, DROP - .45, 0);
  water.receiveShadow = true;
  scene.add(noAO(water));
  U.water = water;
}

/* ---------------- ruas, calçadas, faixas e postes ---------------- */
const ROADS_NS = [ // eixo x (vias norte-sul)
  { x0: -59, x1: -47, name: "Av. Madre Thereza" },
  { x0: 7.5, x1: 15, name: "Rua da praça" },
  { x0: 100, x1: 109 }, { x0: 168, x1: 177 },
];
const ROADS_EW = [-300, -225, -150, -75, 75, 150, 225, 300].map((z) => ({ z0: z - 4.5, z1: z + 4.5, x0: 15, x1: 240 }));
const PRACA = { x0: 15, x1: 100, z0: -70.5, z1: 70.5 }, PRACA_C = 57.5;
// caminhos da praça (árvores e capim ficam fora deles)
const pracaPath = (x, z) => { const dx = Math.abs(x - PRACA_C), k = (PRACA.z1 - PRACA.z0) / (PRACA.x1 - PRACA.x0); return Math.abs(z) < 4.2 || dx < 4.2 || Math.hypot(dx, z) < 21.5 || Math.abs(Math.abs(z) - dx * k) / Math.hypot(1, k) < 3 || x < PRACA.x0 + 6 || x > PRACA.x1 - 6 || Math.abs(z) > PRACA.z1 - 6; };
const LOT = { x0: -47, x1: 7.5, z0: -48, z1: 24 };
{
  const roadMat = new THREE.MeshStandardMaterial({ map: asphaltTex, color: 0xffffff, roughness: .92 });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xece2cc });
  const sideMat = new THREE.MeshStandardMaterial({ map: pavingTex, roughness: .95 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xbdb3a3, roughness: .9 });
  const L = 1600;
  for (const r of ROADS_NS) {
    const w = r.x1 - r.x0, cx = (r.x0 + r.x1) / 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, L), roadMat); m.rotation.x = -Math.PI / 2; m.position.set(cx, .012, 0); m.receiveShadow = true; scene.add(m);
    const dash = new THREE.InstancedMesh(new THREE.PlaneGeometry(.16, 3), lineMat, 266);
    const o = new THREE.Object3D();
    for (let i = 0; i < 266; i++) { o.position.set(cx, .02, -798 + i * 6); o.rotation.set(-Math.PI / 2, 0, 0); o.updateMatrix(); dash.setMatrixAt(i, o.matrix); }
    scene.add(dash);
    for (const ex of [r.x0 + .35, r.x1 - .35]) { const e = new THREE.Mesh(new THREE.PlaneGeometry(.12, L), lineMat); e.rotation.x = -Math.PI / 2; e.position.set(ex, .02, 0); scene.add(e); }
    for (const [sx, sw] of [[r.x0 - 1.6, 3.2], [r.x1 + 1.6, 3.2]]) { // calçadas
      if (r.name === "Av. Madre Thereza" && sx > r.x1) continue; // lado do lote: o próprio modelo
      const s = new THREE.Mesh(new THREE.PlaneGeometry(sw, L), sideMat); s.rotation.x = -Math.PI / 2; s.position.set(sx, .015, 0); s.receiveShadow = true; scene.add(s);
      const cb = new THREE.Mesh(new THREE.BoxGeometry(.18, .14, L), curbMat); cb.position.set(sx < cx ? r.x0 - .09 : r.x1 + .09, .07, 0); cb.receiveShadow = true; scene.add(cb);
    }
  }
  for (const r of ROADS_EW) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0), roadMat); m.rotation.x = -Math.PI / 2; m.position.set((r.x0 + r.x1) / 2, .011, (r.z0 + r.z1) / 2); m.receiveShadow = true; scene.add(m);
  }
  // faixa de pedestres na frente do lote (rua da praça)
  const zebra = new THREE.InstancedMesh(new THREE.PlaneGeometry(.55, 3.6), lineMat, 6), o = new THREE.Object3D();
  for (let i = 0; i < 6; i++) { o.position.set(8.4 + i * 1.25, .022, -9.1); o.rotation.set(-Math.PI / 2, 0, 0); o.updateMatrix(); zebra.setMatrixAt(i, o.matrix); }
  scene.add(zebra);
  // Praça Afonso Pena: gramados, caminhos em pedra portuguesa, fonte central, bancos e canteiros
  const lawnMat = new THREE.MeshStandardMaterial({ color: 0x6a8a42, roughness: 1, map: detailTex });
  const praca = new THREE.Mesh(new THREE.PlaneGeometry(PRACA.x1 - PRACA.x0, PRACA.z1 - PRACA.z0), lawnMat);
  praca.rotation.x = -Math.PI / 2; praca.position.set((PRACA.x0 + PRACA.x1) / 2, .013, 0); praca.receiveShadow = true; scene.add(praca);
  const stoneTex = canvasTex(256, 256, (g) => { // ondas pretas e brancas (calçadão)
    speckle(g, 256, 256, 228, 30, 1);
    g.fillStyle = "rgba(70,66,60,.78)";
    for (let y = -64; y < 320; y += 64) { g.beginPath(); for (let x = 0; x <= 256; x += 4) g.lineTo(x, y + Math.sin(x / 256 * Math.PI * 2) * 18); for (let x = 256; x >= 0; x -= 4) g.lineTo(x, y + 14 + Math.sin(x / 256 * Math.PI * 2) * 18); g.fill(); }
    g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1; for (let i = 0; i < 900; i++) { const x = Math.random() * 256, y = Math.random() * 256; g.strokeRect(x, y, 6 + Math.random() * 4, 6 + Math.random() * 4); }
  });
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: .88 });
  const pave = (geo, x, z, ry = 0, uvs = 6) => { const uv = geo.attributes.uv, p = geo.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / uvs, p.getY(i) / uvs); const m = new THREE.Mesh(geo, stoneMat); m.rotation.set(-Math.PI / 2, 0, ry); m.position.set(x, .02, z); m.receiveShadow = true; scene.add(m); };
  const PW = PRACA.x1 - PRACA.x0, PL = PRACA.z1 - PRACA.z0, PC = PRACA_C;
  pave(new THREE.PlaneGeometry(PW, 5), PC, PRACA.z0 + 2.5); pave(new THREE.PlaneGeometry(PW, 5), PC, PRACA.z1 - 2.5);
  pave(new THREE.PlaneGeometry(5, PL), PRACA.x0 + 2.5, 0); pave(new THREE.PlaneGeometry(5, PL), PRACA.x1 - 2.5, 0);
  pave(new THREE.PlaneGeometry(6, PL), PC, 0); pave(new THREE.PlaneGeometry(PW, 6), PC, 0);
  const diag = Math.hypot(PW / 2, PL / 2);
  for (const s of [1, -1]) pave(new THREE.PlaneGeometry(4, diag * 2), PC, 0, s * Math.atan2(PW / 2, PL / 2));
  pave(new THREE.CircleGeometry(19, 64), PC, 0);
  // fonte
  const stone = new THREE.MeshStandardMaterial({ color: 0xd8cfc0, roughness: .7 });
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(7.6, 7.8, .65, 64, 1, true), stone); rim.position.set(PC, .32, 0);
  const rimTop = new THREE.Mesh(new THREE.RingGeometry(7.1, 7.7, 64), stone); rimTop.rotation.x = -Math.PI / 2; rimTop.position.set(PC, .65, 0);
  const rimIn = new THREE.Mesh(new THREE.CylinderGeometry(7.1, 7.1, .65, 64, 1, true), stone); rimIn.material = stone.clone(); rimIn.material.side = THREE.BackSide; rimIn.position.set(PC, .32, 0);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(7.1, 64), new THREE.MeshStandardMaterial({ color: 0x3d6a74, roughness: .05, metalness: .1, normalMap: waterNormal, normalScale: new THREE.Vector2(.25, .25), envMapIntensity: 1.6 }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(PC, .45, 0);
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(.55, .8, 2.2, 24), stone); ped.position.set(PC, 1.1, 0);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 1.1, .45, 40), stone); bowl.position.set(PC, 2.3, 0);
  const bowlW = new THREE.Mesh(new THREE.CircleGeometry(2.1, 40), pool.material); bowlW.rotation.x = -Math.PI / 2; bowlW.position.set(PC, 2.5, 0);
  const sprayMat = new THREE.MeshBasicMaterial({ color: 0xe9f3f5, transparent: true, opacity: .35, depthWrite: false, side: THREE.DoubleSide });
  const jet = new THREE.Mesh(new THREE.CylinderGeometry(.05, .18, 2.2, 12, 1, true), sprayMat); jet.position.set(PC, 3.6, 0);
  const fall = new THREE.Mesh(new THREE.CylinderGeometry(2.25, 2.6, 2.05, 40, 1, true), sprayMat.clone()); fall.material.opacity = .16; fall.position.set(PC, 1.45, 0);
  for (const m of [rim, rimTop, rimIn, ped, bowl]) { m.castShadow = m.receiveShadow = true; }
  scene.add(rim, rimTop, rimIn, pool, ped, bowl, bowlW, noAO(jet), noAO(fall));
  U.fountain = { jet, fall };
  // bancos de madeira
  const benchGeo = mergeGeometries([new THREE.BoxGeometry(1.9, .07, .46).translate(0, .45, 0), new THREE.BoxGeometry(1.9, .4, .06).translate(0, .72, -.22), new THREE.BoxGeometry(.08, .45, .42).translate(-.8, .225, 0), new THREE.BoxGeometry(.08, .45, .42).translate(.8, .225, 0)]);
  const benchSpots = [];
  for (let z = -60; z <= 60; z += 9) if (Math.abs(z) > 22) { benchSpots.push([PC - 4, z, Math.PI / 2], [PC + 4, z, -Math.PI / 2]); }
  for (let x = PRACA.x0 + 9; x <= PRACA.x1 - 9; x += 9) if (Math.abs(x - PC) > 22) { benchSpots.push([x, -4, 0], [x, 4, Math.PI]); }
  for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * Math.PI * 2; benchSpots.push([PC + Math.cos(a) * 17.6, Math.sin(a) * 17.6, -a - Math.PI / 2]); }
  const benches = new THREE.InstancedMesh(benchGeo, new THREE.MeshStandardMaterial({ color: 0x7a5236, roughness: .8 }), benchSpots.length);
  const bo = new THREE.Object3D();
  benchSpots.forEach(([x, z, r], i) => { bo.position.set(x, 0, z); bo.rotation.set(0, r, 0); bo.updateMatrix(); benches.setMatrixAt(i, bo.matrix); });
  benches.castShadow = benches.receiveShadow = true; scene.add(benches);
  // canteiros floridos em volta da fonte
  const soil = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 });
  const flowerGeo = new THREE.IcosahedronGeometry(.13, 0), fl = [];
  const beds = [[PC + 13, 13], [PC - 13, 13], [PC + 13, -13], [PC - 13, -13]];
  for (const [x, z] of beds) {
    const b = new THREE.Mesh(new THREE.CircleGeometry(3, 32), soil); b.rotation.x = -Math.PI / 2; b.position.set(x, .03, z); b.receiveShadow = true; scene.add(b);
    for (let i = 0; i < 260; i++) { const a = rand(0, 6.283), r = Math.sqrt(Math.random()) * 2.8; fl.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
  }
  const flowers = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ roughness: .7 }), fl.length), fc = new THREE.Color();
  const pal = [0xd8344a, 0xf2c14e, 0xf7f1e6, 0xe46aa0, 0x7d4fb0, 0x6f9a3f, 0x6f9a3f];
  fl.forEach(([x, z], i) => { bo.position.set(x, rand(.12, .32), z); bo.rotation.set(0, 0, 0); bo.scale.setScalar(rand(.7, 1.3)); bo.updateMatrix(); flowers.setMatrixAt(i, bo.matrix); flowers.setColorAt(i, fc.set(pal[i % pal.length])); });
  scene.add(flowers);
  // postes de luz (acesos no entardecer)
  const lamps = [];
  for (let z = -380; z <= 380; z += 24) { lamps.push([-46.2, z, -1], [-59.8, z + 12, 1], [16.2, z + 6, -1], [6.3, z + 18, 1]); }
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; lamps.push([57 + Math.cos(a) * 30, Math.sin(a) * 50, 0]); }
  const n = lamps.length, ob = new THREE.Object3D();
  const pole = new THREE.CylinderGeometry(.07, .1, 6.2, 8); pole.translate(0, 3.1, 0);
  const arm = new THREE.BoxGeometry(1.4, .08, .08); arm.translate(.7, 6.1, 0);
  const poleGeo = mergeGeometries([pole, arm]);
  const head = new THREE.BoxGeometry(.55, .12, .26); head.translate(1.25, 6.0, 0);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x2b2f31, roughness: .5, metalness: .6 }), n);
  const heads = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc98a, emissiveIntensity: 9 }), n);
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffb46a, transparent: true, opacity: .2, blending: THREE.AdditiveBlending, depthWrite: false }), n);
  lamps.forEach(([x, z, side], i) => {
    const rot = side === 0 ? Math.atan2(-(z), -(x - 57)) : side < 0 ? Math.PI : 0;
    ob.position.set(x, groundY(x, z) < -1 ? groundY(x, z) : 0, z); ob.rotation.set(0, rot, 0); ob.scale.set(1, 1, 1); ob.updateMatrix();
    poles.setMatrixAt(i, ob.matrix); heads.setMatrixAt(i, ob.matrix);
    const hx = x + Math.cos(rot) * 1.25, hz = z - Math.sin(rot) * 1.25;
    ob.position.set(hx, .03, hz); ob.rotation.set(-Math.PI / 2, 0, 0); ob.updateMatrix(); pools.setMatrixAt(i, ob.matrix);
  });
  poles.castShadow = true;
  scene.add(poles, heads, noAO(pools));
}

/* ---------------- obstáculos (prédios, troncos, guarda-corpos da escada) ---------------- */
const obstacles = new PH.Obstacles(8);
obstacles.add({ type: "circle", x: PRACA_C, z: 0, r: 7.9 }); // fonte da praça
PH.STAIR_RAILS.forEach((o) => obstacles.add(o));

/* ---------------- texturas procedurais em espaço de mundo (sem UV: o modelo do Revit não tem) ---------------- */
// kind: 1 madeira · 2 tecido · 3 reboco · 4 piso polido com juntas · 5 metal escovado · 6 tapete · 7 laminado · 8 concreto
const SURF_GLSL = `
  varying vec3 vWP;
  float sh(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float sn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(sh(i), sh(i + vec3(1,0,0)), f.x), mix(sh(i + vec3(0,1,0)), sh(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(sh(i + vec3(0,0,1)), sh(i + vec3(1,0,1)), f.x), mix(sh(i + vec3(0,1,1)), sh(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float sfbm(vec3 p){ return sn(p) * .5 + sn(p * 2.03) * .25 + sn(p * 4.1) * .125 + sn(p * 8.3) * .0625; }
  vec3 surfN(){ return normalize(cross(dFdx(vWP), dFdy(vWP))); }
`;
function surface(mat, kind, amt = 1) {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = "varying vec3 vWP;\n" + s.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
      vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    s.fragmentShader = SURF_GLSL + s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
      {
        vec3 p = vWP, n = abs(surfN());
        float k = ${amt.toFixed(2)}, v = 0., rough = 0.;
        // eixo de projeção dominante
        vec2 q = n.y > .6 ? p.xz : (n.x > n.z ? p.zy : p.xy);
        ${{
          1: `float along = n.y > .6 ? p.x : (n.x > n.z ? p.z : p.x);
              float across = n.y > .6 ? p.z : p.y;
              float g = sfbm(vec3(along * .7, across * 9., p.y * 2.)) ;
              float rings = sin((across * 22. + g * 7.) ) * .5 + .5;
              v = (rings * .55 + g * .7 - .62) * .34;
              float plank = step(.985, fract(across * 5.6)) * .18;
              v -= plank; rough = (g - .5) * .2;`,
          2: `float w = sin(q.x * 620.) * sin(q.y * 620.);
              v = w * .05 + (sfbm(p * 9.) - .5) * .12; rough = .08;`,
          3: `v = (sfbm(p * 1.3) - .5) * .07 + (sn(p * 38.) - .5) * .025; rough = .05;`,
          4: `vec2 tq = p.xz / .9; vec2 j = abs(fract(tq) - .5);
              float joint = 1. - smoothstep(.475, .492, max(j.x, j.y));
              float cloud = sfbm(vec3(p.xz * .35, 0.));
              v = (cloud - .5) * .16 - (1. - joint) * .12 + (sn(p * 55.) - .5) * .03;
              rough = (cloud - .5) * .3 - (n.y > .6 ? .18 : 0.);`,
          5: `v = (sn(vec3(q.x * 2., q.y * 300., 0.)) - .5) * .1; rough = (sn(p * 6.) - .5) * .15;`,
          6: `float b = step(.5, fract(q.x * 1.6 + sfbm(p * .9) * .3));
              v = (b - .5) * .12 + (sn(p * 140.) - .5) * .16; rough = .1;`,
          7: `v = (sfbm(p * 2.2) - .5) * .06; rough = (sn(p * 3.) - .5) * .12;`,
          8: `v = (sfbm(p * .9) - .5) * .16 + (sn(p * 26.) - .5) * .05; rough = .05;`,
        }[kind]}
        diffuseColor.rgb *= 1. + v * k;
        diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.));
        surfRough = rough * k;
      }`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + surfRough, .04, 1.);`)
      .replace("void main() {", "void main() {\n  float surfRough = 0.;");
  };
  mat.customProgramCacheKey = () => "surf" + kind + "_" + amt;
  return mat;
}

/* ---------------- vegetação com vento ---------------- */
function windify(mat, amp = .06, hRef = 1) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.time;
    s.vertexShader = "uniform float uTime;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vec4 ip = instanceMatrix * vec4(0., 0., 0., 1.);
      float wk = max(0., position.y + ${hRef.toFixed(2)});
      float sw = sin(uTime * 1.6 + ip.x * .21 + ip.z * .17) + .4 * sin(uTime * 3.7 + ip.z * .5);
      transformed.x += sw * ${amp.toFixed(3)} * wk; transformed.z += sw * ${(amp * .6).toFixed(3)} * wk;`);
  };
  return mat;
}
// folhagem em "cartões" com transparência recortada e normais esféricas (copa volumosa, não facetada)
const leafTex = canvasTex(256, 256, (g) => {
  g.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const x = 12 + Math.random() * 202, y = 30 + Math.random() * 202;
    if (Math.hypot(x - 113, y - 143) > 100) continue;
    const l = 150 + Math.random() * 105 | 0, w = 3 + Math.random() * 3.5, h = 7 + Math.random() * 7;
    g.save(); g.translate(x, y); g.rotate(Math.random() * Math.PI * 2);
    g.fillStyle = `rgb(${l * .9 | 0},${l},${l * .82 | 0})`;
    g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = `rgba(60,70,40,.35)`; g.lineWidth = .8; g.beginPath(); g.moveTo(0, -h); g.lineTo(0, h); g.stroke();
    g.restore();
  }
  g.fillStyle = "rgb(150,160,128)"; g.fillRect(236, 236, 20, 20); // canto opaco: miolo da copa
}, { srgb: true });
leafTex.wrapS = leafTex.wrapT = THREE.ClampToEdgeWrapping;
const frondTex = canvasTex(64, 256, (g) => {
  g.clearRect(0, 0, 64, 256);
  g.strokeStyle = "rgb(120,110,70)"; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, 256); g.stroke();
  for (let y = 6; y < 250; y += 5) {
    const len = 28 * Math.sin(Math.PI * (y / 256) ** .7) + 2, l = 170 + Math.random() * 70 | 0;
    g.strokeStyle = `rgb(${l * .88 | 0},${l},${l * .78 | 0})`; g.lineWidth = 2.2;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(32, y); g.quadraticCurveTo(32 + s * len * .5, y + 3, 32 + s * len, y + 12); g.stroke(); }
  }
}, { srgb: true });
frondTex.wrapS = frondTex.wrapT = THREE.ClampToEdgeWrapping;
function foliageMat(map, amp, hRef) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: .45, side: THREE.DoubleSide, roughness: .85, vertexColors: true });
  windify(m, amp, hRef);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s) => { // folhas iluminadas pela normal da copa (não inverte nas costas do cartão) + translucidez ao sol
    prev(s);
    s.fragmentShader = s.fragmentShader
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n normal *= faceDirection;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * vec3(.10, .12, .04);");
  };
  m.customProgramCacheKey = () => "foliage" + amp;
  return m;
}
function crownGeo(cards, shape = "round") {
  const geos = [], up = new THREE.Vector3(0, 1, 0);
  const lobes = shape === "tall" ? [[0, 0, 0, .55, 1, .55]] : [[0, .15, 0, 1, .8, 1], [.45, -.1, .2, .7, .6, .7], [-.4, -.05, -.3, .7, .65, .7], [.1, .05, -.5, .6, .55, .6], [-.2, .2, .45, .65, .55, .65]];
  for (let i = 0; i < cards; i++) {
    const L = lobes[i % lobes.length];
    const d = new THREE.Vector3().randomDirection(), r = Math.pow(Math.random(), .35);
    const c = new THREE.Vector3(L[0] + d.x * r * L[3], L[1] + d.y * r * L[4], L[2] + d.z * r * L[5]);
    const s = rand(.5, .8) * (shape === "tall" ? .7 : 1);
    const q = new THREE.PlaneGeometry(s, s);
    q.lookAt(new THREE.Vector3().randomDirection()); q.translate(c.x, c.y, c.z);
    const nrm = c.clone().setY(c.y * 1.4 + .25).normalize(), pa = q.attributes.position, na = q.attributes.normal, col = [], qu = q.attributes.uv;
    for (let k = 0; k < qu.count; k++) qu.setXY(k, qu.getX(k) * .88, qu.getY(k) * .88); // o canto opaco (miolo) fica fora dos cartões
    const shade = THREE.MathUtils.clamp(.5 + r * .3 + (c.y + .6) * .22, .35, 1.08);
    for (let k = 0; k < pa.count; k++) { na.setXYZ(k, nrm.x, nrm.y, nrm.z); col.push(shade, shade, shade); }
    q.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geos.push(q);
  }
  const core = new THREE.IcosahedronGeometry(1, 1); // miolo escuro: sem "buracos" na copa
  if (shape === "tall") core.scale(.32, .7, .32); else core.scale(.6, .42, .6);
  core.translate(0, shape === "tall" ? 0 : .12, 0);
  const cu = [], cc = [];
  for (let k = 0; k < core.attributes.position.count; k++) { cu.push(.975, .025); cc.push(.42, .42, .42); }
  core.setAttribute("uv", new THREE.Float32BufferAttribute(cu, 2)); core.setAttribute("color", new THREE.Float32BufferAttribute(cc, 3));
  return mergeGeometries([core.toNonIndexed(), ...geos.map((g) => g.toNonIndexed())]);
}
function palmGeo() { // jerivá: estipe fino + leque de folhas arqueadas
  const fr = [];
  for (let i = 0; i < 13; i++) {
    const a = i / 13 * Math.PI * 2 + rand(-.15, .15), seg = 6, len = rand(3.2, 4.2), droop = rand(.9, 1.5), up0 = rand(.35, .9);
    const pos = [], uv = [], nrm = [], col = [], idx = [];
    for (let k = 0; k <= seg; k++) {
      const t = k / seg, along = t * len, y = Math.sin(up0) * along - droop * t * t * len * .45;
      const cx = Math.cos(a) * Math.cos(up0) * along, cz = Math.sin(a) * Math.cos(up0) * along, w = .55 * Math.sin(Math.PI * Math.min(1, t * 1.15 + .05));
      const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      pos.push(cx - px, y, cz - pz, cx + px, y, cz + pz); uv.push(0, t, 1, t); nrm.push(0, 1, 0, 0, 1, 0);
      const sh = .7 + t * .3; col.push(sh, sh, sh, sh, sh, sh);
      if (k < seg) { const b = k * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    fr.push(g.toNonIndexed());
  }
  return mergeGeometries(fr);
}
function forest() {
  const lite = tier === "leve";
  const trunk = new THREE.CylinderGeometry(.11, .26, 1, 7); trunk.translate(0, .5, 0);
  const round = crownGeo(lite ? 38 : 72, "round"), tall = crownGeo(lite ? 26 : 46, "tall");
  const spots = [], euca = [], palms = [];
  const inLot = (x, z) => x > LOT.x0 - 1 && x < LOT.x1 && z > LOT.z0 && z < LOT.z1;
  // Banhado: capões de mata (manchas densas) + árvores isoladas; mata ciliar perto das lagoas
  for (let k = 0; k < 70; k++) {
    const cx = rand(-880, FOOT - 15), cz = rand(-680, 680), R = rand(10, 38), n = Math.round(R * rand(.5, .9));
    for (let i = 0; i < n; i++) { const a = rand(0, 6.283), r = Math.sqrt(Math.random()) * R, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r * rand(.6, 1); if (!isWater(x, z) && x < FOOT - 4) spots.push([x, z, rand(5, 9.5), 0, 0]); }
  }
  for (let i = 0; i < 160; i++) { const x = rand(-900, FOOT - 10), z = rand(-700, 700); if (!isWater(x, z)) spots.push([x, z, rand(4, 8), 0, 0]); }
  for (let i = 0; i < 520; i++) { // encosta: vegetação fechada
    const x = rand(FOOT - 6, EDGE - 4), z = rand(-650, 650); spots.push([x, z, rand(6, 11), 0, 0]);
  }
  for (const [x0, z0, dx, dz, n] of [[-300, -420, 0, 9, 46], [-520, 120, 7, 6, 40], [-190, 260, -8, 5, 34], [-640, -260, 3, 9, 38]]) // renques de eucalipto
    for (let i = 0; i < n; i++) { const x = x0 + dx * i + rand(-1.5, 1.5), z = z0 + dz * i + rand(-1.5, 1.5); if (!isWater(x, z)) euca.push([x, z, rand(16, 24)]); }
  for (let i = 0; i < 70; i++) { const x = rand(-700, FOOT - 8), z = rand(-500, 500); if (!isWater(x, z)) palms.push([x, z, rand(7, 11)]); }
  // Praça Afonso Pena: árvores grandes nos gramados (fora dos caminhos e da fonte)
  for (let i = 0, t = 0; i < 70 && t < 2000; t++) { const x = rand(PRACA.x0 + 5, PRACA.x1 - 5), z = rand(PRACA.z0 + 5, PRACA.z1 - 5); if (pracaPath(x, z)) continue; spots.push([x, z, rand(8, 13), 1, Math.random() < .14 ? (Math.random() < .5 ? 1 : 2) : 0]); i++; }
  for (const [x, z] of [[28, -62], [86, -62], [28, 62], [86, 62], [44, 20], [70, -20], [44, -24], [70, 24]]) palms.push([x, z, rand(9, 12), 1]);
  for (let z = -320; z < 320; z += 14) { if (Math.abs(z) > 72) spots.push([rand(22, 95), z, rand(6, 9), 1, 0]); spots.push([-45.6, z, rand(5, 8), 1, 0]); spots.push([17.6, z + 7, rand(5, 8), 1, Math.random() < .15 ? 1 : 0]); } // arborização viária
  const kept = spots.filter(([x, z]) => !inLot(x, z));
  const n = kept.length;
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x6a5d50, roughness: 1 });
  const tI = new THREE.InstancedMesh(trunk, barkMat, n + euca.length);
  const cI = new THREE.InstancedMesh(round, foliageMat(leafTex, .03, .9), n);
  const o = new THREE.Object3D(), c = new THREE.Color();
  kept.forEach(([x, z, h, near, bloom], i) => {
    const y = groundY(x, z), wide = near ? 1.25 : 1;
    o.position.set(x, y, z); o.rotation.set(0, Math.random() * 6, 0); o.scale.set(near ? 1.15 : 1, h * .5, near ? 1.15 : 1); o.updateMatrix(); tI.setMatrixAt(i, o.matrix);
    o.position.set(x, y + h * .62, z); o.rotation.set(rand(-.06, .06), Math.random() * 6.28, rand(-.06, .06)); o.scale.set(h * .34 * wide, h * .3, h * .34 * wide); o.updateMatrix(); cI.setMatrixAt(i, o.matrix);
    if (bloom === 1) c.setHSL(rand(.9, .96), .55, .55);          // ipê-rosa
    else if (bloom === 2) c.setHSL(rand(.12, .14), .8, .52);     // ipê-amarelo
    else c.setHSL(rand(.19, .27), rand(.3, .48), near ? rand(.3, .4) : rand(.24, .36));
    cI.setColorAt(i, c);
    if (near) obstacles.add({ type: "circle", x, z, r: .4 });
  });
  // eucaliptos (copa alta e estreita, tronco claro)
  const eI = new THREE.InstancedMesh(tall, foliageMat(leafTex, .025, 1), euca.length);
  euca.forEach(([x, z, h], i) => {
    const y = groundY(x, z);
    o.position.set(x, y, z); o.rotation.set(0, 0, 0); o.scale.set(.75, h * .72, .75); o.updateMatrix(); tI.setMatrixAt(n + i, o.matrix);
    o.position.set(x, y + h * .72, z); o.rotation.set(0, Math.random() * 6.28, 0); o.scale.set(h * .17, h * .3, h * .17); o.updateMatrix(); eI.setMatrixAt(i, o.matrix);
    eI.setColorAt(i, c.setHSL(rand(.22, .3), rand(.18, .3), rand(.3, .4)));
  });
  // palmeiras
  const pTrunk = new THREE.CylinderGeometry(.13, .17, 1, 8); pTrunk.translate(0, .5, 0);
  const ptI = new THREE.InstancedMesh(pTrunk, new THREE.MeshStandardMaterial({ color: 0x7a6e60, roughness: .95 }), palms.length);
  const pfI = new THREE.InstancedMesh(palmGeo(), foliageMat(frondTex, .05, .2), palms.length);
  palms.forEach(([x, z, h, near], i) => {
    const y = groundY(x, z);
    o.position.set(x, y, z); o.rotation.set(rand(-.04, .04), 0, rand(-.04, .04)); o.scale.set(1, h, 1); o.updateMatrix(); ptI.setMatrixAt(i, o.matrix);
    o.updateMatrixWorld(); const tip = new THREE.Vector3(0, h, 0).applyEuler(o.rotation); o.position.set(x + tip.x, y + tip.y, z + tip.z); o.rotation.set(0, Math.random() * 6.28, 0); o.scale.setScalar(rand(.85, 1.1)); o.updateMatrix(); pfI.setMatrixAt(i, o.matrix);
    pfI.setColorAt(i, c.setHSL(rand(.2, .26), rand(.35, .5), rand(.32, .42)));
    if (near) obstacles.add({ type: "circle", x, z, r: .3 });
  });
  for (const m of [tI, cI, eI, ptI, pfI]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
}
forest();

/* ---------------- Banhado: taboais e capim alto nas áreas úmidas ---------------- */
function reeds() {
  const blades = [];
  for (let i = 0; i < 9; i++) {
    const a = rand(0, Math.PI), w = .035, h = rand(1.2, 2.3), ox = rand(-.35, .35), oz = rand(-.35, .35), lean = rand(-.25, .25);
    const b = new THREE.BufferGeometry();
    b.setAttribute("position", new THREE.Float32BufferAttribute([ox - Math.cos(a) * w, 0, oz - Math.sin(a) * w, ox + Math.cos(a) * w, 0, oz + Math.sin(a) * w, ox + lean, h, oz + lean * .4], 3));
    b.setAttribute("color", new THREE.Float32BufferAttribute([.35, .4, .2, .35, .4, .2, .95, .95, .7], 3));
    b.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    blades.push(b);
  }
  const head = new THREE.CylinderGeometry(.035, .035, .28, 5); head.translate(.05, 1.75, .02); // espiga da taboa
  const hc = []; for (let k = 0; k < head.attributes.position.count; k++) hc.push(.32, .2, .12);
  head.setAttribute("color", new THREE.Float32BufferAttribute(hc, 3));
  const hg = head.toNonIndexed(); hg.deleteAttribute("uv");
  const geo = mergeGeometries([...blades, hg]);
  const MAX = tier === "leve" ? 5000 : 14000;
  const mesh = new THREE.InstancedMesh(geo, windify(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), .12, 0), MAX);
  const o = new THREE.Object3D(), c = new THREE.Color();
  let k = 0, tries = 0;
  while (k < MAX && tries++ < MAX * 30) {
    const x = rand(-900, FOOT - 6), z = rand(-700, 700);
    const wet = fbm(x * .008 + 40, z * .008 + 7); // mesma função das lagoas: taboa na borda da água
    if (isWater(x, z) || (wet < .5 && Math.random() > .08)) continue;
    // distribuição em touceiras
    for (let j = 0; j < 6 && k < MAX; j++) {
      const px = x + rand(-3, 3), pz = z + rand(-3, 3);
      if (isWater(px, pz)) continue;
      o.position.set(px, groundY(px, pz) - .05, pz); o.rotation.set(0, rand(0, 6.28), 0); const s = rand(.8, 1.4); o.scale.set(s, s * rand(.8, 1.2), s); o.updateMatrix();
      mesh.setMatrixAt(k, o.matrix); mesh.setColorAt(k, c.setHSL(rand(.14, .24), rand(.35, .55), rand(.36, .52))); k++;
    }
  }
  mesh.count = k; mesh.receiveShadow = true; mesh.frustumCulled = false;
  scene.add(noAO(mesh));
}
reeds();

let grass = null;
function makeGrass() {
  const blades = [];
  for (let i = 0; i < 6; i++) {
    const b = new THREE.BufferGeometry(), a = Math.random() * Math.PI, w = .05, hgt = rand(.35, .65), lean = rand(-.15, .15);
    const cx = Math.cos(a) * w, cz = Math.sin(a) * w, ox = rand(-.15, .15), oz = rand(-.15, .15);
    b.setAttribute("position", new THREE.Float32BufferAttribute([ox - cx, 0, oz - cz, ox + cx, 0, oz + cz, ox + lean, hgt, oz + lean * .5], 3));
    b.setAttribute("color", new THREE.Float32BufferAttribute([.22, .3, .12, .22, .3, .12, .72, .8, .42], 3));
    b.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    blades.push(b);
  }
  const geo = mergeGeometries(blades);
  const MAX = 42000;
  const mesh = new THREE.InstancedMesh(geo, windify(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 }), .22, 0), MAX);
  const o = new THREE.Object3D(), c = new THREE.Color();
  let k = 0;
  while (k < MAX) {
    // mais densa perto do lote; encosta e planície do Banhado + gramados da praça
    let x, z;
    if (Math.random() < .18) { const l = [[38, -40, 16, 18], [38, 38, 16, 20], [76, -38, 14, 20], [76, 40, 14, 18]][k % 4]; const a = Math.random() * 6.283, r = Math.sqrt(Math.random()); x = l[0] + Math.cos(a) * r * l[2]; z = l[1] + Math.sin(a) * r * l[3]; }
    else { x = EDGE - 1 - Math.pow(Math.random(), 1.6) * 220; z = -19 + (Math.random() - .5) * 2 * (80 + (EDGE - x) * 1.2); }
    if (isWater(x, z) || (x > PRACA.x0 && x < PRACA.x1 && Math.abs(z) < PRACA.z1 && pracaPath(x, z))) continue;
    const y = Math.abs(x - 57) < 50 && Math.abs(z) < 70 ? .02 : groundY(x, z);
    o.position.set(x, y, z); o.rotation.set(0, Math.random() * 6.28, 0); const s = rand(.7, 1.5); o.scale.set(s, s * rand(.8, 1.3), s); o.updateMatrix();
    mesh.setMatrixAt(k, o.matrix);
    mesh.setColorAt(k, c.setHSL(rand(.17, .26), rand(.35, .55), rand(.42, .62)));
    k++;
  }
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(noAO(mesh));
  return mesh;
}
grass = makeGrass();

/* ---------------- cidade ao redor (janelas acendendo no entardecer) ---------------- */
const CITY = [];
{
  const blocksX = [[17.5, 97.5], [111.5, 165.5], [179.5, 236]];
  const zs = [-330, -300, -225, -150, -75, 75, 150, 225, 300, 330];
  const freeOf = (x0, x1, z0, z1) => !(x1 > PRACA.x0 - 1 && x0 < PRACA.x1 + 1 && z1 > PRACA.z0 - 1 && z0 < PRACA.z1 + 1);
  for (const [bx0, bx1] of blocksX) {
    for (let j = 0; j < zs.length - 1; j++) {
      const z0 = zs[j] + 6.5, z1 = zs[j + 1] - 6.5;
      if (z1 - z0 < 10) continue;
      // lotes ao longo das duas frentes do quarteirão
      for (const front of [0, 1]) {
        let x = bx0 + 2;
        while (x < bx1 - 8) {
          const w = rand(10, 24), d = Math.min((z1 - z0) / 2 - 2, rand(12, 26));
          const xa = x, xb = Math.min(bx1 - 2, x + w);
          const za = front ? z1 - d : z0, zb = front ? z1 : z0 + d;
          x = xb + rand(1.5, 4);
          if (!freeOf(xa, xb, za, zb)) continue;
          const far = Math.min(1, (Math.abs((xa + xb) / 2) + Math.abs((za + zb) / 2)) / 260);
          CITY.push([(xa + xb) / 2, (za + zb) / 2, xb - xa, zb - za, rand(7, 18) + far * rand(8, 38)]);
        }
      }
    }
  }
  // vizinhos do lote (entre a avenida e a rua da praça, ao norte e ao sul)
  // (baixos perto do GALHA para não sufocar o projeto; sobem com a distância)
  // fileiras de prédios estreitos de frente para as duas ruas (sobrados e comércio perto; torres mais longe)
  for (const dir of [1, -1]) {
    let z = dir > 0 ? 34 : -58;
    while (Math.abs(z) < 330) {
      const d = rand(11, 18), zc = z + dir * d / 2, dist = Math.abs(z) - 30;
      for (const [xa, xb] of [[-42.5, -20.5], [-18.5, 4.5]]) {
        let x = xa;
        while (x < xb - 6) {
          const w = Math.min(xb - x, rand(8, 15));
          const tower = Math.random() < Math.min(.35, dist / 300);
          const h = tower ? rand(24, 48) : rand(5.5, 9) + Math.random() * Math.min(14, dist * .06);
          CITY.push([x + w / 2, zc, w - .4, d - rand(.3, 1.6), h]);
          x += w + rand(0, 1.2);
        }
      }
      z += dir * (d + rand(.5, 2));
    }
  }
  // leste distante
  for (let i = 0; i < 70; i++) CITY.push([rand(250, 420), rand(-420, 420), rand(14, 30), rand(14, 30), rand(10, 60)]);

  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, .5, 0);
  const mat = new THREE.MeshStandardMaterial({ roughness: .85 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = "varying vec3 vWPos; varying vec3 vWN; varying vec2 vSeed; varying float vTop;\n" + s.vertexShader.replace("#include <project_vertex>", `#include <project_vertex>
      vec4 gwp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
      vWPos = gwp.xyz; vWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
      vSeed = (instanceMatrix * vec4(0., 0., 0., 1.)).xz; vTop = (modelMatrix * instanceMatrix * vec4(0., 1., 0., 1.)).y;`);
    s.fragmentShader = "varying vec3 vWPos; varying vec3 vWN; varying vec2 vSeed; varying float vTop; float gWin = 0.; float gLit = 0.; vec3 gLitCol = vec3(0.);\n" + s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        {
          float wall = 1.0 - step(0.5, abs(vWN.y));
          vec2 td = normalize(vec2(-vWN.z, vWN.x) + 1e-5);
          float u = dot(vWPos.xz, td);
          vec2 q = vec2(u / 2.8, (vWPos.y - .6) / 3.1);
          vec2 cell = floor(q), f = fract(q);
          vec2 aw = max(fwidth(q) * 1.3, vec2(1e-4));                      // antisserrilhado das janelas
          vec2 inX = smoothstep(vec2(.16, .24) - aw, vec2(.16, .24) + aw, f) * (1. - smoothstep(vec2(.84, .8) - aw, vec2(.84, .8) + aw, f));
          float far = 1. - smoothstep(.22, .45, max(aw.x, aw.y));         // de longe vira textura média, sem cintilar
          vec2 sd = mod(floor(vSeed + .5), 157.);                              // semente estável por prédio (varying interpolado gerava ruído)
          float bSeed = fract(sin(dot(sd, vec2(3.17, 7.71))) * 991.7);
          float pil = step(.5, bSeed) * step(.72, fract((cell.x + 1.) / 4.));   // pilares/empenas sem janela em metade dos prédios
          gWin = wall * mix(.42, inX.x * inX.y, far) * step(3.7, vWPos.y) * step(vWPos.y, vTop - .9) * (1. - pil * far);
          // térreo: vitrines de lojas (vidro escuro entre pilares) em boa parte dos prédios
          float shopU = fract(u / 4.6), shopA = smoothstep(.06, .06 + aw.x * .5, shopU) * (1. - smoothstep(.94 - aw.x * .5, .94, shopU));
          float shop = wall * step(.25, fract(bSeed * 5.7)) * shopA * step(.35, vWPos.y) * step(vWPos.y, 2.75);
          gWin = max(gWin, shop * far);
          float rnd = fract(sin(dot(mod(cell + sd * 7., 289.), vec2(12.9898, 78.233))) * 43758.5453);
          gLit = step(.6, rnd);
          gLitCol = mix(vec3(1.0, .7, .4), vec3(.8, .88, 1.0), step(.88, rnd));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.06, .08, .1), gWin * .88);
          // lajes marcando os andares; varandas (faixa clara + sombra embaixo) em parte dos prédios
          float flr = fract(q.y), upper = wall * step(2.6, vWPos.y) * step(vWPos.y, vTop - .5);
          float bal = step(.35, fract(bSeed * 7.3));
          float slab = (1. - smoothstep(.0, .05 + bal * .05, flr)) * upper;
          float under = smoothstep(.05, .1, flr) * (1. - smoothstep(.1, .3, flr)) * upper * bal;
          diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb * 1.18 + .05, vec3(1.)), slab * far);
          diffuseColor.rgb *= 1. - under * .35 * far;
          diffuseColor.rgb *= .9 + .2 * fract(bSeed * 13.1) * (1. - wall * .5);
          // base mais escura (térreo comercial) e topo com platibanda clara
          diffuseColor.rgb *= mix(.72, 1., step(2.6, vWPos.y));
        }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .12, gWin);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += gWin * gLit * gLitCol * 2.4;");
  };
  const inst = new THREE.InstancedMesh(box, mat, CITY.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  const pal = [0xece2d4, 0xf4efe6, 0xd9cbb5, 0xc98f6b, 0xb9b3a9, 0xe7d3b8, 0x9fa7a4, 0xdcc3a1, 0xf1e6d0];
  CITY.forEach(([x, z, w, d, h], i) => {
    o.position.set(x, 0, z); o.scale.set(w, h, d); o.rotation.set(0, 0, 0); o.updateMatrix(); inst.setMatrixAt(i, o.matrix);
    inst.setColorAt(i, c.set(pal[i % pal.length]));
    obstacles.add({ type: "box", x, z, hw: w / 2 + .05, hd: d / 2 + .05 });
  });
  inst.castShadow = inst.receiveShadow = true;
  scene.add(inst);
  // caixas d'água / casas de máquinas nas coberturas
  const top = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0xb8b2a8, roughness: .9 }), CITY.length);
  CITY.forEach(([x, z, w, d, h], i) => { o.position.set(x + rand(-w / 4, w / 4), h, z + rand(-d / 4, d / 4)); o.scale.set(rand(2, 5), rand(1.5, 3), rand(2, 5)); o.updateMatrix(); top.setMatrixAt(i, o.matrix); });
  top.castShadow = true;
  scene.add(top);
}

/* ---------------- carros (freiam para a Júlia) ---------------- */
const cars = [];
{
  const s = new THREE.Shape();
  s.moveTo(-2.2, .32); s.lineTo(2.2, .32); s.lineTo(2.28, .7); s.quadraticCurveTo(2.25, .95, 1.6, 1.0); s.lineTo(.9, 1.03);
  s.lineTo(.42, 1.42); s.lineTo(-1.1, 1.44); s.lineTo(-1.72, 1.06); s.lineTo(-2.16, 1.0); s.quadraticCurveTo(-2.32, .8, -2.2, .32);
  const body = new THREE.ExtrudeGeometry(s, { depth: 1.7, bevelEnabled: true, bevelSize: .07, bevelThickness: .08, bevelSegments: 3, curveSegments: 8 });
  body.translate(0, 0, -.85); body.rotateY(-Math.PI / 2);
  const w = new THREE.Shape();
  w.moveTo(.86, 1.05); w.lineTo(.4, 1.39); w.lineTo(-1.06, 1.41); w.lineTo(-1.63, 1.07); w.lineTo(.86, 1.05);
  const glass = new THREE.ExtrudeGeometry(w, { depth: 1.78, bevelEnabled: false }); glass.translate(0, 0, -.89); glass.rotateY(-Math.PI / 2);
  const wheel = new THREE.CylinderGeometry(.34, .34, .26, 18); wheel.rotateZ(Math.PI / 2);
  const lightF = new THREE.BoxGeometry(.42, .14, .06), lightB = new THREE.BoxGeometry(.4, .12, .06);
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1418, roughness: .05, metalness: .2, clearcoat: 1 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .8 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d6, emissiveIntensity: 6 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2010, emissiveIntensity: 4 });
  const cols = [0xe9e4da, 0x8a4a12, 0x0b3644, 0x9aa3a6, 0x1d2326, 0xc98c4c, 0x7d1d1d, 0x2f4f6f, 0xd6d2c8];
  const lanes = [{ x: -50, v: 1 }, { x: -53.5, v: 1 }, { x: -56, v: -1 }, { x: 9.4, v: 1 }, { x: 13.1, v: -1 }];
  for (let i = 0; i < 26; i++) {
    const lane = lanes[i % lanes.length];
    const g = new THREE.Group();
    const paint = new THREE.MeshPhysicalMaterial({ color: cols[i % cols.length], roughness: .32, metalness: .55, clearcoat: 1, clearcoatRoughness: .08 });
    const b = new THREE.Mesh(body, paint); b.castShadow = true; g.add(b);
    g.add(new THREE.Mesh(glass, glassMat));
    for (const [x, z] of [[-.82, 1.38], [.82, 1.38], [-.82, -1.42], [.82, -1.42]]) { const t = new THREE.Mesh(wheel, tireMat); t.position.set(x, .34, z); g.add(t); }
    for (const x of [-.62, .62]) { const h = new THREE.Mesh(lightF, headMat); h.position.set(x, .72, 2.3); g.add(h); const t = new THREE.Mesh(lightB, tailMat); t.position.set(x, .82, -2.27); g.add(t); }
    g.position.set(lane.x, 0, rand(-420, 420));
    g.rotation.y = lane.v > 0 ? 0 : Math.PI;
    g.userData = { lane, cruise: rand(9, 14), v: 0 };
    scene.add(g); cars.push(g);
  }
}

/* ---------------- pedestres ---------------- */
const people = [];
{
  const leg = new THREE.CapsuleGeometry(.07, .62, 4, 8); leg.translate(0, -.4, 0);
  const torso = new THREE.CapsuleGeometry(.19, .4, 4, 10);
  const head = new THREE.SphereGeometry(.12, 14, 10);
  const shirts = [0xe9e2d6, 0x0b3644, 0xc98c4c, 0x7a8f6b, 0x8f3b2e, 0x2a2f36, 0xd8b26a];
  const skins = [0xc98d6a, 0x8d5a3b, 0xe2b896, 0x5c3a28];
  for (let i = 0; i < 18; i++) {
    const g = new THREE.Group(), M = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: .85 });
    const sh = M(shirts[i % shirts.length]), sk = M(skins[i % skins.length]), pa = M([0x2e3a4f, 0x3b3b3b, 0x6b5a45][i % 3]);
    const legs = [-.1, .1].map((x) => { const h = new THREE.Group(); h.position.set(x, .84, 0); const m = new THREE.Mesh(leg, pa); m.castShadow = true; h.add(m); g.add(h); return h; });
    const t = new THREE.Mesh(torso, sh); t.position.y = 1.16; t.castShadow = true; g.add(t);
    const hd = new THREE.Mesh(head, sk); hd.position.y = 1.62; g.add(hd);
    const s = rand(.92, 1.08); g.scale.setScalar(s);
    const path = i < 10 ? { type: "loop", cx: 57, cz: 0, r: rand(14, 34), w: rand(.04, .08) * (i % 2 ? 1 : -1), a: rand(0, 6.28) }
      : { type: "line", x: [17.4, 5.2, -45, 18.8][i % 4], z: rand(-200, 200), v: rand(1.1, 1.5) * (i % 2 ? 1 : -1) };
    g.userData = { legs, path, ph: rand(0, 6) };
    scene.add(g); people.push(g);
  }
}

/* ---------------- Júlia (personagem estilizada; aceita um julia.glb, ex.: gerado no Tripo) ---------------- */
function makeJulia() {
  const root = new THREE.Group();
  const M = (c, r = .8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const skin = M(0xc98d6a, .62), jeans = M(0x34435c, .85), shoe = M(0xf6f2ea, .6), hairM = M(0x2f1b11, .7), cupM = M(0xf1e8d8, .4);
  const sweater = new THREE.MeshPhysicalMaterial({ color: 0xf3e8da, roughness: .95, sheen: 1, sheenRoughness: .6, sheenColor: new THREE.Color(0xfff4e6) });
  const part = (geo, mat, x, y, z, parent = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const legs = [];
  [-.11, .11].forEach((x) => {
    const hip = new THREE.Group(); hip.position.set(x, .84, 0); root.add(hip);
    part(new THREE.CapsuleGeometry(.075, .62, 4, 12), jeans, 0, -.4, 0, hip);
    part(new THREE.BoxGeometry(.13, .09, .27), shoe, 0, -.8, .05, hip);
    legs.push(hip);
  });
  const torso = part(new THREE.CapsuleGeometry(.2, .34, 8, 16), sweater, 0, 1.12, 0);
  part(new THREE.CylinderGeometry(.24, .2, .1, 20), sweater, 0, 1.4, 0);
  part(new THREE.CylinderGeometry(.05, .06, .1, 10), skin, 0, 1.48, 0);
  const arms = [];
  [-.27, .27].forEach((x) => {
    const sh = new THREE.Group(); sh.position.set(x, 1.36, 0); root.add(sh);
    part(new THREE.CapsuleGeometry(.06, .44, 4, 12), sweater, 0, -.27, 0, sh);
    part(new THREE.SphereGeometry(.055, 12, 10), skin, 0, -.55, 0, sh);
    arms.push(sh);
  });
  const head = new THREE.Group(); head.position.set(0, 1.63, 0); root.add(head);
  part(new THREE.SphereGeometry(.13, 24, 18), skin, 0, 0, 0, head).scale.set(1, 1.1, 1);
  const curl = new THREE.IcosahedronGeometry(.075, 1);
  for (let i = 0; i < 52; i++) {
    const th = rand(0, Math.PI * 2), ph = rand(.15, 1.7);
    const back = Math.cos(th) < -.1 || ph > 1;
    if (!back && ph > .9) continue;
    const r = rand(.15, .19);
    part(curl, hairM, Math.sin(ph) * Math.sin(th) * r, Math.cos(ph) * r * .95 + .02, Math.sin(ph) * Math.cos(th) * r * (Math.cos(th) > 0 ? .6 : 1), head).scale.setScalar(rand(.8, 1.35));
  }
  const mass = part(new THREE.SphereGeometry(.2, 18, 14), hairM, 0, -.1, -.07, head); mass.scale.set(1.08, 1.25, .82);
  for (let i = 0; i < 28; i++) { const a = rand(-1.4, 1.4); part(curl, hairM, Math.sin(a) * .2, rand(-.34, -.02), -Math.cos(a) * .13 - .05, head).scale.setScalar(rand(.9, 1.4)); }
  [-.13, .13].forEach((x) => { const e = part(new THREE.TorusGeometry(.022, .005, 6, 14), new THREE.MeshStandardMaterial({ color: 0xd9b56a, roughness: .25, metalness: .9 }), x, -.06, .01, head); e.rotation.y = Math.PI / 2; });
  part(new THREE.CylinderGeometry(.045, .04, .1, 16), cupM, 0, -.6, .06, arms[1]);

  let phase = 0, lastStep = 0, glb = null, mixer = null, acts = {};
  return {
    root,
    get phase() { return phase; },
    setGLB(model, clips) {
      glb = model;
      root.children.forEach((c) => (c.visible = false));
      root.add(model);
      if (clips.length) {
        mixer = new THREE.AnimationMixer(model);
        const find = (re) => clips.find((c) => re.test(c.name));
        const idle = find(/idle|stand|breath/i), walk = find(/walk/i) || clips[0], run = find(/run|jog/i);
        if (idle) acts.idle = mixer.clipAction(idle);
        if (walk) acts.walk = mixer.clipAction(walk);
        if (run) acts.run = mixer.clipAction(run);
        Object.values(acts).forEach((a) => { a.play(); a.setEffectiveWeight(0); });
      }
    },
    update(dt, speed, grounded, onStep) {
      const amt = Math.min(1, speed / 3.4);
      const prev = phase;
      phase += dt * (3 + speed * 2.1);
      if (Math.floor(prev / Math.PI) !== Math.floor(phase / Math.PI) && amt > .25 && grounded) onStep && onStep(amt);
      if (glb) {
        if (mixer) {
          const run = Math.max(0, Math.min(1, (speed - 2.6) / 2.2)), mov = Math.min(1, speed / .6), walk = mov * (1 - run), idle = 1 - mov;
          if (acts.idle) acts.idle.setEffectiveWeight(idle);
          if (acts.walk) { acts.walk.setEffectiveWeight(acts.idle ? walk : Math.max(walk, .0001) + (acts.run ? 0 : run)); acts.walk.timeScale = THREE.MathUtils.clamp(speed / 1.55, .6, 1.6); }
          if (acts.run) { acts.run.setEffectiveWeight(run); acts.run.timeScale = THREE.MathUtils.clamp(speed / 4.6, .8, 1.3); }
          // walk e run com a mesma fase (troca sem "tropeçar")
          if (acts.walk && acts.run && run > 0 && run < 1) acts.run.time = (acts.walk.time / acts.walk.getClip().duration) * acts.run.getClip().duration;
          mixer.update(dt);
        } else glb.position.y = Math.abs(Math.sin(phase)) * .03 * amt;
        return;
      }
      const s = Math.sin(phase) * .72 * amt;
      legs[0].rotation.x = s; legs[1].rotation.x = -s;
      arms[0].rotation.x = -s * .8; arms[1].rotation.x = s * .5 - .2 * (1 - amt);
      arms[0].rotation.z = .08; arms[1].rotation.z = -.08;
      torso.position.y = 1.12 + Math.abs(Math.cos(phase)) * .03 * amt;
      torso.rotation.x = amt * .08 + (speed > 4.5 ? .08 : 0);
      head.rotation.z = Math.sin(phase * .5) * .03 * amt;
      if (!grounded) { legs[0].rotation.x = .45; legs[1].rotation.x = -.25; arms[0].rotation.x = arms[1].rotation.x = -.9; }
    },
  };
}
const julia = makeJulia();
scene.add(julia.root);

/* ---------------- pós-processamento ---------------- */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: U.time, uRes: { value: new THREE.Vector2(1, 1) }, uSun: { value: new THREE.Vector2(-1, -1) }, uSunVis: { value: 0 }, uVig: { value: .32 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uRes; uniform vec2 uSun; uniform float uSunVis; uniform float uVig; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv, c = uv - .5;
      float ca = dot(c, c) * .006;
      vec3 col = vec3(texture2D(tDiffuse, uv - c * ca).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv + c * ca).b);
      float l = dot(col, vec3(.2126, .7152, .0722));
      col = mix(col, col * vec3(.9, 1.0, 1.06), (1. - l) * .3);        // sombras levemente azuladas
      col = mix(col, col * vec3(1.07, 1.0, .9), l * .32);              // altas luzes douradas
      col = mix(vec3(l), col, 1.1);                                    // saturação
      col = mix(col, col * col * (3. - 2. * col), .22);                // curva S
      float asp = uRes.x / uRes.y;
      vec2 d = (uv - uSun) * vec2(asp, 1.);
      float g = uSunVis * (.16 * exp(-length(d) * 8.) + .035 * exp(-length(d) * 2.2));
      col += vec3(1., .72, .42) * g;
      for (int i = 1; i <= 3; i++) {                                    // reflexos de lente
        vec2 p = uSun + (vec2(.5) - uSun) * (.55 * float(i));
        col += vec3(.9, .55, .3) * uSunVis * .035 / float(i) * (1. - smoothstep(0., .07 * float(i), length((uv - p) * vec2(asp, 1.))));
      }
      col *= 1. - uVig * smoothstep(.45, 1.05, length(c * vec2(1.05, 1.)) * 1.45);
      col += (hash(uv * uRes + fract(uTime) * 91.) - .5) * .025;
      gl_FragColor = vec4(col, 1.);
    }`,
};
let composer, gtao, bloom, grade, fxaa;
const _db = new THREE.Vector2();
// todos os buffers em pixels inteiros (tamanhos fracionários quebravam a cadeia de pós)
function resizeAll() {
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  renderer.getDrawingBufferSize(_db);
  if (!composer) return;
  composer.setPixelRatio(1);
  composer.setSize(_db.x, _db.y);
  fxaa.material.uniforms.resolution.value.set(1 / _db.x, 1 / _db.y);
  grade.uniforms.uRes.value.set(_db.x, _db.y);
}
function buildComposer() {
  renderer.getDrawingBufferSize(_db);
  const w = _db.x, h = _db.y;
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(1); composer.setSize(w, h);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, w, h);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.blendIntensity = .85;
  gtao.updateGtaoMaterial({ radius: .5, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 12, distanceFallOff: 1 });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 10 });
  if (gtao.overrideVisibility) { // AO não deve "sujar" céu, vidro, água, marcadores
    const ov = gtao.overrideVisibility.bind(gtao);
    gtao.overrideVisibility = function () { ov(); scene.traverse((o) => { if (o.userData.noAO) o.visible = false; }); };
  }
  composer.addPass(gtao);
  // anti-NaN: um único pixel inválido (ex.: normalize(0) em algum material/GPU) apagaria a tela inteira via bloom
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
      void main(){ vec4 c = texture2D(tDiffuse, vUv);
        if (any(isnan(c.rgb)) || any(isinf(c.rgb))) c.rgb = vec3(0.);
        gl_FragColor = vec4(clamp(c.rgb, 0., 60.), 1.); }`,
  }));
  bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), .24, .5, 3.4);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass(GradeShader);
  grade.uniforms.uTime = U.time; // ShaderPass clona os uniforms: religa o relógio
  composer.addPass(grade);
  fxaa = new ShaderPass(FXAAShader);
  composer.addPass(fxaa);
  resizeAll();
}
buildComposer();
function applyTier() {
  pr = MAX_PR();
  resizeAll();
  gtao.enabled = tier === "alta";
  bloom.enabled = tier !== "leve";
  const sm = tier === "alta" ? 4096 : tier === "media" ? 2048 : 1024;
  if (sun.shadow.mapSize.x !== sm) { sun.shadow.mapSize.set(sm, sm); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  grass.count = tier === "alta" ? 42000 : tier === "media" ? 22000 : 6000;
  grass.visible = true;
  $("#btnQuality").textContent = { leve: "SD", media: "HD", alta: "4K" }[tier] || "HD";
  $("#qualityIntro b").textContent = TIER_LABEL[qPref] + (qPref === "auto" ? ` (${TIER_LABEL[tier]})` : "");
}
applyTier();
function cycleQuality() {
  qPref = TIERS[(TIERS.indexOf(qPref) + 1) % TIERS.length];
  tier = qPref === "auto" ? autoTier() : qPref;
  store.set("q", qPref);
  applyTier();
  toast(`Gráficos: ${TIER_LABEL[qPref]}${qPref === "auto" ? ` (${TIER_LABEL[tier]})` : ""}`);
}
$("#btnQuality").addEventListener("click", cycleQuality);
$("#qualityIntro").addEventListener("click", cycleQuality);

/* ---------------- estado do jogador ---------------- */
const player = PH.createPlayer(SPAWN.pos, SPAWN.yaw);
let camYaw = SPAWN.yaw + Math.PI, camPitch = .28, camDist = innerWidth < innerHeight ? 6 : 4.8, camDistWant = camDist;
let world = null, playing = false, cine = null, lastLook = -10, radarZoom = 1;
const LIFT_POS = [];

/* ---------------- carregamento do modelo ---------------- */
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const loadText = $(".intro__load b"), loadBar = $(".intro__load .bar i");
const GLB_SIZE = 5083360;
// aparência por material (nomes gerados no processamento do modelo: arquitetura + móveis classificados)
const LOOK = {
  // arquitetura
  wall:    { color: 0xefe8dc, roughness: .88, surf: [3, 1] },
  ceiling: { color: 0xf2ede4, roughness: .9, surf: [3, .8] },
  floor:   { color: 0xc9bba6, roughness: .32, surf: [4, 1] },
  paving:  { roughness: .85, surf: [8, 1] },
  stair:   { color: 0xb9ab97, roughness: .5, surf: [8, .8] },
  beam:    { roughness: .8, surf: [8, 1.1] },
  wood:    { color: 0x7a4a2a, roughness: .62, surf: [1, 1] },
  deck:    { color: 0x8a5a36, roughness: .7, surf: [1, 1.1] },
  metal:   { color: 0x2b3035, metalness: .7, roughness: .38, surf: [5, 1] },
  // móveis
  f_wood:   { color: 0xc39566, roughness: .5, surf: [1, 1] },          // tampos de mesa (carvalho)
  f_cab:    { roughness: .45, surf: [1, .5] },                          // armários/estantes (cor por vértice)
  f_fabric: { roughness: .95, surf: [2, 1] },                           // estofados (cor por vértice)
  f_rug:    { roughness: 1, surf: [6, 1] },
  f_lam:    { roughness: .42, surf: [7, 1] },
  f_screen: { color: 0x0c0e11, roughness: .16, metalness: .35, emissive: 0x0d2233, emissiveIntensity: .55 },
  f_dark:   { color: 0x1c1e21, roughness: .38, metalness: .65, surf: [5, .7] },
  f_tech:   { color: 0x26292d, roughness: .3, metalness: .2 },
  f_door:   { color: 0x9a6a42, roughness: .55, surf: [1, 1] },
  f_mdoor:  { color: 0x3a4148, roughness: .35, metalness: .6, surf: [5, 1] },
  f_frame:  { color: 0xe6dfd3, roughness: .5 },
  f_leaf:   { roughness: .62, surf: [2, .4], double: true },              // folhas dos vasos (cor por vértice)
  f_pot:    { color: 0x8d5a3f, roughness: .78, surf: [8, .7] },
};
const mobiliaReq = fetch("mobilia.json").then((r) => r.json()).catch(() => ({ doors: [], movers: [], obstacles: [] }));
const doors = [], chairs = [];
loader.load("galha.glb", async (gltf) => {
  const model = gltf.scene;
  const mob = await mobiliaReq;
  let colMesh = null;
  const done = new Set();
  model.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === "collider" || o.parent?.name === "collider" || o.material.name === "collider") { colMesh = o; return; }
    const m = o.material, n = m.name || "";
    o.castShadow = !/glass/.test(n);
    o.receiveShadow = true;
    if (done.has(m)) return; done.add(m);
    m.envMapIntensity = .85;
    m.flatShading = !o.geometry.attributes.normal;
    const L = LOOK[n];
    if (/glass/.test(n)) { m.transparent = true; m.opacity = .24; m.depthWrite = false; m.roughness = .04; m.metalness = .1; m.envMapIntensity = 1.7; o.userData.noAO = true; }
    else if (/plant/.test(n)) { m.color.set(0x4f7d3e); m.roughness = .85; surface(m, 2, .6); }
    else if (L) {
      if (L.color !== undefined) m.color.set(L.color);
      m.roughness = L.roughness; m.metalness = L.metalness || 0;
      if (L.emissive) { m.emissive.set(L.emissive); m.emissiveIntensity = L.emissiveIntensity; }
      if (L.surf) surface(m, L.surf[0], L.surf[1]);
      if (L.double) m.side = THREE.DoubleSide;
    } else { m.roughness = Math.max(m.roughness ?? .8, .7); }
    m.needsUpdate = true;
  });
  colMesh.visible = false;
  const C = PH.buildCollider(colMesh);
  // móveis: caixas orientadas (mesas, sofás, bancadas, armários…)
  const furn = new PH.Obstacles(2);
  mob.obstacles.forEach((o) => furn.add(o));
  // cadeiras empurráveis
  const movers = PH.createMovers(mob.movers);
  movers.forEach((m) => { m.obj = model.getObjectByName(m.name); if (m.obj) chairs.push(m); });
  // portas que abrem sozinhas
  mob.doors.forEach((d) => { const obj = model.getObjectByName(d.name); if (obj) doors.push({ ...d, obj, ang: 0, want: 0, side: 0 }); });
  world = { bvh: C.bvh, obstacles, furn, movers: chairs };
  scene.add(model);
  LIFT_SPOTS.forEach((s, f) => LIFT_POS[f] = PH.findSpot(world, s, 3) || s.clone());
  buildMarkers();
  buildRadarBase();
  startFloorMap(0);
  ready();
}, (e) => {
  const total = e.total || GLB_SIZE;
  const p = Math.min(99, Math.round((e.loaded / total) * 100));
  loadText.textContent = p + "%"; loadBar.style.width = p + "%";
}, (err) => { loadText.parentElement.textContent = "Não foi possível carregar a maquete. Recarregue a página."; console.error(err); });

// personagem opcional (ex.: gerado no Tripo AI e exportado como GLB com animações)
// Júlia: personagem com esqueleto e animações (parada, andando, correndo). Enquanto carrega, fica a versão simples.
julia.root.children.forEach((c) => (c.visible = false));
loader.load("julia.glb", (g) => {
  const m = g.scene; const bb = new THREE.Box3().setFromObject(m); const h = bb.max.y - bb.min.y;
  m.scale.multiplyScalar(1.7 / h); bb.setFromObject(m); m.position.y -= bb.min.y;
  m.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false; o.userData.noAO = false;
    const mm = o.material; mm.envMapIntensity = .9; if (mm.roughness !== undefined) mm.roughness = Math.max(mm.roughness, .45);
  });
  julia.setGLB(m, g.animations || []);
}, undefined, () => julia.root.children.forEach((c) => (c.visible = true)));

function ready() {
  loadText.parentElement.innerHTML = "Maquete pronta";
  loadBar.style.width = "100%";
  $("#start").disabled = false;
  $("#total").textContent = POINTS.length;
  const saved = store.get("found", []);
  if (saved.length && saved.length < POINTS.length) { const r = $("#resume"); r.hidden = false; r.textContent = `Continuar (${saved.length}/${POINTS.length})`; }
  renderList();
  if (params.has("debug")) {
    if (params.has("nobloom")) bloom.enabled = false;
    if (params.has("nofxaa")) fxaa.enabled = false;
    if (params.has("nograde")) grade.enabled = false;
    if (params.has("nojulia")) julia.root.visible = false;
    if (params.has("nograss")) grass.visible = false;
  }
  if (params.has("debug") && params.has("auto")) { // automação de testes
    begin(false); skipCine();
    if (params.has("nomarkers")) POINTS.forEach((p) => { p.marker.visible = false; p.found = true; if (p.pin) p.pin.visible = false; if (p.door) p.door.sign.visible = false; });
    const f = params.get("floor"); if (f) setTimeout(() => teleportFloor(+f), 50);
    const y = params.get("yaw"); if (y) camYaw = +y;
    setTimeout(() => { const d = document.createElement("pre"); d.id = "dbg"; const v = (a) => a.toArray().map((x) => +x.toFixed(2)).join(","); d.textContent = JSON.stringify({ cam: v(camera.position), fov: camera.fov, player: v(player.pos), visY: player.visY, yaw: camYaw, pitch: camPitch, dist: camDist, cine: !!cine, playing, ground: player.onGround, fade: $("#fade").className, tier, pr, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, doorsOpen: doors.filter((d) => Math.abs(d.ang) > .3).map((d) => d.name + ":" + (d.ang * 57.3).toFixed(0)), chairsAwake: chairs.filter((c) => c.awake).length }); document.body.append(d); }, +(params.get("wait") || 4000));
    if (params.has("probe")) setTimeout(() => { // procura pixels NaN/Inf no buffer HDR
      const rt = new THREE.WebGLRenderTarget(320, 180, { type: THREE.HalfFloatType });
      renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null);
      const buf = new Uint16Array(320 * 180 * 4); renderer.readRenderTargetPixels(rt, 0, 0, 320, 180, buf);
      const h2f = (h) => { const s = h >> 15, e = (h >> 10) & 31, m = h & 1023; if (e === 31) return m ? NaN : (s ? -Infinity : Infinity); return (s ? -1 : 1) * (e ? Math.pow(2, e - 15) * (1 + m / 1024) : Math.pow(2, -14) * m / 1024); };
      let bad = 0, max = 0; const hits = {}; const rc = new THREE.Raycaster();
      for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) {
        const i = (y * 320 + x) * 4; const v = [h2f(buf[i]), h2f(buf[i + 1]), h2f(buf[i + 2])];
        if (v.some((q) => !Number.isFinite(q))) { bad++; if (bad < 400) { rc.setFromCamera(new THREE.Vector2(x / 160 - 1, y / 90 - 1), camera); const all = rc.intersectObjects(scene.children, true).filter((h) => h.object.visible); const o = all[0]; const n = `px${x},${y} ` + (all.slice(0, 3).map((h) => (h.object.name || h.object.type) + "/" + (h.object.material?.name || h.object.material?.type) + "@" + h.distance.toFixed(1)).join(" > ") || "sky?"); hits[n] = (hits[n] || 0) + 1; } }
        else max = Math.max(max, ...v);
      }
      // cadeia passe a passe: habilita os k primeiros e lê o resultado
      const passes = composer.passes, en = passes.map((p) => p.enabled), rts = passes.map((p) => p.renderToScreen);
      const stages = [];
      for (let k = 1; k <= passes.length; k++) {
        passes.forEach((p, i) => { p.enabled = i < k && en[i]; p.renderToScreen = false; });
        if (!passes[k - 1].enabled) continue;
        composer.render(0.016);
        const rb = composer.readBuffer, W = rb.width, H = rb.height, b2 = new Uint16Array(W * H * 4);
        renderer.readRenderTargetPixels(rb, 0, 0, W, H, b2);
        let nan = 0, black = 0, sum = 0;
        for (let i = 0; i < W * H; i += 7) { const v = [h2f(b2[i * 4]), h2f(b2[i * 4 + 1]), h2f(b2[i * 4 + 2])]; if (v.some((q) => !Number.isFinite(q))) nan++; else { const l = (v[0] + v[1] + v[2]) / 3; sum += l; if (l < .003) black++; } }
        stages.push({ k, pass: passes[k - 1].constructor.name, W, H, nan, black, mean: +(sum / (W * H / 7)).toFixed(3) });
      }
      passes.forEach((p, i) => { p.enabled = en[i]; p.renderToScreen = rts[i]; });
      const d = document.createElement("pre"); d.id = "probe"; d.textContent = JSON.stringify({ bad, max, hits, stages }); document.body.append(d);
    }, 3000);
    const at = params.get("at"); if (at) { const [x, y, z] = at.split(",").map(Number); setTimeout(() => { player.pos.set(x, y, z); player.visY = y; player.lastSafe.copy(player.pos); if (params.get("face")) player.facing = +params.get("face"); }, 700); }
    if (params.has("push")) setTimeout(() => { keys.KeyW = true; setTimeout(() => (keys.KeyW = false), +params.get("push")); }, 1200);
    const pt = params.get("pt"); if (pt) { const p = POINTS[+pt - 1]; setTimeout(() => { player.pos.copy(p.pos).add(new THREE.Vector3(2.5, 0, 0)); player.visY = player.pos.y; }, 600); }
  }
}
if (params.has("debug")) canvas.addEventListener("webglcontextlost", () => { const d = document.createElement("pre"); d.id = "lost"; d.textContent = "CONTEXT LOST at " + clock.elapsedTime.toFixed(1); document.body.append(d); });
if (params.has("debug")) addEventListener("error", (e) => { document.title = "ERR " + e.message; const d = document.createElement("pre"); d.id = "err"; d.textContent = e.message + " @ " + e.filename + ":" + e.lineno; document.body.append(d); });

/* ---------------- marcadores dos pontos ---------------- */
function numberTexture(n, bg, fg = "#fbf6f0") {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d");
  g.shadowColor = "rgba(0,0,0,.45)"; g.shadowBlur = 10;
  g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 52, 0, 7); g.fill();
  g.shadowBlur = 0; g.lineWidth = 6; g.strokeStyle = fg; g.stroke();
  g.fillStyle = fg; g.font = "700 52px Montserrat, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(n), 64, 68);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const beamTex = canvasTex(4, 128, (g) => { const gr = g.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 4, 128); }, { srgb: false });
const ringGeo = new THREE.RingGeometry(.62, .78, 64), discGeo = new THREE.CircleGeometry(.62, 48), gemGeo = new THREE.OctahedronGeometry(.2, 0);
// etiqueta do ponto: número em círculo + nome (pino através das paredes / placa de porta)
function pinTexture(n, name, door = false) {
  const c = document.createElement("canvas"); c.width = 512; c.height = door ? 170 : 220;
  const g = c.getContext("2d"); g.font = "600 40px Montserrat, system-ui, sans-serif";
  const tw = Math.min(330, g.measureText(name).width);
  const w = tw + 150, x0 = (512 - w) / 2, h = 96, y0 = 10;
  g.fillStyle = door ? "rgba(11,54,68,.92)" : "rgba(11,54,68,.82)";
  g.beginPath(); g.roundRect(x0, y0, w, h, 48); g.fill();
  g.strokeStyle = "#e8a35c"; g.lineWidth = 4; g.stroke();
  g.fillStyle = "#e8a35c"; g.beginPath(); g.arc(x0 + 50, y0 + h / 2, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#0b3644"; g.font = "800 38px Montserrat, system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(n), x0 + 50, y0 + h / 2 + 2);
  g.fillStyle = "#fbf6f0"; g.font = "600 40px Montserrat, system-ui, sans-serif"; g.textAlign = "left"; g.fillText(name, x0 + 100, y0 + h / 2 + 2, 330);
  if (!door) { g.fillStyle = "#e8a35c"; g.beginPath(); g.moveTo(256 - 18, y0 + h); g.lineTo(256 + 18, y0 + h); g.lineTo(256, y0 + h + 60); g.fill(); }
  else { g.fillStyle = "#e8a35c"; g.font = "600 26px Montserrat, system-ui, sans-serif"; g.textAlign = "center"; g.fillText("ponto nesta sala ▾", 256, y0 + h + 36); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function updatePins(t) {
  const cf = currentFloor();
  for (const pt of POINTS) {
    if (!pt.pin) continue;
    if (pt.found) { pt.pin.visible = false; if (pt.door) pt.door.sign.visible = false; continue; }
    const d = camera.position.distanceTo(pt.pin.position);
    const show = playingWorld && !cine && pt.f === cf && d > 4 && d < 45;
    pt.pin.visible = show;
    if (show) { const s = THREE.MathUtils.clamp(d * .12, 1.1, 4.6); pt.pin.scale.set(s, s * 220 / 512, 1); pt.pin.material.opacity = THREE.MathUtils.clamp((d - 4) / 3, 0, 1) * .95; }
    if (pt.door) {
      pt.door.sign.visible = pt.f === cf || Math.abs(pt.f - cf) === 1;
      if (pt.door.leaf) pt.door.leaf.material.emissiveIntensity = .25 + Math.sin(t * 3) * .2;
    }
  }
}
function buildMarkers() {
  const saved = new Set(store.get("found", []));
  POINTS.forEach((pt, i) => {
    const want = P(pt.x, pt.y, 0); want.y = FLOOR_Y[pt.f];
    const base = PH.findSpot(world, want, 4) || want;
    pt.pos = base;
    const g = new THREE.Group(); g.position.copy(base);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.6, 2.1, .85), transparent: true, opacity: .95, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = .04; g.add(ring);
    const disc = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: 0xe8a35c, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = .03; g.add(disc);
    const beamH = pt.f === 0 || pt.f === 3 ? 10 : 2.5;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, .5, beamH, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xffa860, map: beamTex, transparent: true, opacity: pt.f === 0 || pt.f === 3 ? .42 : .26, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = beamH / 2; g.add(beam);
    const gem = new THREE.Mesh(gemGeo, new THREE.MeshStandardMaterial({ color: 0xc98c4c, emissive: 0xffa04a, emissiveIntensity: 3.5, metalness: .4, roughness: .3 }));
    gem.position.y = 1.55; g.add(gem);
    const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: numberTexture(i + 1, "#0b3644"), depthWrite: false }));
    badge.scale.setScalar(.5); badge.position.y = 2.15; g.add(badge);
    g.userData = { ring, disc, beam, gem, badge, i };
    pt.marker = g; pt.found = false;
    scene.add(noAO(g));
    // pino visível através das paredes (mesmo andar), estilo waypoint
    const pin = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTexture(i + 1, pt.t), depthTest: false, depthWrite: false, transparent: true }));
    pin.renderOrder = 999; pin.center.set(.5, 0); pin.visible = false;
    pin.position.copy(base).add(new THREE.Vector3(0, 2.7, 0));
    scene.add(noAO(pin)); pt.pin = pin;
    // placa na porta da sala do ponto
    if (pt.f === 1 || pt.f === 2) {
      let best = null, bd = 9;
      for (const d of doors) {
        if (Math.abs(d.y - base.y) > 1) continue;
        const cx = d.axis === "x" ? d.x + d.len / 2 : d.x, cz = d.axis === "z" ? d.z + d.len / 2 : d.z;
        const dist = Math.hypot(cx - base.x, cz - base.z);
        if (dist < bd) { bd = dist; best = { d, cx, cz }; }
      }
      if (best) {
        const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: pinTexture(i + 1, pt.t, true), depthWrite: false, transparent: true }));
        sign.center.set(.5, 0); sign.scale.set(1.9, 1.9 * 170 / 512, 1);
        sign.position.set(best.cx, best.d.y + 2.25, best.cz);
        scene.add(noAO(sign));
        const leaf = best.d.obj.children.find((c) => c.isMesh);
        if (leaf && !leaf.userData.glow) { leaf.material = leaf.material.clone(); leaf.material.emissive = new THREE.Color(0xc98c4c); leaf.material.emissiveIntensity = 0; leaf.userData.glow = true; }
        pt.door = { sign, leaf };
      }
    }
    if (saved.has(i)) markFound(pt, true);
  });
  updateCounter();
}
function markFound(pt, silent) {
  pt.found = true;
  const { ring, beam, gem, badge, disc } = pt.marker.userData;
  ring.material.color.set(0x0b3644); ring.material.opacity = .6; beam.visible = false; gem.visible = false; disc.visible = false;
  if (pt.pin) pt.pin.visible = false;
  if (pt.door) { pt.door.sign.visible = false; if (pt.door.leaf) pt.door.leaf.material.emissiveIntensity = 0; }
  badge.material.map = numberTexture("✓", "#b4783d"); badge.material.needsUpdate = true; badge.scale.setScalar(.36); badge.position.y = 1.4;
  if (!silent) store.set("found", POINTS.map((p, i) => p.found ? i : -1).filter((i) => i >= 0));
}

/* faíscas ao descobrir */
const sparks = (() => {
  const N = 90, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffb066, size: .09, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  pts.frustumCulled = false; scene.add(pts);
  let life = 0;
  return {
    burst(at) { for (let i = 0; i < N; i++) { pos[i * 3] = at.x; pos[i * 3 + 1] = at.y + 1; pos[i * 3 + 2] = at.z; const a = Math.random() * 6.28, s = rand(1, 3.5); vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = rand(2, 6); vel[i * 3 + 2] = Math.sin(a) * s; } life = 1.4; },
    update(dt) { if (life <= 0) return; life -= dt; for (let i = 0; i < N; i++) { vel[i * 3 + 1] -= 7 * dt; pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt; } geo.attributes.position.needsUpdate = true; pts.material.opacity = Math.max(0, life / 1.4); },
  };
})();

/* ---------------- áudio sintetizado (sem arquivos) ---------------- */
const audio = (() => {
  let ctx = null, master = null, on = store.get("sound", true);
  function init() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = on ? 1 : 0; master.connect(ctx.destination);
    // ambiência: vento e cidade distante (ruído marrom filtrado)
    const len = ctx.sampleRate * 4, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let last = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + .02 * w) / 1.02; d[i] = last * 3.2; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520;
    const g = ctx.createGain(); g.gain.value = .09;
    src.connect(lp).connect(g).connect(master); src.start();
  }
  function tone(f, t0, dur, gain = .12, type = "sine") {
    if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, ctx.currentTime + t0); g.gain.linearRampToValueAtTime(gain, ctx.currentTime + t0 + .02); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + t0 + dur);
    o.connect(g).connect(master); o.start(ctx.currentTime + t0); o.stop(ctx.currentTime + t0 + dur + .05);
  }
  function noise(dur, f0, f1, gain = .1, q = 1) {
    if (!ctx) return; const len = ctx.sampleRate * dur, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = q;
    f.frequency.setValueAtTime(f0, ctx.currentTime); f.frequency.exponentialRampToValueAtTime(f1, ctx.currentTime + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, ctx.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + dur);
    s.connect(f).connect(g).connect(master); s.start();
  }
  return {
    init,
    get on() { return on; },
    toggle() { on = !on; store.set("sound", on); if (master) master.gain.value = on ? 1 : 0; return on; },
    discover() { tone(659, 0, .5, .1); tone(988, .09, .6, .09); tone(1319, .18, .9, .07); },
    whoosh() { noise(.9, 300, 2400, .14, .8); tone(523, .7, .6, .08); tone(784, .8, .7, .06); },
    step(a) { noise(.06, 1800, 900, .025 * a, 2.5); },
    land() { noise(.15, 600, 200, .08, 1); },
    door() { noise(.35, 420, 180, .035, 1.2); tone(196, 0, .12, .015); },
  };
})();
function syncSoundBtn() { $("#btnSound").classList.toggle("is-off", !audio.on); }
syncSoundBtn();
$("#btnSound").addEventListener("click", () => { audio.init(); audio.toggle(); syncSoundBtn(); });

/* ---------------- entrada ---------------- */
const keys = {};
addEventListener("keydown", (e) => {
  if (e.repeat && !/Key[WASD]|Arrow/.test(e.code)) return;
  keys[e.code] = true;
  if (cine && (e.code === "Space" || e.code === "Escape" || e.code === "Enter") && cine.skippable) { e.preventDefault(); skipCine(); return; }
  if (!playing) return;
  if (e.code === "Space") e.preventDefault(); // sem pulo: a Júlia anda, corre, empurra e abre portas
  if (e.code === "KeyE") useLift();
  if (e.code === "KeyM") { radarZoom = radarZoom === 1 ? .45 : radarZoom === .45 ? 2.2 : 1; toast(radarZoom > 1 ? "Radar: aproximado" : radarZoom < 1 ? "Radar: visão ampla" : "Radar: normal"); }
  if (e.code === "Tab") { e.preventDefault(); toggleList(); }
  if (e.code === "Enter" && openPt) closeCard();
  if (e.code === "Escape") { closeCard(); $("#list").hidden = true; }
  if (/^Digit[0-3]$/.test(e.code) && e.altKey) teleportFloor(+e.code.slice(5));
});
addEventListener("keyup", (e) => (keys[e.code] = false));
addEventListener("blur", () => Object.keys(keys).forEach((k) => (keys[k] = false)));
let wantJump = false;

let drag = null;
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const joyEl = $("#joy"), joyKnob = $("#joy i");
const locked = () => document.pointerLockElement === canvas;
canvas.addEventListener("pointerdown", (e) => {
  if (!playing || cine) return;
  audio.init();
  if (e.pointerType === "mouse" && !coarse && !locked() && canvas.requestPointerLock) {
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch {}
    $("#hint").hidden = true;
  }
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === "touch" && e.clientX < innerWidth * .45 && joy.id === null) {
    Object.assign(joy, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    joyEl.style.left = e.clientX + "px"; joyEl.style.top = e.clientY + "px"; joyEl.classList.add("is-on");
  } else drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
});
document.addEventListener("mousemove", (e) => {
  if (!locked() || cine) return;
  camYaw -= e.movementX * .0022; camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * .0022, -.35, 1.25); lastLook = clock.elapsedTime;
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerId === joy.id) {
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
    const L = Math.hypot(dx, dy), max = 50;
    if (L > max) { dx *= max / L; dy *= max / L; }
    joy.x = dx / max; joy.y = dy / max;
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
  } else if (drag && e.pointerId === drag.id && !locked()) {
    const k = e.pointerType === "touch" ? .006 : .0045;
    camYaw -= (e.clientX - drag.x) * k;
    camPitch = THREE.MathUtils.clamp(camPitch + (e.clientY - drag.y) * k, -.35, 1.25);
    drag.x = e.clientX; drag.y = e.clientY; lastLook = clock.elapsedTime;
  }
});
const endPtr = (e) => {
  if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; joyEl.classList.remove("is-on"); joyKnob.style.transform = ""; }
  if (drag && e.pointerId === drag.id) drag = null;
};
canvas.addEventListener("pointerup", endPtr);
canvas.addEventListener("pointercancel", endPtr);
canvas.addEventListener("wheel", (e) => { camDistWant = THREE.MathUtils.clamp(camDistWant + e.deltaY * .004, 2, 11); e.preventDefault(); }, { passive: false });
$("#use").addEventListener("pointerdown", (e) => { e.preventDefault(); useLift(); });
$("#btnFull").addEventListener("click", () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); });

/* ---------------- câmera em terceira pessoa (estilo GTA) ---------------- */
const camTarget = new THREE.Vector3(), camWant = new THREE.Vector3(), camDir = new THREE.Vector3(), right = new THREE.Vector3();
const ray = new THREE.Ray();
let indoor = 0, indoorT = 0, indoorCheck = 0, fovKick = 0;
const UP = new THREE.Vector3(0, 1, 0);
function updateCamera(dt, speed) {
  camTarget.set(player.pos.x, player.visY + 1.5, player.pos.z);
  if ((indoorCheck -= dt) <= 0) {
    indoorCheck = .2;
    ray.origin.copy(camTarget); ray.direction.copy(UP);
    const up = world.bvh.raycastFirst(ray, THREE.DoubleSide);
    indoorT = up && up.distance < 3.4 ? 1 : 0;
  }
  indoor += (indoorT - indoor) * (1 - Math.exp(-dt * 4));
  // segue por trás quando a Júlia anda e você não mexe a câmera (como no GTA)
  if (speed > .5 && clock.elapsedTime - lastLook > 1.6 && !locked()) {
    let d = player.facing + Math.PI - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    camYaw += d * (1 - Math.exp(-dt * .9));
  }
  camDist += (camDistWant - camDist) * (1 - Math.exp(-dt * 8));
  const pitch = THREE.MathUtils.lerp(camPitch, Math.min(camPitch, .12), indoor);
  camDir.set(Math.sin(camYaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(camYaw) * Math.cos(pitch));
  let d = THREE.MathUtils.lerp(camDist, Math.min(camDist, innerWidth < innerHeight ? 3.8 : 3), indoor);
  // ombro: desloca a câmera um pouco para a direita
  right.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
  const shoulder = .38 * (1 - indoor * .5);
  const origin = camTarget.clone().addScaledVector(right, shoulder);
  ray.origin.copy(camTarget); ray.direction.subVectors(origin.clone().addScaledVector(camDir, d), camTarget).normalize();
  const full = origin.clone().addScaledVector(camDir, d).distanceTo(camTarget);
  const hit = world.bvh.raycastFirst(ray, THREE.DoubleSide);
  let k = 1;
  if (hit && hit.distance < full + .3) k = Math.max(.12, (hit.distance - .3) / full);
  camWant.copy(camTarget).lerp(origin.addScaledVector(camDir, d), k);
  if (camWant.y < groundY(camWant.x, camWant.z) + .3) camWant.y = groundY(camWant.x, camWant.z) + .3;
  camera.position.lerp(camWant, 1 - Math.exp(-dt * 16));
  const look = camTarget.clone().addScaledVector(right, shoulder * .9);
  camera.lookAt(look);
  fovKick += ((speed > 4.5 ? 7 : 0) - fovKick) * (1 - Math.exp(-dt * 3));
  const base = camera.aspect < 1 ? 70 : 55;
  if (Math.abs(camera.fov - (base + fovKick)) > .01) { camera.fov = base + fovKick; camera.updateProjectionMatrix(); }
}

/* ---------------- pontos: proximidade, cartão, HUD ---------------- */
let openPt = null, cardTimer = 0;
const card = $("#card");
const foundCount = () => POINTS.filter((p) => p.found).length;
function updateCounter() { const n = foundCount(); $("#found").textContent = n; $("#bar").style.width = (n / POINTS.length) * 100 + "%"; }
function showCard(pt, i) {
  openPt = pt;
  const img = card.querySelector(".card__img img");
  img.src = pt.img; img.alt = pt.t;
  card.querySelector(".card__k").textContent = `Ponto ${i + 1} de ${POINTS.length} · ${pt.k}`;
  card.querySelector(".card__t").textContent = pt.t;
  card.querySelector(".card__p").textContent = pt.p;
  card.classList.add("is-on");
  if (locked()) document.exitPointerLock();
}
function closeCard() {
  card.classList.remove("is-on");
  const pt = openPt; openPt = null;
  if (pt && pt.final) startFinale();
}
$("#cardOk").addEventListener("click", closeCard);
function discover(pt, i) {
  markFound(pt);
  updateCounter();
  renderList();
  sparks.burst(pt.pos);
  audio.discover();
  const b = $("#banner"); $("#bannerT").textContent = pt.t; b.classList.remove("is-on"); void b.offsetWidth; b.classList.add("is-on");
  if (foundCount() === POINTS.length) setTimeout(() => toast("Você descobriu todos os pontos do GALHA!"), 2600);
  clearTimeout(cardTimer); cardTimer = setTimeout(() => showCard(pt, i), 900);
}
function checkPoints() {
  POINTS.forEach((pt, i) => {
    if (!pt.marker) return;
    const dh = Math.hypot(pt.pos.x - player.pos.x, pt.pos.z - player.pos.z);
    if (!pt.found && dh < 1.9 && Math.abs(pt.pos.y - player.pos.y) < 1.4) discover(pt, i);
    if (openPt === pt && dh > 6) closeCard();
  });
}
function currentFloor(y = player.pos.y) { return y > 10.5 ? 3 : y > 7.2 ? 2 : y > 3.9 ? 1 : 0; }
function nearestUnfound() {
  let best = null, bd = Infinity; const cf = currentFloor();
  POINTS.forEach((pt) => {
    if (pt.found || !pt.pos) return;
    const d = Math.hypot(pt.pos.x - player.pos.x, pt.pos.z - player.pos.z) + Math.abs(pt.f - cf) * 40;
    if (d < bd) { bd = d; best = pt; }
  });
  return best;
}
// rotas entre andares: escada interna (térreo ↔ 1º ↔ 2º) e elevador (todos, inclusive rooftop)
const STAIR_UP = [new THREE.Vector3(-2.8, 0, .8), new THREE.Vector3(-2.8, 4.38, .75)];
const STAIR_DOWN = [null, new THREE.Vector3(-2.8, 4.38, 1.95), new THREE.Vector3(-2.8, 7.83, 1.95)];
let guide = null;
function computeGuide() {
  const n = nearestUnfound();
  if (!n) return null;
  const cf = currentFloor();
  if (n.f === cf) return { pos: n.pos, name: n.t, kicker: `Próximo ponto · ${FLOOR_NAMES[n.f]}`, pt: n };
  const up = n.f > cf;
  const stair = n.f !== 3 && cf !== 3 ? (up ? STAIR_UP[cf] : STAIR_DOWN[cf]) : null;
  const lift = LIFT_POS[cf];
  const dist = (v) => v ? Math.hypot(v.x - player.pos.x, v.z - player.pos.z) : Infinity;
  const useStair = stair && dist(stair) < dist(lift) + 6;
  const tgt = useStair ? stair : lift;
  return { pos: tgt, name: useStair ? `Escada interna → ${FLOOR_NAMES[n.f]}` : `Elevador → ${FLOOR_NAMES[n.f]}`, kicker: `${up ? "Suba" : "Desça"} para: ${n.t}`, route: true, pt: n, lift: !useStair };
}
function updateHUD() {
  guide = computeGuide();
  if (!guide) { $("#nextKicker").textContent = "Passeio completo"; $("#nextName").textContent = "Todos os pontos descobertos!"; $("#nextDist").textContent = "Aproveite a vista do Banhado"; $("#arrow").style.transform = ""; }
  else {
    $("#nextKicker").textContent = guide.kicker;
    $("#nextName").textContent = guide.name;
    const dist = Math.round(Math.hypot(guide.pos.x - player.pos.x, guide.pos.z - player.pos.z));
    $("#nextDist").textContent = guide.route && dist < 3 ? (guide.lift ? "Pressione E ou use o painel do elevador" : "Siga os degraus") : `${dist} m`;
    const ang = Math.atan2(guide.pos.x - player.pos.x, guide.pos.z - player.pos.z);
    const rel = ang - (camYaw + Math.PI);
    $("#arrow").style.transform = `rotate(${(-rel * 180) / Math.PI - 90}deg)`;
  }
  const fl = currentFloor();
  $$("#lift button").forEach((b) => b.classList.toggle("is-here", +b.dataset.floor === fl));
  $("#floorLabel").textContent = FLOOR_NAMES[fl];
  $$("#listItems li").forEach((li, i) => li.classList.toggle("is-next", guide && guide.pt === POINTS[i]));
}
function renderList() {
  $("#listItems").innerHTML = POINTS.map((p, i) => `<li class="${p.found ? "is-found" : ""}"><i>${p.found ? "✓" : i + 1}</i><span>${p.t}<br><small>${FLOOR_NAMES[p.f]}</small></span></li>`).join("");
}
function toggleList() { $("#list").hidden = !$("#list").hidden; }
$("#btnList").addEventListener("click", toggleList);
$("#listClose").addEventListener("click", () => ($("#list").hidden = true));
$("#reset").addEventListener("click", () => { store.set("found", []); store.set("pos", null); location.reload(); });

/* ---------------- portas automáticas e cadeiras ---------------- */
function updateDoors(dt) {
  const px = player.pos.x, pz = player.pos.z;
  for (const d of doors) {
    const along = d.len / 2;
    const cx = d.axis === "x" ? d.x + along : d.x, cz = d.axis === "z" ? d.z + along : d.z;
    const near = Math.abs(player.pos.y - d.y) < 1.3 && Math.hypot(px - cx, pz - cz) < 1.9;
    if (near && d.want === 0) {
      // abre para o lado oposto ao da Júlia
      const side = d.axis === "x" ? (pz > d.z ? 1 : -1) : (px > d.x ? -1 : 1);
      d.want = side * Math.PI * .48;
      audio.door();
    } else if (!near && d.want !== 0 && Math.hypot(px - cx, pz - cz) > 2.6) d.want = 0;
    if (Math.abs(d.want - d.ang) > 1e-3) {
      d.ang += (d.want - d.ang) * (1 - Math.exp(-dt * (d.want ? 7 : 3.5)));
      d.obj.rotation.y = d.ang;
    }
  }
}
function updateChairs() {
  for (const m of chairs) { if (!m.obj) continue; m.obj.position.x = m.x; m.obj.position.z = m.z; m.obj.rotation.y = m.rot; }
}

/* ---------------- elevador ---------------- */
let liftBusy = false, nearLift = -1;
function teleportFloor(f) {
  if (liftBusy || !world) return;
  liftBusy = true;
  audio.whoosh();
  $("#fade").classList.add("is-on");
  setTimeout(() => {
    const t = LIFT_POS[f];
    player.pos.copy(t); player.vel.set(0, 0, 0); player.visY = t.y; player.onGround = true; player.lastSafe.copy(t);
    camYaw = Math.PI / 2; // câmera a leste, olhando para oeste (Banhado)
    camera.position.set(t.x + 4, t.y + 2.5, t.z);
    toast(`${FLOOR_NAMES[f]}`);
    updateHUD(); updateLiftPrompt();
    $("#fade").classList.remove("is-on");
    liftBusy = false;
  }, 480);
}
$$("#lift button").forEach((b) => b.addEventListener("click", () => teleportFloor(+b.dataset.floor)));
function useLift() {
  if (nearLift < 0) { toast("Vá até o elevador panorâmico (ou use o painel à direita)"); return; }
  const g = guide && guide.pt && guide.pt.f !== nearLift ? guide.pt.f : (nearLift + 1) % 4;
  teleportFloor(g);
}
function updateLiftPrompt() {
  nearLift = -1;
  LIFT_POS.forEach((v, f) => { if (v && Math.abs(v.y - player.pos.y) < 1.2 && Math.hypot(v.x - player.pos.x, v.z - player.pos.z) < 2.6) nearLift = f; });
  const show = nearLift >= 0 && !cine;
  $("#prompt").hidden = !show; $("#use").hidden = !show;
  $("#lift").classList.toggle("is-near", show);
  if (show) {
    const g = guide && guide.pt && guide.pt.f !== nearLift ? guide.pt.f : (nearLift + 1) % 4;
    $("#prompt span").textContent = `Elevador: ir para ${FLOOR_NAMES[g]}`;
  }
}
$("#prompt").addEventListener("click", useLift);

let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("is-on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("is-on"), 2800); }

/* ---------------- radar ---------------- */
const radar = $("#radar"), rctx = radar.getContext("2d");
const RB = { x0: -280, z0: -360, x1: 300, z1: 360, s: 1.2 }; // base da cidade (px/m)
let radarBase = null;
const floorMaps = [];
function buildRadarBase() {
  const W = Math.round((RB.x1 - RB.x0) * RB.s), H = Math.round((RB.z1 - RB.z0) * RB.s);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  const X = (x) => (x - RB.x0) * RB.s, Z = (z) => (z - RB.z0) * RB.s;
  g.fillStyle = "#c9bd9d"; g.fillRect(0, 0, W, H);
  for (let x = RB.x0; x < EDGE; x += 4) for (let z = RB.z0; z < RB.z1; z += 4) {
    g.fillStyle = isWater(x, z) ? "#5f8e95" : x > FOOT ? "#6f8f45" : "#93a55a";
    g.fillRect(X(x), Z(z), 4 * RB.s + .5, 4 * RB.s + .5);
  }
  g.fillStyle = "#ddd0b5"; g.fillRect(X(PRACA.x0), Z(PRACA.z0), (PRACA.x1 - PRACA.x0) * RB.s, (PRACA.z1 - PRACA.z0) * RB.s);
  g.fillStyle = "#7d9a52";
  for (const [x, z, rx, rz] of [[38, -40, 16, 18], [38, 38, 16, 20], [76, -38, 14, 20], [76, 40, 14, 18], [58, 0, 9, 9]]) { g.beginPath(); g.ellipse(X(x), Z(z), rx * RB.s, rz * RB.s, 0, 0, 7); g.fill(); }
  g.fillStyle = "#3d4347";
  for (const r of ROADS_NS) g.fillRect(X(r.x0), 0, (r.x1 - r.x0) * RB.s, H);
  for (const r of ROADS_EW) g.fillRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * RB.s, (r.z1 - r.z0) * RB.s);
  g.fillStyle = "#9c968c";
  for (const [x, z, w, d] of CITY) g.fillRect(X(x - w / 2), Z(z - d / 2), w * RB.s, d * RB.s);
  g.fillStyle = "#e6dccb"; g.fillRect(X(LOT.x0 + 2), Z(-29), 51 * RB.s, 36 * RB.s);
  radarBase = c;
}
// planta do andar atual, gerada aos poucos a partir do colisor
function startFloorMap(f) {
  if (floorMaps[f]) return;
  const S = .3, x0 = -48, z0 = -32, x1 = 9, z1 = 10;
  const W = Math.round((x1 - x0) / S), H = Math.round((z1 - z0) / S);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"), img = g.createImageData(W, H);
  floorMaps[f] = { c, x0, z0, S, row: 0, H, W, img, g, done: false };
}
function stepFloorMaps(budgetMs = 3) {
  const t0 = performance.now();
  for (const fm of floorMaps) {
    if (!fm || fm.done) continue;
    const f = floorMaps.indexOf(fm), fy = FLOOR_Y[f];
    while (fm.row < fm.H && performance.now() - t0 < budgetMs) {
      const z = fm.z0 + (fm.row + .5) * fm.S;
      for (let i = 0; i < fm.W; i++) {
        const x = fm.x0 + (i + .5) * fm.S, k = (fm.row * fm.W + i) * 4;
        ray.origin.set(x, fy + 1.15, z); ray.direction.set(0, -1, 0);
        const h = world.bvh.raycastFirst(ray, THREE.DoubleSide);
        let r = 0, gg = 0, b = 0, a = 0;
        if (h) {
          if (h.distance < .65) { r = 11; gg = 54; b = 68; a = 255; }                       // parede / mobiliário
          else if (Math.abs(h.point.y - fy) < .4) { r = 240; gg = 230; b = 213; a = 255; }  // piso deste andar
          else if (h.point.y < fy - .4 && f > 0) { r = 200; gg = 180; b = 150; a = 90; }    // vazio / andar de baixo
          else if (f === 0) { r = 226; gg = 214; b = 192; a = 255; }
        }
        fm.img.data[k] = r; fm.img.data[k + 1] = gg; fm.img.data[k + 2] = b; fm.img.data[k + 3] = a;
      }
      fm.row++;
    }
    if (fm.row >= fm.H) { fm.g.putImageData(fm.img, 0, 0); fm.done = true; }
    if (performance.now() - t0 >= budgetMs) break;
  }
}
function drawRadar() {
  const W = radar.width, H = radar.height, cx = W / 2, cy = H / 2, R = W / 2;
  const cf = currentFloor();
  if (!floorMaps[cf]) startFloorMap(cf);
  const scale = (indoor > .5 ? 5.5 : 2.4) * radarZoom; // px por metro
  const fx = -Math.sin(camYaw), fz = -Math.cos(camYaw);
  const rot = -Math.PI / 2 - Math.atan2(fz, fx);
  rctx.save();
  rctx.clearRect(0, 0, W, H);
  rctx.beginPath(); rctx.arc(cx, cy, R, 0, 7); rctx.clip();
  rctx.fillStyle = "#c9bd9d"; rctx.fillRect(0, 0, W, H);
  rctx.translate(cx, cy); rctx.rotate(rot); rctx.scale(scale, scale); rctx.translate(-player.pos.x, -player.pos.z);
  if (radarBase) { rctx.imageSmoothingEnabled = true; rctx.drawImage(radarBase, RB.x0, RB.z0, RB.x1 - RB.x0, RB.z1 - RB.z0); }
  const fm = floorMaps[cf];
  if (fm && fm.done) { rctx.imageSmoothingEnabled = false; if (cf > 0) { rctx.fillStyle = "rgba(6,20,26,.35)"; rctx.fillRect(fm.x0, fm.z0, fm.W * fm.S, fm.H * fm.S); } rctx.drawImage(fm.c, fm.x0, fm.z0, fm.W * fm.S, fm.H * fm.S); }
  rctx.restore();
  // ícones (sempre de pé)
  const toR = (x, z) => { const dx = (x - player.pos.x) * scale, dz = (z - player.pos.z) * scale; const c = Math.cos(rot), s = Math.sin(rot); return [cx + dx * c - dz * s, cy + dx * s + dz * c]; };
  const clampEdge = (p, m = 9) => { const dx = p[0] - cx, dy = p[1] - cy, L = Math.hypot(dx, dy); return L > R - m ? [cx + dx / L * (R - m), cy + dy / L * (R - m), true] : [p[0], p[1], false]; };
  // elevador
  const lv = LIFT_POS[cf];
  if (lv) { const [x, y, e] = clampEdge(toR(lv.x, lv.z)); if (!e || (guide && guide.lift)) { rctx.fillStyle = "#0b3644"; rctx.strokeStyle = "#fbf6f0"; rctx.lineWidth = 2; rctx.beginPath(); rctx.roundRect ? rctx.roundRect(x - 7, y - 7, 14, 14, 3) : rctx.rect(x - 7, y - 7, 14, 14); rctx.fill(); rctx.stroke(); rctx.fillStyle = "#fbf6f0"; rctx.font = "700 9px Montserrat"; rctx.textAlign = "center"; rctx.textBaseline = "middle"; rctx.fillText("E", x, y + .5); } }
  POINTS.forEach((pt, i) => {
    if (!pt.pos) return;
    const isNext = guide && guide.pt === pt && !guide.route;
    let [x, y, edge] = clampEdge(toR(pt.pos.x, pt.pos.z));
    if (edge && !isNext) return;
    const other = pt.f !== cf;
    rctx.globalAlpha = other ? .45 : 1;
    rctx.beginPath(); rctx.arc(x, y, pt.found ? 3.5 : isNext ? 8 : 6, 0, 7);
    rctx.fillStyle = pt.found ? "#0b3644" : "#c98c4c"; rctx.fill();
    if (!pt.found) { rctx.strokeStyle = "#fbf6f0"; rctx.lineWidth = isNext ? 2.5 : 1.5; rctx.stroke(); rctx.fillStyle = "#fbf6f0"; rctx.font = `700 ${isNext ? 9 : 7}px Montserrat`; rctx.textAlign = "center"; rctx.textBaseline = "middle"; rctx.fillText(other ? (pt.f > cf ? "▲" : "▼") : String(i + 1), x, y + .5); }
    rctx.globalAlpha = 1;
  });
  if (guide && guide.route) { // destino intermediário (escada/elevador)
    const [x, y] = clampEdge(toR(guide.pos.x, guide.pos.z));
    const pulse = 6 + Math.sin(clock.elapsedTime * 5) * 2;
    rctx.strokeStyle = "#f1c48d"; rctx.lineWidth = 2.5; rctx.beginPath(); rctx.arc(x, y, pulse + 3, 0, 7); rctx.stroke();
  }
  // norte
  const [nx, ny] = (() => { const a = rot - Math.PI / 2; return [cx + Math.cos(a) * (R - 10), cy + Math.sin(a) * (R - 10)]; })();
  rctx.fillStyle = "rgba(6,20,26,.8)"; rctx.beginPath(); rctx.arc(nx, ny, 8, 0, 7); rctx.fill();
  rctx.fillStyle = "#fbf6f0"; rctx.font = "700 9px Montserrat"; rctx.textAlign = "center"; rctx.textBaseline = "middle"; rctx.fillText("N", nx, ny + .5);
  // jogadora
  const fa = rot + Math.atan2(Math.cos(player.facing), Math.sin(player.facing));
  rctx.save(); rctx.translate(cx, cy); rctx.rotate(fa + Math.PI / 2);
  rctx.fillStyle = "#fbf6f0"; rctx.strokeStyle = "#0b3644"; rctx.lineWidth = 2;
  rctx.beginPath(); rctx.moveTo(0, -9); rctx.lineTo(6.5, 7); rctx.lineTo(0, 3.5); rctx.lineTo(-6.5, 7); rctx.closePath(); rctx.fill(); rctx.stroke();
  rctx.restore();
  // anel
  rctx.strokeStyle = "rgba(251,246,240,.35)"; rctx.lineWidth = 2; rctx.beginPath(); rctx.arc(cx, cy, R - 1, 0, 7); rctx.stroke();
}

/* ---------------- sequências cinematográficas ---------------- */
function setCine(on) { document.body.classList.toggle("is-cine", on); $("#bars").classList.toggle("is-on", on); }
function playIntroCine(onDone) {
  setCine(true);
  const endPos = new THREE.Vector3(player.pos.x, player.pos.y, player.pos.z).add(new THREE.Vector3(Math.sin(camYaw) * 5, 2.2, Math.cos(camYaw) * 5));
  const pts = [new THREE.Vector3(95, 48, 60), new THREE.Vector3(45, 26, -55), new THREE.Vector3(-20, 30, -62), new THREE.Vector3(-66, 20, -14), new THREE.Vector3(-42, 14, 26), new THREE.Vector3(12, 6, 14), endPos];
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
  const center = new THREE.Vector3(-19, 5, -11);
  cine = { t: 0, dur: 11, curve, center, onDone, skippable: true, type: "intro" };
  setTimeout(() => cine && cine.type === "intro" && $("#title").classList.add("is-on"), 900);
  setTimeout(() => $("#title").classList.remove("is-on"), 6200);
}
function skipCine() { if (cine && cine.type === "intro") { cine.t = cine.dur; } }
$("#skip").addEventListener("click", skipCine);
function endCine() {
  const done = cine && cine.onDone; cine = null; setCine(false); $("#title").classList.remove("is-on");
  done && done();
}
function startFinale() {
  if (cine) return;
  if (locked()) document.exitPointerLock();
  setCine(true);
  cine = { t: 0, dur: 1e9, type: "final", a0: camYaw, from: camera.position.clone(), skippable: false };
  setTimeout(() => { $("#final").hidden = false; $("#finalStats").textContent = `${foundCount()} de ${POINTS.length} pontos descobertos`; }, 2400);
}
$("#keep").addEventListener("click", () => { $("#final").hidden = true; cine = null; setCine(false); });

/* ---------------- início ---------------- */
function begin(resume) {
  audio.init();
  $("#intro").classList.add("is-out");
  if (!resume) { store.set("found", []); POINTS.forEach((p) => { if (p.found) { p.found = false; } }); }
  const saved = store.get("pos", null);
  if (resume && saved) { const v = new THREE.Vector3(saved.x, saved.y, saved.z); if (PH.bodyFree(world, v)) { player.pos.copy(v); player.visY = v.y; player.lastSafe.copy(v); } }
  if (!resume) { // recomeço limpo: recria os marcadores
    POINTS.forEach((p) => { if (p.marker) scene.remove(p.marker); if (p.pin) scene.remove(p.pin); if (p.door) scene.remove(p.door.sign); p.door = null; }); buildMarkers();
  }
  const go = () => {
    $(".hud").hidden = false; $("#next").hidden = false; $("#radarWrap").hidden = false; $("#lift").hidden = false;
    $("#use").classList.add("is-play");
    playing = true;
    canvas.focus();
    if (!coarse) $("#hint").hidden = false;
    toast(resume ? "Bem-vinda de volta!" : "Siga a luz cobre até o primeiro ponto");
  };
  if (reduced || resume) go(); else playIntroCine(go);
  playingWorld = true;
}
let playingWorld = false;
$("#start").addEventListener("click", () => begin(false));
$("#resume").addEventListener("click", () => begin(true));

/* ---------------- NPCs e carros ---------------- */
function updateTraffic(dt) {
  for (const c of cars) {
    const u = c.userData, dir = u.lane.v;
    let target = u.cruise;
    // freia se a Júlia estiver na faixa, à frente
    const ahead = (player.pos.z - c.position.z) * dir;
    if (Math.abs(player.pos.x - u.lane.x) < 1.7 && ahead > 0 && ahead < 14 && player.pos.y < 1.5) target = 0;
    // distância para o carro da frente na mesma faixa
    for (const o of cars) { if (o === c || o.userData.lane !== u.lane) continue; const d = (o.position.z - c.position.z) * dir; if (d > 0 && d < 9) target = Math.min(target, o.userData.v * .9); }
    u.v += (target - u.v) * (1 - Math.exp(-dt * (target < u.v ? 3.5 : 1.2)));
    c.position.z += u.v * dir * dt;
    if (c.position.z > 430) c.position.z = -430; if (c.position.z < -430) c.position.z = 430;
  }
  for (const p of people) {
    const u = p.userData, pa = u.path;
    u.ph += dt * 6.2;
    if (pa.type === "loop") { pa.a += pa.w * dt; const x = pa.cx + Math.cos(pa.a) * pa.r, z = pa.cz + Math.sin(pa.a) * pa.r * 1.5; p.rotation.y = Math.atan2(x - p.position.x, z - p.position.z) || p.rotation.y; p.position.set(x, .02, z); }
    else { pa.z += pa.v * dt; if (pa.z > 260) pa.z = -260; if (pa.z < -260) pa.z = 260; p.position.set(pa.x, 0, pa.z); p.rotation.y = pa.v > 0 ? 0 : Math.PI; }
    const s = Math.sin(u.ph) * .55; u.legs[0].rotation.x = s; u.legs[1].rotation.x = -s;
  }
}

/* ---------------- sol na tela (brilho de lente) ---------------- */
const sunScreen = new THREE.Vector3();
let sunVis = 0, sunVisT = 0, sunCheck = 0;
function updateSunGlare(dt) {
  if (!grade) return;
  sunScreen.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
  const onScreen = sunScreen.z < 1 && Math.abs(sunScreen.x) < 1.2 && Math.abs(sunScreen.y) < 1.2;
  if ((sunCheck -= dt) <= 0) {
    sunCheck = .15;
    let vis = onScreen ? 1 : 0;
    if (vis && world) { ray.origin.copy(camera.position); ray.direction.copy(sunDir); if (world.bvh.raycastFirst(ray, THREE.DoubleSide)) vis = 0; }
    sunVisT = vis * (1 - Math.min(1, Math.hypot(sunScreen.x, sunScreen.y) * .45));
  }
  sunVis += (sunVisT - sunVis) * (1 - Math.exp(-dt * 6));
  grade.uniforms.uSun.value.set(sunScreen.x * .5 + .5, sunScreen.y * .5 + .5);
  grade.uniforms.uSunVis.value = sunVis;
}

/* ---------------- loop ---------------- */
const clock = new THREE.Clock();
const DBG_CAM = params.has("debug") && params.get("cam") ? [new THREE.Vector3(...params.get("cam").split(",").map(Number)), new THREE.Vector3(...params.get("look").split(",").map(Number))] : null;
if (params.has("debug") && params.has("clean")) { const st = document.createElement("style"); st.textContent = "body>*:not(canvas):not(#c):not(.stage){visibility:hidden!important}canvas{visibility:visible!important}#radarWrap,#radarWrap *{visibility:hidden!important}"; document.head.appendChild(st); }
let frameAvg = 1 / 60, prTimer = 0, saveTimer = 0, hudTimer = 0, radarTimer = 0;
const move = new THREE.Vector3(), fwd = new THREE.Vector3(), rgt = new THREE.Vector3();
const center = new THREE.Vector3(-19, 4, -11);
camera.position.set(70, 34, 50); camera.lookAt(center);
renderer.setAnimationLoop(() => {
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 1 / 20);
  const t = clock.elapsedTime;
  U.time.value = t;
  if (U.water) { U.water.material.normalMap.offset.x = t * .006; U.water.material.normalMap.offset.y = t * .004; }
  updateTraffic(dt);
  sparks.update(dt);
  if (world) stepFloorMaps(playing ? 2.5 : 6);

  POINTS.forEach((pt) => {
    if (!pt.marker) return;
    const { ring, badge, gem, disc, i } = pt.marker.userData;
    if (pt.found) return;
    badge.position.y = 2.15 + Math.sin(t * 2 + i) * .1;
    gem.position.y = 1.55 + Math.sin(t * 2.4 + i) * .12; gem.rotation.y = t * 1.8;
    const s = 1 + Math.sin(t * 3 + i) * .06; ring.scale.setScalar(s); disc.material.opacity = .4 + Math.sin(t * 3 + i) * .15;
  });

  let speed = 0;
  if (world && playing && !cine) {
    let ix = 0, iy = 0;
    if (keys.KeyW || keys.ArrowUp) iy += 1;
    if (keys.KeyS || keys.ArrowDown) iy -= 1;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    if (joy.id !== null) { ix += joy.x; iy -= joy.y; }
    if (openPt && (ix || iy)) { /* andar fecha o cartão depois de alguns metros (checkPoints) */ }
    fwd.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    rgt.set(Math.cos(camYaw), 0, -Math.sin(camYaw));
    move.set(0, 0, 0).addScaledVector(fwd, iy).addScaledVector(rgt, ix);
    if (move.lengthSq() > 1) move.normalize();
    const run = keys.ShiftLeft || keys.ShiftRight || (joy.id !== null && Math.hypot(joy.x, joy.y) > .92);
    const wasGround = player.onGround;
    const r = PH.stepPlayer(player, { move, run, jump: false }, dt, world);
    wantJump = false;
    if (r.fell) toast("Ops! De volta ao chão firme.");
    if (player.landed) { audio.land(); player.landed = 0; }
    speed = player.speed;
    if (!wasGround && player.onGround) camPitch += .0; // pouso
    checkPoints();
    if ((hudTimer -= dt) <= 0) { hudTimer = .12; updateHUD(); updateLiftPrompt(); }
    if ((saveTimer -= dt) <= 0) { saveTimer = 3; if (player.onGround) store.set("pos", { x: player.pos.x, y: player.pos.y, z: player.pos.z }); }
  }
  // personagem
  julia.root.position.set(player.pos.x, player.visY, player.pos.z);
  let dyaw = player.facing - julia.root.rotation.y; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
  julia.root.rotation.y += dyaw * (1 - Math.exp(-dt * 12));
  julia.update(dt, cine ? 0 : speed, player.onGround, (a) => audio.step(a));
  if (world) { PH.stepMovers(world, dt); updateChairs(); updateDoors(dt); if (POINTS[0].marker) updatePins(t); }

  // câmera
  if (cine && cine.type === "intro") {
    cine.t = Math.min(cine.dur, cine.t + dt);
    const k = cine.t / cine.dur, e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.copy(cine.curve.getPoint(e));
    const look = center.clone().lerp(new THREE.Vector3(player.pos.x, player.visY + 1.5, player.pos.z), Math.pow(e, 3));
    camera.lookAt(look);
    if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); }
    if (cine.t >= cine.dur) endCine();
  } else if (cine && cine.type === "final") {
    cine.t += dt;
    const a = cine.a0 + cine.t * .07, focus = new THREE.Vector3(player.pos.x, player.visY + 1.4, player.pos.z);
    const want = focus.clone().add(new THREE.Vector3(Math.sin(a) * 7, 2.6, Math.cos(a) * 7));
    camera.position.lerp(want, 1 - Math.exp(-dt * 1.5));
    camera.lookAt(focus.clone().add(new THREE.Vector3(-30, -2, 0)).lerp(focus, .65));
  } else if (DBG_CAM && world && playingWorld) { camera.position.copy(DBG_CAM[0]); camera.lookAt(DBG_CAM[1]); }
  else if (world && playingWorld) updateCamera(dt, speed);
  else { // órbita de apresentação atrás da tela de abertura
    const a = t * .045;
    camera.position.set(-19 + Math.cos(a) * 66, 28 + Math.sin(t * .2) * 3, -11 + Math.sin(a) * 66);
    camera.lookAt(center);
  }
  clouds.position.copy(camera.position);

  // sombra acompanha a Júlia
  const focus = playingWorld ? player.pos : center;
  sun.position.copy(focus).addScaledVector(sunDir, 180);
  sun.target.position.copy(focus);

  if (playing && (radarTimer -= dt) <= 0) { radarTimer = 1 / 30; drawRadar(); }

  if (tier === "leve") renderer.render(scene, camera);
  else { updateSunGlare(dt); composer.render(dt); }

  // resolução adaptativa: mantém a fluidez
  frameAvg += (rawDt - frameAvg) * .05;
  if ((prTimer -= rawDt) <= 0) {
    prTimer = 1.5;
    const max = MAX_PR(), min = Math.max(.6, max * .55);
    let np = pr;
    if (frameAvg > 1 / 40 && pr > min) np = Math.max(min, pr - .15);
    else if (frameAvg < 1 / 57 && pr < max) np = Math.min(max, pr + .1);
    if (Math.abs(np - pr) > .01) { pr = np; resizeAll(); }
  }
});

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  resizeAll();
});
document.addEventListener("pointerlockchange", () => { if (!locked() && playing && !cine && !coarse && !openPt) $("#hint").hidden = false; else $("#hint").hidden = true; });

// depuração (apenas com ?debug na URL)
if (params.has("debug")) window.__g = { player, POINTS, THREE, camera, scene, renderer, get world() { return world; }, setYaw: (y) => (camYaw = y), begin, teleportFloor, get tier() { return tier; }, get cine() { return cine; }, skipCine };
