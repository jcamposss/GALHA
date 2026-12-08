/* =========================================================
   GALHA — física do passeio
   Cápsula "flutuante" + sondagem do piso por raios:
   - o corpo (cápsula) só colide do joelho para cima, então degraus,
     soleiras e meios-fios até STEP são vencidos sem travar;
   - o piso é encontrado por raios verticais (BVH do modelo + terreno),
     com "snap" na descida para não quicar em escadas.
   Usado pelo jogo e pelos testes automáticos (mesmo código).
   ========================================================= */
import * as THREE from "three";
import { MeshBVH } from "three-mesh-bvh";

export const FT = 0.3048;
export const P = (x, y, z = 0) => new THREE.Vector3(x * FT, z * FT, -y * FT);
export const FLOORS = [0, 14.37, 25.7, 37.83]; // pés: térreo, 1º, 2º, rooftop
export const FLOOR_Y = [0, 4.38, 7.83, 11.53];   // metros (cota de piso acabado)
export const FLOOR_NAMES = ["Térreo", "1º pavimento", "2º pavimento", "Rooftop"];

export const RADIUS = 0.3, HEIGHT = 1.65, STEP = 0.42, SNAP = 0.38;
const LOW = 0.14; // móveis (mesas de centro, bancos) colidem a partir do tornozelo
const GRAVITY = -22, WALKABLE = 0.62; // normal.y mínima para "piso"

/* ---------------- terreno (praça, avenida e encosta do Banhado) ---------------- */
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1, y * 2.1) * .28 + noise(x * 4.3, y * 4.3) * .17;
// a encosta começa depois da Av. Madre Thereza e da calçada (antes, a avenida flutuava sobre o barranco)
export const EDGE = -63, FOOT = -96, DROP = -17; // borda da calçada → pé da encosta → planície
export function groundY(x, z) {
  if (x > EDGE) return -0.06;
  if (x > FOOT) { const t = (EDGE - x) / (EDGE - FOOT); const s = t * t * (3 - 2 * t); return -0.06 + DROP * s + Math.sin(z * .05) * .6 * s; }
  return DROP + (fbm(x * .012, z * .012) - .5) * 1.6;
}
export const isWater = (x, z) => x < FOOT - 25 && fbm(x * .008 + 40, z * .008 + 7) > .6;
export const WORLD = { minX: -420, maxX: 230, minZ: -330, maxZ: 330 };

/* ---------------- colisor do modelo ---------------- */
// Caixas sólidas que o Revit exportou em volta dos lances da escada interna.
// Elas fecham o poço da escada como paredes invisíveis (era impossível subir).
const GHOST_BOXES = [
  [-7.16, 0.28, 0.25, -3.46, 5.32, 2.49],
  [-7.17, 4.66, 0.22, -3.42, 8.58, 2.52],
  [-6.27, 4.66, 0.18, -3.42, 8.58, 1.52],
  [-6.32, 0.28, 1.25, -3.46, 5.32, 1.50], // divisória entre lances: chegava rente à parede do patamar
];
// guarda-corpos entre os lances (substituem a divisória, deixando a curva do patamar livre)
export const STAIR_RAILS = [
  { type: "box", x: (-5.9 - 3.46) / 2, z: 1.375, hw: (5.9 - 3.46) / 2, hd: 0.07, y0: 0.3, y1: 4.36 },
  { type: "box", x: (-5.9 - 4.5) / 2, z: 1.375, hw: (5.9 - 4.5) / 2, hd: 0.07, y0: 4.45, y1: 8.2 },
  { type: "box", x: (-4.5 - 3.8) / 2, z: 1.375, hw: (4.5 - 3.8) / 2, hd: 0.07, y0: 4.45, y1: 7.6 },
];
function onBoxSurface(v, b, e = 0.02) {
  if (v.x < b[0] - e || v.x > b[3] + e || v.y < b[1] - e || v.y > b[4] + e || v.z < b[2] - e || v.z > b[5] + e) return -1;
  // devolve o índice da face em que o vértice está (0..5) por bitmask
  let m = 0;
  if (Math.abs(v.x - b[0]) < e) m |= 1; if (Math.abs(v.x - b[3]) < e) m |= 2;
  if (Math.abs(v.y - b[1]) < e) m |= 4; if (Math.abs(v.y - b[4]) < e) m |= 8;
  if (Math.abs(v.z - b[2]) < e) m |= 16; if (Math.abs(v.z - b[5]) < e) m |= 32;
  return m;
}
export function buildCollider(colliderMesh) {
  colliderMesh.updateMatrixWorld(true);
  const src = colliderMesh.geometry, pa = src.attributes.position;
  // posições vêm quantizadas (int16 normalizado): converte para float antes de transformar
  const f32 = new Float32Array(pa.count * 3);
  for (let i = 0; i < pa.count; i++) { f32[i * 3] = pa.getX(i); f32[i * 3 + 1] = pa.getY(i); f32[i * 3 + 2] = pa.getZ(i); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(f32, 3));
  const index = src.index ? Array.from(src.index.array) : [...Array(pa.count).keys()];
  geo.applyMatrix4(colliderMesh.matrixWorld);
  const pos = geo.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const keep = [];
  let removed = 0;
  for (let t = 0; t < index.length; t += 3) {
    a.fromBufferAttribute(pos, index[t]); b.fromBufferAttribute(pos, index[t + 1]); c.fromBufferAttribute(pos, index[t + 2]);
    let ghost = false;
    for (const bx of GHOST_BOXES) {
      const ma = onBoxSurface(a, bx), mb = onBoxSurface(b, bx), mc = onBoxSurface(c, bx);
      if (ma > 0 && mb > 0 && mc > 0 && (ma & mb & mc)) { ghost = true; break; } // os 3 vértices na mesma face da caixa
    }
    if (ghost) { removed++; continue; }
    keep.push(index[t], index[t + 1], index[t + 2]);
  }
  geo.setIndex(keep);
  const bvh = new MeshBVH(geo);
  return { geo, bvh, removed };
}

/* ---------------- obstáculos simples (prédios da cidade, troncos) ---------------- */
export class Obstacles {
  constructor(cell = 8) { this.cell = cell; this.map = new Map(); this.margin = 0.6; }
  key(i, k) { return i * 73856093 ^ k * 19349663; }
  add(o) { // {type:'box', x,z,hw,hd} | {type:'obox', x,z,hw,hd,c,s} | {type:'circle', x,z,r}; y0/y1 opcionais; f=1: móvel (colide já no tornozelo)
    // margem: o jogador (raio ~.3) perto da borda da célula também enxerga o obstáculo da célula vizinha
    const ext = (o.type === "box" ? Math.max(o.hw, o.hd) : o.type === "obox" ? Math.hypot(o.hw, o.hd) : o.r) + this.margin;
    const i0 = Math.floor((o.x - ext) / this.cell), i1 = Math.floor((o.x + ext) / this.cell);
    const k0 = Math.floor((o.z - ext) / this.cell), k1 = Math.floor((o.z + ext) / this.cell);
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const key = this.key(i, k); let l = this.map.get(key); if (!l) this.map.set(key, l = []); l.push(o);
    }
  }
  hits(p, r) {
    const q = p.clone(); this.resolve(q, r);
    return q.x !== p.x || q.z !== p.z;
  }
  resolve(p, r, lo = null, hi = HEIGHT) {
    const l = this.map.get(this.key(Math.floor(p.x / this.cell), Math.floor(p.z / this.cell)));
    if (!l) return;
    for (const o of l) {
      if (o.y1 !== undefined && (p.y + (lo ?? (o.f ? LOW : STEP)) > o.y1 || p.y + hi < o.y0)) continue; // fora da faixa de altura
      if (o.type === "obox") {
        const dx0 = p.x - o.x, dz0 = p.z - o.z;
        const u = dx0 * o.c + dz0 * o.s, v = -dx0 * o.s + dz0 * o.c;
        const cu = THREE.MathUtils.clamp(u, -o.hw, o.hw), cv = THREE.MathUtils.clamp(v, -o.hd, o.hd);
        let du = u - cu, dv = v - cv; const d = Math.hypot(du, dv);
        if (d >= r) continue;
        let nu, nv;
        if (d > 1e-6) { nu = cu + du / d * r; nv = cv + dv / d * r; }
        else { // dentro: sai pelo lado mais próximo
          const ex = [o.hw - u, u + o.hw, o.hd - v, v + o.hd], m = Math.min(...ex), j = ex.indexOf(m);
          nu = j === 0 ? o.hw + r : j === 1 ? -o.hw - r : u; nv = j === 2 ? o.hd + r : j === 3 ? -o.hd - r : v;
        }
        p.x = o.x + nu * o.c - nv * o.s; p.z = o.z + nu * o.s + nv * o.c;
        continue;
      }
      if (o.type === "circle") {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = r + o.r;
        if (d < m && d > 1e-6) { p.x = o.x + dx / d * m; p.z = o.z + dz / d * m; }
      } else {
        const cx = THREE.MathUtils.clamp(p.x, o.x - o.hw, o.x + o.hw), cz = THREE.MathUtils.clamp(p.z, o.z - o.hd, o.z + o.hd);
        const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
        if (d < r) {
          if (d > 1e-6) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
          else { // dentro da caixa: sai pelo lado mais próximo
            const ex = [o.x + o.hw - p.x, p.x - (o.x - o.hw), o.z + o.hd - p.z, p.z - (o.z - o.hd)];
            const m = Math.min(...ex), j = ex.indexOf(m);
            if (j === 0) p.x = o.x + o.hw + r; else if (j === 1) p.x = o.x - o.hw - r; else if (j === 2) p.z = o.z + o.hd + r; else p.z = o.z - o.hd - r;
          }
        }
      }
    }
  }
}

/* ---------------- consultas ---------------- */
const _ray = new THREE.Ray(), _seg = new THREE.Line3(), _box = new THREE.Box3(), _tp = new THREE.Vector3(), _cp = new THREE.Vector3();
const _n = new THREE.Vector3();
const OFFS = [[0, 0], [.16, 0], [-.16, 0], [0, .16], [0, -.16]];

/** maior piso caminhável sob (x,z) entre top e top-range. Retorna y ou null. */
export function supportAt(world, x, z, top, range = 30, wide = true) {
  let best = null;
  const list = wide ? OFFS : OFFS.slice(0, 1);
  for (const [ox, oz] of list) {
    _ray.origin.set(x + ox, top, z + oz); _ray.direction.set(0, -1, 0);
    const hits = world.bvh.raycast(_ray, THREE.DoubleSide);
    hits.sort((p, q) => p.distance - q.distance);
    for (const h of hits) {
      if (h.distance > range) continue;
      _n.copy(h.face.normal); // geometria já em coordenadas de mundo
      if (Math.abs(_n.y) < WALKABLE) continue;
      if (best === null || h.point.y > best) best = h.point.y;
      break; // hits vêm ordenados: o primeiro caminhável é o mais alto
    }
  }
  if (best === null) {
    // sem modelo abaixo: terreno
    const g = groundY(x, z);
    if (g <= top && top - g <= range) best = g;
  }
  return best;
}

/** cápsula do corpo (acima de STEP) livre em pos (pés)? */
function obsHit(world, pos, r) {
  return (world.obstacles && world.obstacles.hits(pos, r)) || (world.furn && world.furn.hits(pos, r));
}
function obsResolve(world, pos, r, lo = null, hi = HEIGHT) {
  if (world.obstacles) world.obstacles.resolve(pos, r, lo, hi);
  if (world.furn) world.furn.resolve(pos, r, lo, hi);
}
export function bodyFree(world, pos, r = RADIUS) {
  if (obsHit(world, pos, r)) return false;
  _seg.start.set(pos.x, pos.y + STEP + r, pos.z);
  _seg.end.set(pos.x, pos.y + HEIGHT - r, pos.z);
  _box.makeEmpty(); _box.expandByPoint(_seg.start); _box.expandByPoint(_seg.end);
  _box.min.addScalar(-r); _box.max.addScalar(r);
  return !world.bvh.shapecast({
    intersectsBounds: (bb) => bb.intersectsBox(_box),
    intersectsTriangle: (tri) => tri.closestPointToSegment(_seg, _tp, _cp) < r - 0.01,
  });
}

/** empurra a cápsula do corpo para fora das paredes. Retorna o empurrão vertical (teto). */
const _push = new THREE.Vector3(), _dir = new THREE.Vector3();
function pushOut(world, pos, a = STEP, b = HEIGHT, r = RADIUS) {
  _seg.start.set(pos.x, pos.y + a + r, pos.z);
  _seg.end.set(pos.x, pos.y + Math.max(a + r, b - r), pos.z);
  _box.makeEmpty(); _box.expandByPoint(_seg.start); _box.expandByPoint(_seg.end);
  _box.min.addScalar(-r); _box.max.addScalar(r);
  const s0 = _seg.start.clone();
  world.bvh.shapecast({
    intersectsBounds: (bb) => bb.intersectsBox(_box),
    intersectsTriangle: (tri) => {
      const d = tri.closestPointToSegment(_seg, _tp, _cp);
      if (d < r) {
        _dir.subVectors(_cp, _tp);
        if (_dir.lengthSq() < 1e-12) { tri.getNormal(_dir); }
        _dir.normalize();
        _seg.start.addScaledVector(_dir, r - d);
        _seg.end.addScaledVector(_dir, r - d);
      }
    },
  });
  _push.subVectors(_seg.start, s0);
  pos.x += _push.x; pos.z += _push.z;
  return _push.y;
}

/* ---------------- jogador ---------------- */
export function createPlayer(pos, yaw = 0) {
  return { pos: pos.clone(), vel: new THREE.Vector3(), onGround: true, facing: yaw, lastSafe: pos.clone(), airT: 0, speed: 0, visY: pos.y, landed: 0 };
}

/**
 * Avança a física.
 * input: { move: Vector3 (xz, |m|<=1, em coordenadas de mundo), run: bool, jump: bool }
 * world: { bvh, obstacles? }
 */
const _want = new THREE.Vector3(), _prev = new THREE.Vector3(), _hv = new THREE.Vector3();
export function stepPlayer(pl, input, dt, world) {
  const mag = Math.min(1, input.move.length());
  const maxSpeed = (input.run ? 5.6 : 2.2) * mag;
  _want.copy(input.move); if (mag > 1e-4) _want.multiplyScalar(maxSpeed / input.move.length()); else _want.set(0, 0, 0);
  if (mag > 1e-4) pl.facing = Math.atan2(input.move.x, input.move.z);

  if (input.jump && pl.onGround) { pl.vel.y = 5.4; pl.onGround = false; pl.airT = 0.0001; }

  const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / steps;
  for (let s = 0; s < steps; s++) {
    // aceleração horizontal suave (chão firme responde rápido, no ar pouco controle)
    const acc = pl.onGround ? 16 : 3;
    const k = 1 - Math.exp(-acc * h);
    pl.vel.x += (_want.x - pl.vel.x) * k;
    pl.vel.z += (_want.z - pl.vel.z) * k;
    if (!pl.onGround) pl.vel.y += GRAVITY * h;
    pl.vel.y = Math.max(pl.vel.y, -40);

    _prev.copy(pl.pos);
    pl.pos.x += pl.vel.x * h; pl.pos.z += pl.vel.z * h; pl.pos.y += pl.vel.y * h;

    // paredes (corpo acima do joelho)
    const upPush = pushOut(world, pl.pos);
    if (upPush < -1e-4 && pl.vel.y > 0) pl.vel.y = 0; // bateu a cabeça
    obsResolve(world, pl.pos, RADIUS);
    if (world.movers) pushMovers(world, pl, h);
    pl.pos.x = THREE.MathUtils.clamp(pl.pos.x, WORLD.minX, WORLD.maxX);
    pl.pos.z = THREE.MathUtils.clamp(pl.pos.z, WORLD.minZ, WORLD.maxZ);

    // piso: o mais alto até STEP acima dos pés
    const top = pl.pos.y + STEP + 0.02;
    const sup = supportAt(world, pl.pos.x, pl.pos.z, top, 60);
    const snap = pl.onGround && pl.vel.y <= 0 ? SNAP : 0.02;
    if (sup !== null && pl.vel.y <= 0 && pl.pos.y <= sup + snap) {
      if (!pl.onGround && pl.airT > .35) pl.landed = Math.min(1, pl.airT);
      pl.pos.y = sup; pl.vel.y = 0; pl.onGround = true; pl.airT = 0;
    } else {
      pl.onGround = false; pl.airT += h;
    }
    // subiu um degrau mas a cápsula ficou presa (ex.: forro baixo): volta
    if (pl.onGround && pl.pos.y > _prev.y + 0.01 && !bodyFree(world, pl.pos)) { pl.pos.copy(_prev); pl.vel.x = pl.vel.z = 0; }
  }
  _hv.set(pl.vel.x, 0, pl.vel.z);
  pl.speed = _hv.length();
  if (pl.onGround && bodyFree(world, pl.pos)) pl.lastSafe.copy(pl.pos);
  // suavização visual dos degraus (a física sobe em "dentes", o corpo sobe liso)
  const dy = pl.pos.y - pl.visY;
  if (!pl.onGround || Math.abs(dy) > 1.2) pl.visY = pl.pos.y;
  else pl.visY += dy * (1 - Math.exp(-dt * 18));
  let fell = false;
  if (pl.pos.y < -40) { pl.pos.copy(pl.lastSafe); pl.pos.y += .5; pl.vel.set(0, 0, 0); pl.visY = pl.pos.y; fell = true; }
  return { fell };
}

/** posição livre e apoiada mais próxima de v (busca em espiral), no mesmo nível. */
export function findSpot(world, v, maxR = 4, dy = 1.3) {
  const test = new THREE.Vector3();
  for (let r = 0; r <= maxR; r += 0.2) {
    const n = Math.max(1, Math.round(r * 2 * Math.PI / 0.25));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
      const y = supportAt(world, x, z, v.y + dy, dy * 2);
      if (y === null || Math.abs(y - v.y) > dy) continue;
      test.set(x, y, z);
      if (bodyFree(world, test, RADIUS + 0.08)) return test.clone();
    }
  }
  return null;
}

/* ---------------- objetos empurráveis (cadeiras) ---------------- */
// cada um: { x,y,z, r (raio), h (altura), vx,vz, rot, w (giro), awake, blocked }
export function createMovers(list) {
  return list.map((m) => ({ ...m, vx: 0, vz: 0, rot: 0, w: 0, awake: false, blocked: false }));
}
function pushMovers(world, pl, h) {
  for (const m of world.movers) {
    if (Math.abs(m.y - pl.pos.y) > 0.6) continue;
    const dx = m.x - pl.pos.x, dz = m.z - pl.pos.z, d = Math.hypot(dx, dz), R = RADIUS + m.r;
    if (d >= R || d < 1e-6) continue;
    const nx = dx / d, nz = dz / d, pen = R - d;
    const share = m.blocked ? 1 : 0.3; // presa na parede: o jogador para; solta: a cadeira cede
    pl.pos.x -= nx * pen * share; pl.pos.z -= nz * pen * share;
    m.x += nx * pen * (1 - share); m.z += nz * pen * (1 - share);
    const vn = pl.vel.x * nx + pl.vel.z * nz, cv = m.vx * nx + m.vz * nz;
    if (vn > cv) { m.vx += nx * (vn * 1.05 - cv); m.vz += nz * (vn * 1.05 - cv); }
    const vt = -pl.vel.x * nz + pl.vel.z * nx;     // empurrão de raspão gira a cadeira
    m.w = THREE.MathUtils.clamp(m.w + vt * h * 3, -2.5, 2.5);
    pl.vel.x *= 0.99; pl.vel.z *= 0.99;            // resistência (cadeira tem peso)
    m.awake = true;
  }
}
const _mp = new THREE.Vector3();
export function stepMovers(world, dt) {
  if (!world.movers) return;
  for (const m of world.movers) {
    if (!m.awake) continue;
    const k = Math.exp(-dt * 4.5);
    m.vx *= k; m.vz *= k; m.w *= Math.exp(-dt * 3.5);
    const ox = m.x, oz = m.z;
    m.x += m.vx * dt; m.z += m.vz * dt; m.rot += m.w * dt;
    _mp.set(m.x, m.y, m.z);
    pushOut(world, _mp, 0.18, Math.min(0.95, m.h), m.r * 0.85);   // paredes do modelo
    obsResolve(world, _mp, m.r * 0.85, 0.12, 0.6);                // móveis fixos (o encosto passa sob tampos)
    for (const o of world.movers) {                               // outras cadeiras
      if (o === m || Math.abs(o.y - m.y) > 0.5) continue;
      const dx = o.x - _mp.x, dz = o.z - _mp.z, d = Math.hypot(dx, dz), R = (o.r + m.r) * 0.8;
      if (d >= R || d < 1e-6) continue;
      const p = (R - d) / 2, nx = dx / d, nz = dz / d;
      _mp.x -= nx * p; _mp.z -= nz * p; o.x += nx * p; o.z += nz * p; o.awake = true;
      const rv = (m.vx - o.vx) * nx + (m.vz - o.vz) * nz;
      if (rv > 0) { m.vx -= nx * rv * 0.5; m.vz -= nz * rv * 0.5; o.vx += nx * rv * 0.5; o.vz += nz * rv * 0.5; }
    }
    const corr = Math.hypot(_mp.x - m.x, _mp.z - m.z);
    m.blocked = corr > 0.002;
    if (m.blocked) m.w *= 0.6; // encostada: para de girar
    if (m.blocked) { // bateu: perde a velocidade contra o obstáculo
      const nx = (_mp.x - m.x) / corr, nz = (_mp.z - m.z) / corr, vn = m.vx * nx + m.vz * nz;
      if (vn < 0) { m.vx -= nx * vn; m.vz -= nz * vn; }
    }
    m.x = _mp.x; m.z = _mp.z;
    // continua apoiada no mesmo piso? (não despenca escada abaixo)
    const sup = supportAt(world, m.x, m.z, m.y + 0.3, 0.6, false);
    if (sup === null || Math.abs(sup - m.y) > 0.08) { m.x = ox; m.z = oz; m.vx = m.vz = 0; m.blocked = true; }
    if (Math.hypot(m.vx, m.vz) < 0.02 && Math.abs(m.w) < 0.02) { m.vx = m.vz = m.w = 0; m.awake = false; m.blocked = false; }
  }
}
