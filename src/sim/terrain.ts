// The lie of the land: the river, its ford and footbridge, and the height of the ground. Pure and deterministic
// (no DOM, no randomness), so the sim (what can be built, where people can walk) and the renderer (the hills and the
// water) agree. The town square (|x|, |z| ≤ 82) is flat at y = 0 except where the river runs through it.
//
// The river comes down out of the north-west hills, runs along the north side of the town (inside the buildable
// square: the land across it is reached by a ford and a footbridge), leaves through the north-east corner and turns
// south, where the old road east crosses it on a bridge beyond the Eastmere signpost.
import { MAP_HALF } from './data';

// ---------------------------------------------------------------- noise (shared with the renderer)
function hash(i: number, j: number, seed: number) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise in [0, 1]. */
export function noise2(x: number, z: number, seed = 0) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j, seed), b = hash(i + 1, j, seed), c = hash(i, j + 1, seed), d = hash(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Three octaves of value noise, in [0, 1]. */
export function fbm(x: number, z: number, seed = 0) {
  return (noise2(x, z, seed) * 0.57 + noise2(x * 2.03, z * 2.03, seed + 7) * 0.29 + noise2(x * 4.1, z * 4.1, seed + 13) * 0.14);
}
export const smoothstep = (e0: number, e1: number, x: number) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- the river
/** Control points, upstream to downstream (a Catmull-Rom spline runs through them). */
const CTRL: [number, number][] = [
  [-420, -250], [-330, -205], [-250, -155], [-190, -118], [-140, -95], [-102, -80], [-74, -69], [-50, -60], [-30, -57],
  [-10, -63], [12, -71], [34, -70], [54, -61], [72, -53], [90, -41], [103, -22], [107, 0], [104, 22], [109, 48],
  [128, 90], [165, 150], [220, 225], [290, 310],
];
/** Water level in the town (the ground is at 0). */
export const RIVER_LEVEL = -0.32;
const STEP = 1.5;
const RX: number[] = [], RZ: number[] = [], RS: number[] = [];
{
  const P = CTRL;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / STEP));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      RX.push(f(p0[0], p1[0], p2[0], p3[0])); RZ.push(f(p0[1], p1[1], p2[1], p3[1]));
    }
  }
  const last = P[P.length - 1]; RX.push(last[0]); RZ.push(last[1]);
  let s = 0;
  for (let i = 0; i < RX.length; i++) { if (i) s += Math.hypot(RX[i] - RX[i - 1], RZ[i] - RZ[i - 1]); RS.push(s); }
}
/** Arc length where the river enters the town square (above it the valley climbs into the hills) and where it leaves. */
const S_IN = RS[RX.findIndex((x) => x > -MAP_HALF - 12)];
const S_OUT = RS[RX.findIndex((x, i) => x > MAP_HALF + 12 && i > 0)];
/** Half the river's width at arc length s: a beck in the hills, a small river by the town, wider downstream. */
export function riverHalfWidth(s: number) {
  const up = smoothstep(S_IN - 260, S_IN, s), down = smoothstep(S_OUT, S_OUT + 200, s);
  return 1.6 + 1.6 * up + 1.1 * down + 0.35 * Math.sin(s * 0.045) + 0.2 * Math.sin(s * 0.13 + 1);
}
/** The water level at arc length s: flat by the town, climbing upstream, falling gently downstream. */
export function riverLevel(s: number) {
  return RIVER_LEVEL + Math.max(0, S_IN - s) * 0.045 - Math.max(0, s - S_OUT) * 0.004;
}
/** The river's sampled centre line, for drawing it. */
export const RIVER = { x: RX as readonly number[], z: RZ as readonly number[], s: RS as readonly number[] };

// Segments bucketed on a coarse grid so a lookup only looks at the river nearby.
const B = 40, buckets = new Map<number, number[]>();
const bkey = (i: number, j: number) => (i + 512) * 1024 + (j + 512);
for (let k = 0; k + 1 < RX.length; k++) {
  const i0 = Math.floor((Math.min(RX[k], RX[k + 1]) - 1) / B), i1 = Math.floor((Math.max(RX[k], RX[k + 1]) + 1) / B);
  const j0 = Math.floor((Math.min(RZ[k], RZ[k + 1]) - 1) / B), j1 = Math.floor((Math.max(RZ[k], RZ[k + 1]) + 1) / B);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = bkey(i, j); let l = buckets.get(key); if (!l) buckets.set(key, (l = [])); l.push(k); }
}
export interface RiverHit { dist: number; s: number; hw: number; level: number; /** distance past the water's edge (negative: in the water) */ bank: number; tx: number; tz: number }
const FAR: RiverHit = { dist: Infinity, s: 0, hw: 0, level: RIVER_LEVEL, bank: Infinity, tx: 1, tz: 0 };
/** The nearest point of the river's centre line (exact within ~40 m; beyond that, "far"). */
export function riverAt(x: number, z: number): RiverHit {
  const bi = Math.floor(x / B), bj = Math.floor(z / B);
  let best = Infinity, bs = 0, btx = 1, btz = 0;
  for (let i = bi - 1; i <= bi + 1; i++) for (let j = bj - 1; j <= bj + 1; j++) {
    const l = buckets.get(bkey(i, j));
    if (!l) continue;
    for (const k of l) {
      const ax = RX[k], az = RZ[k], dx = RX[k + 1] - ax, dz = RZ[k + 1] - az, l2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      const px = ax + dx * t - x, pz = az + dz * t - z, d2 = px * px + pz * pz;
      if (d2 < best) { best = d2; bs = RS[k] + (RS[k + 1] - RS[k]) * t; const len = Math.sqrt(l2); btx = dx / len; btz = dz / len; }
    }
  }
  if (best === Infinity) return FAR;
  const dist = Math.sqrt(best), hw = riverHalfWidth(bs);
  return { dist, s: bs, hw, level: riverLevel(bs), bank: dist - hw, tx: btx, tz: btz };
}
/** Where on the river (centre, tangent, arc length) is nearest to (x, z)? */
function riverPoint(x: number, z: number) {
  let best = Infinity, k0 = 0;
  for (let k = 0; k < RX.length; k++) { const d = (RX[k] - x) ** 2 + (RZ[k] - z) ** 2; if (d < best) { best = d; k0 = k; } }
  const k1 = Math.min(RX.length - 1, k0 + 1), ka = Math.max(0, k0 - 1);
  const dx = RX[k1] - RX[ka], dz = RZ[k1] - RZ[ka], l = Math.hypot(dx, dz);
  return { x: RX[k0], z: RZ[k0], s: RS[k0], tx: dx / l, tz: dz / l, hw: riverHalfWidth(RS[k0]), level: riverLevel(RS[k0]) };
}
export type Crossing = ReturnType<typeof riverPoint> & { kind: 'ford' | 'bridge' | 'road'; half: number };
/** Ways across: a gravel ford west of the town, a timber footbridge to the north, and the road east's bridge. */
export const CROSSINGS: Crossing[] = [
  { ...riverPoint(-30, -57), kind: 'ford', half: 2.6 },
  { ...riverPoint(40, -68), kind: 'bridge', half: 1.1 },
  { ...riverPoint(107, -4), kind: 'road', half: 2.2 },
];

/** Is (x, z) in the river (or so close to its edge that nothing can stand there)? Fords and bridges count as water. */
export function isWater(x: number, z: number, margin = 0) {
  return riverAt(x, z).bank < margin;
}
/** 0 dry land; 1 water (nobody walks or builds there); 2 a ford (walkable, slowly); 3 a bridge (walkable);
 *  4 the bank (walkable, but too close to the water to build on). */
export function waterCode(x: number, z: number): number {
  const r = riverAt(x, z);
  if (r.bank >= BANK_MARGIN) return 0;
  for (const c of CROSSINGS) if (Math.abs(r.s - c.s) < c.half && r.dist < r.hw + BANK_MARGIN + 1) return c.kind === 'ford' ? 2 : 3;
  return r.bank < 0 ? 1 : 4;
}
/** Nothing is built within this far of the water's edge (the bank). */
export const BANK_MARGIN = 1.1;

let mask: Uint8Array | null = null;
/** waterCode for every 1 m cell of the sim grid (row-major, (2·MAP_HALF)², cell centres at i − MAP_HALF + 0.5). */
export function waterMask(): Uint8Array {
  if (mask) return mask;
  const N = MAP_HALF * 2;
  mask = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) mask[j * N + i] = waterCode(i - MAP_HALF + 0.5, j - MAP_HALF + 0.5);
  return mask;
}

// ---------------------------------------------------------------- the road east, beyond the signpost
/** Where the old road goes on past the end of the town's road (drawn only; the sim's road ends at the map edge). */
export const ROAD_ON: [number, number][] = [[77, -3], [92, -3.6], [107, -4], [122, -6.5], [146, -11], [178, -14], [215, -22], [258, -27], [310, -36], [380, -44]];
function roadDist(x: number, z: number) {
  let best = Infinity, px = 0, pz = 0;
  for (let k = 0; k + 1 < ROAD_ON.length; k++) {
    const [ax, az] = ROAD_ON[k], [bx, bz] = ROAD_ON[k + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    const qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
    if (d < best) { best = d; px = qx; pz = qz; }
  }
  return { d: best, px, pz };
}

// ---------------------------------------------------------------- height
/** How far outside the flat town square (0 inside it); a rounded square, so the corners blend too. */
function outside(x: number, z: number) {
  const ax = Math.abs(x), az = Math.abs(z);
  return Math.max(0, Math.pow(ax ** 6 + az ** 6, 1 / 6) - 84);
}
/** The hills, before the river and road shape them. */
function hills(x: number, z: number) {
  const e = outside(x, z);
  if (e <= 0) return 0;
  const m = smoothstep(0, 75, e);
  const r = Math.hypot(x, z);
  const rolling = m * (fbm(x * 0.011, z * 0.011, 1) * 17 + fbm(x * 0.035, z * 0.035, 2) * 4 - 2.5);
  const ridge = smoothstep(150, 330, r) * (14 + 48 * fbm(x * 0.0055 + 3, z * 0.0055, 3));
  return Math.max(0, rolling) * smoothstep(0, 14, e) + ridge;
}
/** Ground height at (x, z), before the river: the hills, levelled across the road east. */
function land(x: number, z: number) {
  let h = hills(x, z);
  if (x > 60) {
    const r = roadDist(x, z);
    if (r.d < 14) h += (hills(r.px, r.pz) * 0.9 - h) * smoothstep(14, 3, r.d);
  }
  return h;
}
/** Ground height at (x, z): flat (0) in the town square except for the river's bed and banks. */
export function groundHeight(x: number, z: number) {
  const base = land(x, z);
  const r = riverAt(x, z);
  if (r.dist === Infinity) return base;
  const m = smoothstep(0, 75, outside(x, z));
  const bankW = 1.5 + m * 26; // a narrow bank by the town, a broad valley floor in the hills
  if (r.bank >= bankW) return base;
  const shore = r.level - 0.05;
  if (r.bank < 0) return shore - 0.85 * smoothstep(0, r.hw * 0.8, -r.bank);
  const lo = Math.min(base, shore);
  return lo + (base - lo) * smoothstep(0, bankW, r.bank);
}

/** Does a footprint (centre, unrotated size w × d, rot in quarter turns) touch the river or its bank? A little
 *  stricter than the sim's grid test, so a placement the UI shows as fine is never refused. */
export function footOnWater(cx: number, cz: number, w: number, d: number, rot: number) {
  const m = waterMask(), N = MAP_HALF * 2;
  const a = (rot * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), hw = w / 2 + 0.6, hd = d / 2 + 0.6;
  if (riverAt(cx, cz).dist > Math.hypot(hw, hd) + 12) return false;
  for (let u = -hw; u <= hw + 1e-6; u += 0.5) for (let v = -hd; v <= hd + 1e-6; v += 0.5) {
    const x = cx + u * c + v * s, z = cz - u * s + v * c;
    const i = Math.floor(x + MAP_HALF), j = Math.floor(z + MAP_HALF);
    if (i >= 0 && j >= 0 && i < N && j < N && m[j * N + i]) return true;
  }
  return false;
}
