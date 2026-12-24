// Parts for the food and store buildings (kit/food.ts) that the shared kit (kit.ts) doesn't have yet: a Kit that can
// build parts under a transform (turned, moved, mirrored), a cheaper layered thatch roof, a hipped / pyramid thatch
// roof, weatherboarding, staddle stones, sacks, crates, barrels and a ladder. All of them are generic: they could move
// into kit.ts when other buildings want them.
import * as THREE from 'three';
import { KIT, Kit, std } from '../kit';

// ------------------------------------------------------------------ extra palette
export const FOOD = {
  sack: std(0xc4ae84, 0.95, true, 0.07), // hessian
  flour: std(0xe2d8c2, 0.95, true, 0.05), // a flour sack, dusted white
  board: std(0x7a634a, 0.95, true, 0.1), // weathered boards
  boardPale: std(0xb9a684, 0.95, true, 0.08), // a mill's boarded body, bleached by the weather
  boardDark: std(0x977a56, 0.95, true, 0.1), // a granary's tarred boards
  clay: std(0xb4774a, 1, true, 0.1), // the bread oven's daub
  clayDark: std(0x8a5636, 1, true, 0.1),
  loaf: std(0xc0843e, 0.9, false, 0.12),
  rope: std(0x9c8660, 1, false, 0.05),
  canvas: std(0xe8dec6, 0.9, false, 0.04), // sail cloth
  sailWood: std(0x6e5238, 0.9, false, 0.06),
  iron: std(0x3a3632, 0.6, false, 0.05),
};

// ------------------------------------------------------------------ a kit with a transform
/** A Kit whose parts can be built under a transform (`under`): turned, moved, even mirrored. */
export class FKit extends Kit {
  private mx: THREE.Matrix4 | null = null;
  override add(mat: THREE.Material, g: THREE.BufferGeometry, shade = 1) {
    if (this.mx) {
      const g2 = g.index ? g.toNonIndexed() : g;
      g2.applyMatrix4(this.mx);
      if (this.mx.determinant() < 0) {
        // Mirrored: swap two corners of every triangle so its faces still point outwards.
        for (const name of ['position', 'normal']) {
          const a = g2.attributes[name] as THREE.BufferAttribute | undefined;
          if (!a) continue;
          for (let i = 0; i + 2 < a.count; i += 3) {
            const x = a.getX(i + 1), y = a.getY(i + 1), z = a.getZ(i + 1);
            a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
            a.setXYZ(i + 2, x, y, z);
          }
        }
      }
      return super.add(mat, g2, shade);
    }
    return super.add(mat, g, shade);
  }
  /** Builds whatever `fn` adds under the matrix `m` (on top of any transform already in force). */
  under(m: THREE.Matrix4, fn: () => void) {
    const prev = this.mx;
    this.mx = prev ? prev.clone().multiply(m) : m;
    try { fn(); } finally { this.mx = prev; }
    return this;
  }
  /** Shorthand: parts built at (x, y, z), turned ry about the vertical. */
  at(x: number, y: number, z: number, ry: number, fn: () => void) {
    return this.under(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z), fn);
  }
}

// ------------------------------------------------------------------ roofs
/**
 * A layered thatch gable roof, ridge along x, like Kit.thatchRoof but with fewer straw strips (`strips` per metre),
 * so a long store roof stays cheap. Returns the ridge height.
 */
export function gableThatch(k: Kit, w: number, d: number, top: number, rise: number, infill: THREE.Material | null, straw: THREE.Material, opt: { eave?: number; over?: number; strips?: number; courses?: number; ridge?: THREE.Material } = {}) {
  const eave = opt.eave ?? 0.45, over = opt.over ?? 0.3, per = opt.strips ?? 2.6, C = opt.courses ?? 4;
  const t = 0.32, span = d / 2 + eave, ang = Math.atan2(rise, d / 2);
  const len = span / Math.cos(ang) + 0.12, run = w + over * 2, cl = len / C;
  for (const s of [-1, 1]) for (let i = 0; i < C; i++) {
    const u = (i + 0.5) * cl, lift = t / 2 + 0.075 * i;
    const cz = s * u * Math.cos(ang), cy = top + rise - u * Math.sin(ang);
    const g = new THREE.BoxGeometry(run + i * 0.04, t, cl + 0.22, Math.max(4, Math.round(run * per)), 1, 1);
    g.rotateX(s * ang).translate(0, cy + lift * Math.cos(ang), cz + s * lift * Math.sin(ang));
    k.add(straw, g, i % 2 ? 0.9 : 1.03);
  }
  k.box(opt.ridge ?? KIT.thatchDark, run + 0.1, 0.34, 0.5, 0, top + rise + t * 0.55, 0, 0, Math.PI / 4);
  if (infill) for (const sx of [-1, 1]) {
    k.gable(infill, d, rise, 0.12, sx * (w / 2), top, 0, Math.PI / 2);
    k.beam(KIT.timber, [sx * (w / 2 + 0.06), top, 0], [sx * (w / 2 + 0.06), top + rise, 0], 0.13);
    const cy = top + rise * 0.45, half = (d / 2) * (1 - 0.45);
    k.beam(KIT.timber, [sx * (w / 2 + 0.06), cy, -half], [sx * (w / 2 + 0.06), cy, half], 0.12);
  }
  return top + rise;
}

/**
 * A thin slab on the quad a→b→c→d (counter-clockwise seen from outside, a→b its lower edge), `t` thick outwards.
 * Only its top and lower edge are drawn unless `whole`: laid edge to edge in courses, the rest is never seen.
 */
function slab(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, whole = false) {
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize().multiplyScalar(t);
  const A = a.clone().add(n), B = b.clone().add(n), C = c.clone().add(n), D = d.clone().add(n);
  const quads: THREE.Vector3[][] = whole ? [[A, B, C, D], [b, a, d, c], [a, b, B, A], [b, c, C, B], [c, d, D, C], [d, a, A, D]] : [[A, B, C, D], [a, b, B, A]];
  const pos: number[] = [];
  for (const [p, q, r, s] of quads) for (const v of [p, q, r, p, r, s]) pos.push(v.x, v.y, v.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A hipped thatch roof (a pyramid when w = d): four slopes laid in courses, each lower course standing prouder,
 * split into strips of straw, with darker bound hips and a ridge. Walls w × d, wall top `top`. Returns the apex.
 */
export function hipThatch(k: Kit, w: number, d: number, top: number, rise: number, straw: THREE.Material, opt: { eave?: number; courses?: number; strip?: number; hip?: THREE.Material } = {}) {
  const e = opt.eave ?? 0.5, C = opt.courses ?? 4, strip = opt.strip ?? 0.36, t = 0.26;
  const A = w / 2 + e, B = d / 2 + e, R = Math.max(0, (w - d) / 2);
  const slope = rise / (d / 2), yE = top - e * slope, yR = top + rise;
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // Each face: bottom-left, bottom-right, top-right, top-left (seen from outside).
  const faces: THREE.Vector3[][] = [
    [V(-A, yE, B), V(A, yE, B), V(R, yR, 0), V(-R, yR, 0)],
    [V(A, yE, -B), V(-A, yE, -B), V(-R, yR, 0), V(R, yR, 0)],
    [V(A, yE, B), V(A, yE, -B), V(R, yR, 0), V(R, yR, 0)],
    [V(-A, yE, -B), V(-A, yE, B), V(-R, yR, 0), V(-R, yR, 0)],
  ];
  for (const [bl, br, tr, tl] of faces) {
    const nrm = new THREE.Vector3().subVectors(br, bl).cross(new THREE.Vector3().subVectors(tl, bl)).normalize();
    const P = (u: number, v: number) => bl.clone().lerp(br, u).lerp(tl.clone().lerp(tr, u), v);
    for (let i = 0; i < C; i++) {
      const v0 = Math.max(0, i / C - 0.04), v1 = Math.min(1, (i + 1) / C + 0.02);
      const lift = nrm.clone().multiplyScalar(0.07 * (C - 1 - i)); // lower courses stand prouder
      const wid = bl.distanceTo(br) * (1 - v0);
      const n = Math.max(2, Math.round(wid / strip));
      for (let j = 0; j < n; j++) {
        const u0 = j / n, u1 = (j + 1) / n;
        // The strips at the hips are closed at the sides, so the corner between two slopes stays solid.
        const g = slab(P(u0, v0).add(lift), P(u1, v0).add(lift), P(u1, v1).add(lift), P(u0, v1).add(lift), t, j === 0 || j === n - 1);
        k.add(straw, g, i % 2 ? 0.92 : 1.03);
      }
    }
  }
  // Bound hips and ridge, and a finial of straw at the top.
  const hip = opt.hip ?? KIT.thatchDark, up = t * 0.9;
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) k.beam(hip, [sx * (A + 0.05), yE + up * 0.75, sz * (B + 0.05)], [sx * R, yR + up, 0], 0.3);
  if (R > 0) k.box(hip, 2 * R + 0.2, 0.3, 0.42, 0, yR + up, 0, 0, Math.PI / 4);
  k.cyl(hip, 0.06, 0.2, 0.55, 0, yR + up + 0.2, 0, 6);
  return yR + up;
}

// ------------------------------------------------------------------ walls
/** Horizontal weatherboards along x, `len` long, from y0 up `h`, on the plane z (facing +z), each board lapping the one below. */
export function boards(k: Kit, mat: THREE.Material, len: number, y0: number, h: number, z: number, board = 0.3) {
  const n = Math.max(1, Math.round(h / board)), bh = h / n;
  for (let i = 0; i < n; i++) {
    const g = new THREE.BoxGeometry(len, bh + 0.05, 0.05).rotateX(-0.09).translate(0, y0 + bh * (i + 0.5), z + 0.025);
    k.add(mat, g, i % 2 ? 0.94 : 1.03);
  }
}

/** A box of walls w × d, from y0 up h, clad in weatherboarding on all four sides (with a solid core behind). */
export function boardedBox(k: FKit, mat: THREE.Material, w: number, d: number, y0: number, h: number, board = 0.3) {
  k.box(mat, w - 0.04, h, d - 0.04, 0, y0 + h / 2, 0);
  for (const [ry, len, off] of [[0, w, d / 2], [Math.PI, w, d / 2], [Math.PI / 2, d, w / 2], [-Math.PI / 2, d, w / 2]] as const)
    k.at(0, 0, 0, ry, () => boards(k, mat, len + 0.06, y0, h, off - 0.02, board));
}

// ------------------------------------------------------------------ props
/** A sack standing (or lying, `lying`) at (x, y, z): a squat bag with its neck tied off. */
export function sack(k: FKit, x: number, y: number, z: number, ry = 0, mat: THREE.Material = FOOD.sack, lying = false, s = 1) {
  k.at(x, y, z, ry, () => {
    const m = lying ? new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.15).setPosition(0, 0.2 * s, 0) : new THREE.Matrix4();
    k.under(m, () => {
      // A squat six-sided bag slumped a little to one side, its shoulders drawn in to a tied neck and a tuft.
      const y = (lying ? -0.28 : 0) * s;
      k.under(new THREE.Matrix4().makeRotationZ(lying ? 0 : 0.08), () => {
        k.add(mat, new THREE.CylinderGeometry(0.24 * s, 0.26 * s, 0.36 * s, 6).scale(1, 1, 0.82).translate(0, y + 0.18 * s, 0));
        k.add(mat, new THREE.CylinderGeometry(0.12 * s, 0.24 * s, 0.14 * s, 6, 1, true).scale(1, 1, 0.82).translate(0, y + 0.43 * s, 0), 0.93);
        k.add(FOOD.rope, new THREE.CylinderGeometry(0.125 * s, 0.125 * s, 0.04 * s, 6, 1, true).scale(1, 1, 0.82).translate(0, y + 0.51 * s, 0));
        k.add(mat, new THREE.CylinderGeometry(0.15 * s, 0.11 * s, 0.07 * s, 6).scale(1, 1, 0.82).translate(0, y + 0.565 * s, 0), 0.9);
      });
    });
  });
}

/** A wooden crate, banded, side `s`. */
export function crate(k: FKit, x: number, y: number, z: number, s = 0.6, ry = 0) {
  k.at(x, y, z, ry, () => {
    k.box(KIT.timberLight, s, s, s, 0, s / 2, 0);
    k.box(KIT.timber, s + 0.04, 0.08, s + 0.04, 0, s * 0.18, 0);
    k.box(KIT.timber, s + 0.04, 0.08, s + 0.04, 0, s * 0.82, 0);
  });
}

/** A bellied barrel with iron hoops, standing (or lying along x). */
export function barrel(k: FKit, x: number, y: number, z: number, h = 0.8, r = 0.3, lying = false, ry = 0) {
  k.at(x, y, z, ry, () => k.under(lying ? new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(h / 2, r, 0) : new THREE.Matrix4(), () => {
    const pts = [new THREE.Vector2(r * 0.86, 0), new THREE.Vector2(r, h * 0.3), new THREE.Vector2(r, h * 0.7), new THREE.Vector2(r * 0.86, h)];
    k.add(KIT.timberLight, new THREE.LatheGeometry(pts, 8));
    k.add(KIT.timber, new THREE.CircleGeometry(r * 0.86, 8).rotateX(-Math.PI / 2).translate(0, h - 0.02, 0));
    for (const yy of [0.12, h - 0.12]) k.add(FOOD.iron, new THREE.CylinderGeometry(r * 0.96, r * 0.96, 0.05, 8, 1, true).translate(0, yy, 0));
  }));
}

/** A mushroom-shaped staddle stone: a tapering stem with a wide cap, so mice can't climb in. Returns its top. */
export function staddle(k: Kit, x: number, z: number, h = 0.62) {
  k.add(KIT.stone, new THREE.CylinderGeometry(0.13, 0.22, h - 0.12, 6, 1, true).translate(x, (h - 0.12) / 2, z));
  k.cyl(KIT.stoneDark, 0.33, 0.27, 0.13, x, h - 0.065, z, 7);
  return h;
}

/** A ladder from a (foot) to b (top), `w` wide, rungs every 0.3 m. */
export function ladder(k: Kit, a: [number, number, number], b: [number, number, number], w = 0.55, mat: THREE.Material = KIT.timberLight) {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize().multiplyScalar(w / 2);
  if (side.lengthSq() < 1e-6) side.set(w / 2, 0, 0);
  for (const s of [-1, 1]) k.beam(mat, [a[0] + side.x * s, a[1], a[2] + side.z * s], [b[0] + side.x * s, b[1], b[2] + side.z * s], 0.07);
  const n = Math.floor(dir.length() / 0.3);
  for (let i = 1; i < n; i++) {
    const f = i / n, p = [a[0] + dir.x * f, a[1] + dir.y * f, a[2] + dir.z * f];
    k.beam(mat, [p[0] - side.x, p[1], p[2] - side.z], [p[0] + side.x, p[1], p[2] + side.z], 0.05);
  }
}

/** Counts the triangles under an object (for budgets). */
export function tris(o: THREE.Object3D) {
  let n = 0;
  o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { const g = m.geometry; n += (g.index ? g.index.count : g.attributes.position.count) / 3; } });
  return n;
}
