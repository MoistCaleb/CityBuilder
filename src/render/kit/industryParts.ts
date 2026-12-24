// Parts for the wood-and-iron buildings (kit/industry.ts), in the kit's look. Generic ones (rough lumps and mounds,
// logs with pale cut ends, cordwood stacks, a lean-to thatch, ladders, sacks, heaps) could move into kit.ts later.
import * as THREE from 'three';
import { KIT, Kit, std } from '../kit';
import { withSnow } from '../world';

// ------------------------------------------------------------------ palette (wood & iron)
export const IND = {
  ore: [0x8c4b2b, 0x9e5c32, 0x74402a].map((c) => std(c, 1, false, 0.14)), // bog iron: rusty lumps (dug fresh: snow doesn't hide them)
  spoil: std(0x5f4b37, 1, true, 0.16), // dug earth
  mud: std(0x33281e, 1, false, 0.12), // wet pit floor: never white, so a pit reads in winter
  turf: std(0x55603a, 1, true, 0.18),
  charred: std(0x2e2824, 1, true, 0.16),
  clampEarth: std(0x4b3f33, 1, true, 0.18), // the clamp's covering: sooty earth
  coal: std(0x1e1c1b, 0.9, false, 0.25),
  clay: std(0xa26e4a, 0.95, true, 0.09),
  clayDark: std(0x7a4f34, 0.95, true, 0.08),
  slag: std(0x2f2b2d, 0.7, false, 0.25),
  rock: [0x7d776d, 0x8b857a, 0x6c675f].map((c) => std(c, 1, true, 0.12)),
  silver: std(0xc4c8cd, 0.5, false, 0.1),
  iron: std(0x36383c, 0.6, false, 0.05),
  rust: std(0x6a3b24, 0.8, false, 0.08),
  leather: std(0x7a5234, 0.9, false, 0.06),
  sack: std(0xb49c73, 1, true, 0.08),
  hole: std(0x0e0c0b, 1, false, 0),
  reed: std(0x6f7a3c, 1, true, 0.15),
  chips: std(0xc9a670, 1, false, 0.1),
};

/** Standing water in a pit: a little shine, rust-brown from the ore; a skim of snow and ice in winter. */
export const bogWater = withSnow(new THREE.MeshStandardMaterial({ color: 0x4a4031, roughness: 0.2, metalness: 0.15, flatShading: true }), 0, { cover: 0.55 });
/** Water in a quench tub or trough. */
export const tubWater = new THREE.MeshStandardMaterial({ color: 0x3c4446, roughness: 0.15, metalness: 0.2 });

/** Glowing coals: each building gets its own so its fire can flare and die on its own. */
export function glowMat(color = 0xff6a1a) {
  return new THREE.MeshStandardMaterial({ color: 0x2a1408, emissive: color, emissiveIntensity: 0, roughness: 1, flatShading: true });
}

// ------------------------------------------------------------------ shaping
const hash = (x: number, y: number, z: number, s: number) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 13.37) * 43758.5453; return h - Math.floor(h); };
/**
 * Pushes every vertex a little by a hash of where it is (so shared corners move together), for a hand-made look.
 * Vertices on the ground (y ≤ 0) stay on it.
 */
export function roughen(g: THREE.BufferGeometry, amt: number, seed: number, yAmt = amt) {
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const kx = Math.round(x * 500) / 500, ky = Math.round(y * 500) / 500, kz = Math.round(z * 500) / 500;
    const dx = (hash(kx, ky, kz, seed) - 0.5) * 2 * amt, dz = (hash(kz, kx, ky, seed + 7) - 0.5) * 2 * amt;
    const dy = y <= 0.001 ? 0 : (hash(ky, kz, kx, seed + 3) - 0.5) * 2 * yAmt;
    p.setXYZ(i, x + dx, y + dy, z + dz);
  }
  g.computeVertexNormals();
  return g;
}

/** A rough lump (a stone, a lump of ore or slag), r across, squashed by sy. */
export function lump(k: Kit, mat: THREE.Material, r: number, x: number, y: number, z: number, seed: number, sy = 0.75, ry = 0) {
  const g = roughen(new THREE.IcosahedronGeometry(r, 0), r * 0.28, seed);
  g.scale(1, sy, 1); if (ry) g.rotateY(ry);
  k.add(mat, g.translate(x, y, z), 0.9 + hash(x, y, z, seed) * 0.2);
}

/** A low rounded mound (a heap, a clamp, a hill): a half-sphere rx × h × rz, roughened. */
export function mound(k: Kit, mat: THREE.Material, rx: number, h: number, rz: number, x: number, z: number, seed: number, rough = 0.1, seg = 12, rings = 5, y = 0, ry = 0) {
  const g = new THREE.SphereGeometry(1, seg, rings, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(rx, h, rz);
  roughen(g, rough * Math.min(rx, rz), seed, rough * h);
  if (ry) g.rotateY(ry);
  k.add(mat, g.translate(x, y, z));
}

/** A heap of lumps: a mound of `mats` with lumps strewn over it, so it reads as loose stuff, not a dome. */
export function heap(k: Kit, mats: THREE.Material[], x: number, z: number, r: number, h: number, seed: number, n = 9) {
  const rr0 = r * 0.82, h0 = h * 0.78;
  mound(k, mats[0], rr0, h0, rr0 * 0.9, x, z, seed, 0.1, 10, 4);
  const m = Math.round(n * 1.6);
  for (let i = 0; i < m; i++) {
    const a = i * 2.4 + seed, f = Math.sqrt(((i * 0.618 + seed * 0.13) % 1)) * 1.05; // spread evenly over the heap
    const lx = x + Math.cos(a) * rr0 * f, lz = z + Math.sin(a) * rr0 * 0.9 * f;
    const top = h0 * Math.sqrt(Math.max(0, 1 - f * f));
    lump(k, mats[i % mats.length], 0.1 + 0.11 * ((i * 0.61) % 1), lx, top + 0.02, lz, seed + i, 0.7, a);
  }
}

// ------------------------------------------------------------------ wood
/** A log of `len` with bark and pale cut ends, lying along x turned ry about the vertical, its centre at (x, y, z). */
export function log(k: Kit, x: number, y: number, z: number, len: number, r: number, ry = 0, seg = 7, shade = 1, bark: THREE.Material = KIT.log) {
  const g = new THREE.CylinderGeometry(r, r * 1.04, len, seg);
  g.rotateZ(Math.PI / 2); g.rotateY(ry); g.translate(x, y, z);
  k.add(bark, g, shade);
  for (const s of [-1, 1]) {
    const e = new THREE.CircleGeometry(r * 0.9, seg);
    e.rotateY(s * Math.PI / 2); e.translate(s * (len / 2 + 0.006), 0, 0); e.rotateY(ry); e.translate(x, y, z);
    k.add(KIT.logEnd, e, 0.9 + hash(x, y, z + s, 3) * 0.2);
  }
}

/** A stack of split cordwood, w wide × h high × depth, its cut ends facing +z (face 1) or −z (face −1). */
export function cordwood(k: Kit, cx: number, cz: number, w: number, h: number, depth: number, face = 1, y0 = 0) {
  k.box(KIT.log, w, h, depth, cx, y0 + h / 2, cz);
  const r = 0.1, step = 0.205, dy = 0.18;
  const rows = Math.floor(h / dy);
  for (let row = 0; row < rows; row++) {
    const y = y0 + 0.1 + row * dy;
    for (let x = -w / 2 + r + (row % 2 ? step / 2 : 0); x <= w / 2 - r + 0.001; x += step) {
      const e = new THREE.CircleGeometry(r * (0.82 + hash(x, y, cz, 1) * 0.3), 6);
      e.rotateZ(hash(x, y, 2, 9) * 3);
      if (face < 0) e.rotateY(Math.PI);
      k.add(KIT.logEnd, e.translate(cx + x, y, cz + face * (depth / 2 + 0.01)), 0.78 + hash(y, x, cz, 4) * 0.35);
    }
  }
  // A few billets lying loose on top, so the stack doesn't end in a flat lid.
  for (let i = 0; i < Math.round(w / 0.5); i++) {
    const x = cx - w / 2 + 0.25 + i * 0.5 + (hash(i, cz, 1, 5) - 0.5) * 0.1;
    k.cyl(KIT.log, 0.09, 0.09, depth * 0.85, x, y0 + h + 0.07, cz, 6, Math.PI / 2);
  }
}

/** A post from the ground up to h, slightly rough. */
export function post(k: Kit, x: number, z: number, h: number, t = 0.17, mat: THREE.Material = KIT.timber) {
  k.box(mat, t, h, t, x, h / 2, z);
}

/**
 * A lean-to thatch roof along x from x0 to x1: high edge along z = zHi at height yHi, sloping down to z = zLo at yLo,
 * laid in courses like the kit's thatch, with a bound roll along the high edge.
 */
export function leanTo(k: Kit, straw: THREE.Material, x0: number, x1: number, zHi: number, yHi: number, zLo: number, yLo: number, over = 0.35, courses = 3) {
  const s = Math.sign(zLo - zHi), run = Math.abs(zLo - zHi), drop = yHi - yLo;
  const ang = Math.atan2(drop, run), len = Math.hypot(run, drop) + over, cl = len / courses, t = 0.28;
  const w = x1 - x0, cx = (x0 + x1) / 2;
  for (let i = 0; i < courses; i++) {
    const u = (i + 0.5) * cl - 0.08, lift = t / 2 + 0.07 * i;
    const g = new THREE.BoxGeometry(w + i * 0.04, t, cl + 0.2, Math.max(6, Math.round(w * 4)), 1, 1);
    g.rotateX(s * ang).translate(cx, yHi - u * Math.sin(ang) + lift * Math.cos(ang), zHi + s * u * Math.cos(ang) + s * lift * Math.sin(ang));
    k.add(straw, g, i % 2 ? 0.9 : 1.03);
  }
  k.box(KIT.thatchDark, w + 0.1, 0.3, 0.42, cx, yHi + t * 0.7, zHi - s * 0.02, 0, Math.PI / 4);
}

/** A plank wall along x (vertical boards, a shade apart), from x0 to x1 at z, h high. */
export function planks(k: Kit, x0: number, x1: number, z: number, h: number, y0 = 0, mat: THREE.Material = KIT.timberLight) {
  const n = Math.max(1, Math.round((x1 - x0) / 0.28)), bw = (x1 - x0) / n;
  for (let i = 0; i < n; i++) k.add(mat, new THREE.BoxGeometry(bw - 0.015, h, 0.07).translate(x0 + bw * (i + 0.5), y0 + h / 2, z), 0.85 + hash(i, z, h, 2) * 0.3);
}

/** A ladder leaning from a (foot) to b (top). */
export function ladder(k: Kit, a: [number, number, number], b: [number, number, number], wid = 0.45) {
  const dir = new THREE.Vector3(b[0] - a[0], 0, b[2] - a[2]).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(wid / 2);
  for (const s of [-1, 1]) k.beam(KIT.timberLight, [a[0] + side.x * s, a[1], a[2] + side.z * s], [b[0] + side.x * s, b[1], b[2] + side.z * s], 0.06);
  const n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.32);
  for (let i = 1; i <= n; i++) {
    const f = i / (n + 1), p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
    k.beam(KIT.timberLight, [p[0] - side.x, p[1], p[2] - side.z], [p[0] + side.x, p[1], p[2] + side.z], 0.045);
  }
}

/** A long-handled tool leaning or stuck in the ground: a handle from a to b, with a blade at a (spade) or none. */
export function tool(k: Kit, a: [number, number, number], b: [number, number, number], head: 'spade' | 'rake' | 'pick' | 'none' = 'spade') {
  k.beam(KIT.timberLight, a, b, 0.05);
  const ang = Math.atan2(b[0] - a[0], b[2] - a[2]);
  if (head === 'spade') k.add(IND.iron, new THREE.BoxGeometry(0.26, 0.32, 0.03).rotateY(ang).translate(a[0], a[1] + 0.05, a[2]));
  if (head === 'rake') k.add(KIT.timber, new THREE.BoxGeometry(0.6, 0.06, 0.06).rotateY(ang).translate(a[0], a[1], a[2]));
  if (head === 'pick') k.add(IND.iron, new THREE.BoxGeometry(0.6, 0.06, 0.07).rotateY(ang).translate(a[0], a[1], a[2]));
}

/** A filled sack, sitting or lying. */
export function sack(k: Kit, x: number, z: number, ry = 0, mat: THREE.Material = IND.sack, s = 1) {
  const g = new THREE.IcosahedronGeometry(0.3 * s, 1);
  g.scale(0.85, 1.15, 0.7).rotateY(ry);
  roughen(g, 0.03, x * 7 + z, 0.03);
  k.add(mat, g.translate(x, 0.3 * s, z));
  k.box(mat, 0.14 * s, 0.1 * s, 0.14 * s, x, 0.66 * s, z, ry); // the tied neck
}

/** A wicker basket (a tapered tub) of something, its top at h. */
export function basket(k: Kit, x: number, z: number, fill: THREE.Material, r = 0.28, h = 0.4) {
  k.cyl(KIT.timberLight, r, r * 0.8, h, x, h / 2, z, 8);
  k.cyl(fill, r * 0.9, r * 0.9, 0.06, x, h - 0.01, z, 8);
}

/** A wheelbarrow with something in it, its wheel to +z turned ry. */
export function barrow(k: Kit, x: number, z: number, ry: number, fill: THREE.Material[]) {
  const sub = new Kit();
  sub.box(KIT.timberLight, 0.6, 0.28, 0.75, 0, 0.42, 0);
  for (const s of [-1, 1]) { sub.beam(KIT.timber, [s * 0.25, 0.3, 0.55], [s * 0.3, 0.45, -0.85], 0.06); sub.beam(KIT.timber, [s * 0.22, 0.3, -0.25], [s * 0.22, 0, -0.3], 0.05); }
  sub.cyl(KIT.timber, 0.2, 0.2, 0.08, 0, 0.2, 0.55, 8, 0, Math.PI / 2);
  for (let i = 0; i < 4; i++) lump(sub, fill[i % fill.length], 0.13, -0.12 + (i % 2) * 0.24, 0.6, -0.15 + Math.floor(i / 2) * 0.28, i + x);
  transplant(sub, k, ry, x, 0, z);
}

/** Moves every part of `from` into `to`, turned ry and moved (x, y, z). (A Kit has no public way to do this.) */
export function transplant(from: Kit, to: Kit, ry: number, x: number, y: number, z: number) {
  const parts = (from as unknown as { parts: Map<THREE.Material, THREE.BufferGeometry[]> }).parts;
  for (const [m, geos] of parts) for (const g of geos) {
    g.rotateY(ry).translate(x, y, z);
    to.add(m, g, 1);
  }
  parts.clear();
}

/** A quench tub or water trough: a short barrel with water near its brim. */
export function tub(k: Kit, x: number, z: number, r = 0.38, h = 0.55) {
  k.cyl(KIT.timberLight, r, r * 0.92, h, x, h / 2, z, 10);
  for (const y of [0.1, h - 0.08]) k.cyl(KIT.timber, r + 0.015, r + 0.015, 0.05, x, y, z, 10);
  k.add(tubWater, new THREE.CircleGeometry(r * 0.9, 10).rotateX(-Math.PI / 2).translate(x, h - 0.06, z));
}

/** A tuft of reeds or rushes. */
export function reeds(k: Kit, x: number, z: number, seed: number, n = 5) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.1 + seed, h = 0.45 + hash(i, seed, 1, 2) * 0.4;
    const g = new THREE.ConeGeometry(0.035, h, 3);
    g.rotateZ(Math.cos(a) * 0.25).rotateX(Math.sin(a) * 0.25);
    k.add(IND.reed, g.translate(x + Math.cos(a) * 0.12, h / 2, z + Math.sin(a) * 0.12), 0.85 + hash(i, seed, 2, 3) * 0.3);
  }
}

// ------------------------------------------------------------------ smoke
export interface Smoke { puffs: THREE.Mesh[]; x: number; y: number; z: number; rise: number; size: number; rate: number; drift: number; alpha: number }
/** Puffs of smoke rising from (x, y, z) into `into`, hidden until `drawSmoke` shows them. */
export function makeSmoke(into: THREE.Object3D, mat: THREE.Material, x: number, y: number, z: number, o: Partial<Smoke> = {}, n = 4): Smoke {
  const puffs: THREE.Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 1), mat.clone());
    s.position.set(x, y, z); s.visible = false; into.add(s); puffs.push(s);
  }
  return { puffs, x, y, z, rise: 3.2, size: 1, rate: 0.3, drift: 0.6, alpha: 0.5, ...o };
}
/** Moves the puffs up and out, fading; `on` says whether anything is burning (0 = out, 1 = full). */
export function drawSmoke(s: Smoke, t: number, on: number) {
  const n = s.puffs.length;
  for (let i = 0; i < n; i++) {
    const m = s.puffs[i], p = (t * s.rate + i / n) % 1;
    m.visible = on > 0.02;
    if (!m.visible) continue;
    m.position.set(s.x + p * s.drift + Math.sin(t * 0.7 + i) * 0.12, s.y + p * s.rise, s.z + p * s.drift * 0.4);
    m.scale.setScalar(s.size * (0.35 + p * 0.95));
    (m.material as THREE.MeshStandardMaterial).opacity = s.alpha * on * (1 - p) * Math.min(1, p * 6);
  }
}

// ------------------------------------------------------------------ shelter
const nsCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();
/** The same kit colour, but never snowed on: for floors and things under a roof. */
export function ns(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let m = nsCache.get(mat);
  if (!m) { m = std(mat.color.getHex(), mat.roughness, false, (mat.userData.jitter as number) ?? 0.05); nsCache.set(mat, m); }
  return m;
}

/**
 * The kit's layered thatch slopes and ridge, ridge along x, without the gable ends (for a building with an open
 * gable, like a forge). Returns the ridge height.
 */
export function thatchSlopes(k: Kit, straw: THREE.Material, w: number, d: number, top: number, rise: number, eave = 0.45, over = 0.3) {
  const t = 0.32, span = d / 2 + eave, ang = Math.atan2(rise, d / 2), len = span / Math.cos(ang) + 0.12, run = w + over * 2;
  const COURSES = 4, cl = len / COURSES;
  for (const s of [-1, 1]) for (let i = 0; i < COURSES; i++) {
    const u = (i + 0.5) * cl, lift = t / 2 + 0.075 * i;
    const g = new THREE.BoxGeometry(run + i * 0.04, t, cl + 0.22, Math.max(8, Math.round(run * 5)), 1, 1);
    g.rotateX(s * ang).translate(0, top + rise - u * Math.sin(ang) + lift * Math.cos(ang), s * u * Math.cos(ang) + s * lift * Math.sin(ang));
    k.add(straw, g, i % 2 ? 0.9 : 1.03);
  }
  k.box(KIT.thatchDark, run + 0.1, 0.34, 0.5, 0, top + rise + t * 0.55, 0, 0, Math.PI / 4);
  return top + rise;
}
