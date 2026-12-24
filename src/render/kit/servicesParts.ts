// Generic kit parts the services buildings need that kit.ts doesn't have yet (candidates for promotion into kit.ts):
// a kit that places its parts somewhere else (moved and turned), a pitched roof of any material without gable ends,
// pointed (lancet) windows and doors, a rose window, buttresses, a tree, a cart wheel, a bell shape, a canvas tent,
// a dry-stone wall laid in courses. All draw through Kit.add, so they merge with the rest of the building.
import * as THREE from 'three';
import { KIT, Kit, std } from '../kit';

// ------------------------------------------------------------------ palette (services)
export const SV = {
  lime: std(0xbcae90, 0.95, true, 0.1), // dressed limestone: the chapel
  limeLight: std(0xd3c7a8, 0.95, true, 0.05), // quoins, copings, window surrounds
  slate: std(0x5d6670, 0.9, true, 0.16),
  slateDark: std(0x474d55, 0.9, true, 0.08),
  shingle: std(0x7d644a, 1, true, 0.16),
  shingleDark: std(0x5a4634, 1, true, 0.1),
  rubble: std(0x8a8376, 0.95, true, 0.24), // dry-stone walling: every stone its own shade
  grass: std(0x5b7a38, 1, true, 0.06),
  lawn: std(0x6a9142, 1, true, 0.06),
  gravel: std(0xa39883, 1, false, 0.12), // swept paths: stay clear of snow, so they read in winter
  trodden: std(0x80684a, 1, false, 0.1),
  earth: std(0x5c4630, 1, true, 0.1),
  water: std(0x2b4654, 0.3, false, 0.03),
  canvas: std(0xdcd0b4, 1, true, 0.05),
  canvasDark: std(0xb9a47f, 1, true, 0.05),
  canvasPatch: std(0xa88f68, 1, true, 0.05),
  bronze: std(0xa47c3c, 0.5, false, 0.04),
  iron: std(0x3a3836, 0.6, false, 0.05),
  leather: std(0xa03a22, 0.9, false, 0.08), // fire buckets
  bark: std(0x4a3a2b, 1, true, 0.08),
  yew: std(0x2f4a2b, 1, true, 0.12),
  oak: std(0x4d6d31, 1, true, 0.12),
  lavender: std(0x8467ad, 1, true, 0.08),
  chamomile: std(0xe0cf62, 1, true, 0.08),
  sage: std(0x8aa077, 1, true, 0.08),
  herb: std(0x4f7a32, 1, true, 0.1),
  dried: std(0x8f8a4c, 1, false, 0.1),
  skep: std(0xc39b52, 1, true, 0.1),
  ash: std(0x3a3430, 1, false, 0.1),
  sack: std(0xae946a, 1, true, 0.08),
  ribbons: [0xb03a2e, 0x2e6fb0, 0xe0b830, 0x3a8a40, 0xeee6d6].map((c) => std(c, 0.9, false, 0.03)),
  flowers: [0xc9483a, 0xe6c84a, 0xf0ece0, 0x9a6fc0].map((c) => std(c, 1, false, 0.05)),
};
/** Stained glass with candlelight behind it: dark by day, glowing at dusk and night. Not a kit material (own draw call). */
export const glassMat = new THREE.MeshStandardMaterial({ color: 0x4a4a60, emissive: 0xff9a3a, emissiveIntensity: 0.32, roughness: 0.35, vertexColors: true, flatShading: true });
export const candleMat = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0xffb040, emissiveIntensity: 1.1 });

// ------------------------------------------------------------------ placing parts
/**
 * A kit that adds its parts to `into`, moved to (x, y, z) and turned `ry` about the vertical: build a part in its own
 * coordinates (a window facing +z, a roof with its ridge along x) and put it on any wall.
 */
export class At extends Kit {
  private m: THREE.Matrix4;
  constructor(private into: Kit, x = 0, y = 0, z = 0, ry = 0) { super(); this.m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z); }
  override add(mat: THREE.Material, g: THREE.BufferGeometry, shade = 1) { this.into.add(mat, g.applyMatrix4(this.m), shade); return this; }
}
export const at = (k: Kit, x: number, y: number, z: number, ry = 0) => new At(k, x, y, z, ry);

// ------------------------------------------------------------------ roofs and walls
export interface RoofOpt { eave?: number; over?: number; t?: number; courses?: number; ridge?: THREE.Material | null; seg?: number; lift?: number }
/**
 * A pitched roof with its ridge along x and no gable ends (so it can sit on stone gables, open posts or a lychgate):
 * slopes laid in courses from the ridge down, each a little prouder, split into strips so slates, shingles or straw
 * bundles show. Returns the ridge height.
 */
export function pitchedRoof(k: Kit, mat: THREE.Material, w: number, d: number, top: number, rise: number, o: RoofOpt = {}) {
  const eave = o.eave ?? 0.35, over = o.over ?? 0.2, t = o.t ?? 0.14, n = o.courses ?? 4, lift0 = o.lift ?? 0.04;
  const span = d / 2 + eave, ang = Math.atan2(rise, d / 2);
  const len = span / Math.cos(ang) + 0.08, run = w + over * 2, cl = len / n;
  const seg = Math.max(2, Math.round(run * (o.seg ?? 2.5)));
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const u = (i + 0.5) * cl, lift = t / 2 + lift0 * i;
    const cz = s * u * Math.cos(ang), cy = top + rise - u * Math.sin(ang);
    const g = new THREE.BoxGeometry(run + i * 0.02, t, cl + 0.12, seg, 1, 1);
    g.rotateX(s * ang).translate(0, cy + lift * Math.cos(ang), cz + s * lift * Math.sin(ang));
    k.add(mat, g, i % 2 ? 0.92 : 1.03);
  }
  if (o.ridge !== null) k.box(o.ridge ?? mat, run + 0.06, t * 1.5, t * 1.5, 0, top + rise + t * 0.6, 0, 0, Math.PI / 4);
  return top + rise;
}

/** A stone wall along a line, laid in courses of blocks (each block its own shade), with a capping course. */
export function stoneWall(k: Kit, a: [number, number], b: [number, number], h = 0.75, t = 0.42, mat: THREE.Material = SV.rubble, cap: THREE.Material = KIT.stoneDark) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2, rows = Math.max(1, Math.round(h / 0.25));
  for (let r = 0; r < rows; r++) {
    const g = new THREE.BoxGeometry(len - (r % 2) * 0.1, h / rows, t - r * 0.03, Math.max(1, Math.round(len / 0.7)), 1, 1);
    g.rotateY(-ang).translate(cx, (h / rows) * (r + 0.5), cz);
    k.add(mat, g);
  }
  const g = new THREE.BoxGeometry(len + 0.04, 0.12, t + 0.06, Math.max(1, Math.round(len / 0.6)), 1, 1);
  k.add(cap, g.rotateY(-ang).translate(cx, h + 0.06, cz));
}

// ------------------------------------------------------------------ openings (all face +z at z = 0; place with at())
/** A lancet window: tall, narrow, pointed, in a stone surround with a sill and a hood. `y0` is the sill. */
export function lancet(k: Kit, x: number, y0: number, w: number, h: number, frame: THREE.Material = SV.limeLight) {
  const pw = w + 0.2, ph = pw * 0.8;
  k.box(frame, pw, h, 0.08, x, y0 + h / 2, 0.04);
  k.gable(frame, pw, ph, 0.08, x, y0 + h, 0.04);
  k.add(glassMat, new THREE.BoxGeometry(w, h, 0.06).translate(x, y0 + h / 2, 0.09));
  const tri = new THREE.Shape(); tri.moveTo(-w / 2, 0); tri.lineTo(w / 2, 0); tri.lineTo(0, w * 0.8); tri.closePath();
  k.add(glassMat, new THREE.ExtrudeGeometry(tri, { depth: 0.06, bevelEnabled: false }).translate(x, y0 + h, 0.06));
  k.box(frame, 0.05, h + w * 0.5, 0.04, x, y0 + (h + w * 0.5) / 2, 0.13); // the glazing bar
  k.box(frame, pw + 0.12, 0.1, 0.2, x, y0 - 0.05, 0.1); // sill
  // Hood mould over the point.
  const hx = pw / 2 + 0.04;
  k.beam(frame, [x - hx, y0 + h - 0.05, 0.12], [x, y0 + h + ph + 0.08, 0.12], 0.09);
  k.beam(frame, [x + hx, y0 + h - 0.05, 0.12], [x, y0 + h + ph + 0.08, 0.12], 0.09);
}

/** A pointed-arch doorway: two stepped orders of dressed stone round a plank door with iron straps. */
export function archDoor(k: Kit, x: number, y0: number, w: number, h: number, door: THREE.Material, frame: THREE.Material = SV.limeLight, inner: THREE.Material = SV.lime) {
  for (const [ow, m, z] of [[w + 0.62, frame, 0.04], [w + 0.3, inner, 0.1]] as [number, THREE.Material, number][]) {
    k.box(m, ow, h, 0.08, x, y0 + h / 2, z);
    k.gable(m, ow, ow * 0.62, 0.08, x, y0 + h, z);
  }
  k.box(door, w, h, 0.06, x, y0 + h / 2, 0.16);
  k.gable(door, w, w * 0.62, 0.06, x, y0 + h, 0.16);
  for (const yy of [0.35, h * 0.55, h - 0.15]) k.box(SV.iron, w * 0.9, 0.06, 0.03, x, y0 + yy, 0.2);
  k.box(SV.iron, 0.08, 0.08, 0.06, x + w * 0.3, y0 + h * 0.48, 0.21); // ring handle
}

/** A round window: stone ring, glass and spokes. */
export function roseWindow(k: Kit, x: number, y: number, r: number) {
  k.cyl(SV.limeLight, r + 0.14, r + 0.14, 0.1, x, y, 0.05, 14, Math.PI / 2);
  k.add(glassMat, new THREE.CylinderGeometry(r, r, 0.06, 14).rotateX(Math.PI / 2).translate(x, y, 0.11));
  for (let i = 0; i < 4; i++) k.box(SV.limeLight, r * 2, 0.05, 0.04, x, y, 0.15, 0, 0, (i * Math.PI) / 4);
  k.cyl(SV.limeLight, r * 0.22, r * 0.22, 0.06, x, y, 0.16, 8, Math.PI / 2);
}

/** A buttress against a wall facing +z (base at z = 0): two stages with sloped weatherings. */
export function buttress(k: Kit, x: number, base: number, h: number, mat: THREE.Material = SV.lime, cap: THREE.Material = SV.limeLight) {
  const w = 0.42, d1 = 0.55, h1 = h * 0.62, d2 = 0.36;
  k.box(mat, w, h1, d1, x, base + h1 / 2, d1 / 2);
  k.box(cap, w + 0.04, 0.12, d1 * 0.75, x, base + h1 + 0.02, d1 * 0.58, 0, -0.6);
  k.box(mat, w - 0.06, h - h1, d2, x, base + h1 + (h - h1) / 2, d2 / 2);
  k.box(cap, w + 0.0, 0.12, d2 * 0.9, x, base + h + 0.02, d2 * 0.5, 0, -0.7);
  k.box(KIT.stoneDark, w + 0.08, 0.3, d1 + 0.06, x, 0.15, d1 / 2); // plinth
}

// ------------------------------------------------------------------ props
/** A tree: a trunk and a crown of leafy lumps. `shape` 'yew' is dark and pointed, 'oak' broad and round. */
export function tree(k: Kit, x: number, z: number, s: number, shape: 'yew' | 'oak', r: () => number) {
  if (shape === 'yew') { // broad, dense and dark, a churchyard yew
    k.cyl(SV.bark, 0.18 * s, 0.3 * s, 1.0 * s, x, 0.5 * s, z, 6);
    k.add(SV.yew, new THREE.ConeGeometry(1.3 * s, 2.9 * s, 8, 2).translate(x, 2.35 * s, z), 0.95);
    for (let j = 0; j < 4; j++) {
      const a = (j / 4) * Math.PI * 2 + r(), off = 0.75 * s, y = (1.25 + (j % 2) * 0.7) * s;
      k.add(SV.yew, new THREE.IcosahedronGeometry((0.7 - (j % 2) * 0.15) * s, 1).scale(1, 0.85, 1).translate(x + Math.cos(a) * off, y, z + Math.sin(a) * off), 0.85 + r() * 0.25);
    }
  } else {
    k.cyl(SV.bark, 0.22 * s, 0.34 * s, 2.2 * s, x, 1.1 * s, z, 7);
    k.beam(SV.bark, [x, 1.8 * s, z], [x + 0.8 * s, 2.7 * s, z + 0.3 * s], 0.18 * s);
    k.beam(SV.bark, [x, 1.9 * s, z], [x - 0.7 * s, 2.8 * s, z - 0.4 * s], 0.16 * s);
    const lumps: [number, number, number, number][] = [[0, 3.6, 0, 1.5], [1.1, 3.1, 0.3, 1.1], [-1.0, 3.2, -0.4, 1.1], [0.3, 3.0, -1.0, 1.0], [-0.3, 3.0, 1.0, 1.0], [0.2, 4.4, 0.1, 0.9]];
    for (const [lx, ly, lz, lr] of lumps) k.add(SV.oak, new THREE.IcosahedronGeometry(lr * s, 1).translate(x + lx * s, ly * s, z + lz * s), 0.88 + r() * 0.24);
  }
}

/** A spoked cart wheel standing in the x–y plane at (x, y, z) (axle along z). */
export function wheel(k: Kit, x: number, y: number, z: number, r = 0.5) {
  k.add(KIT.timber, new THREE.TorusGeometry(r, 0.055, 4, 14).translate(x, y, z));
  for (let i = 0; i < 4; i++) k.box(KIT.timberLight, r * 2 - 0.06, 0.05, 0.05, x, y, z, 0, 0, (i * Math.PI) / 4);
  k.cyl(KIT.timber, 0.09, 0.09, 0.2, x, y, z, 8, Math.PI / 2);
}

/** A bell, mouth down, its crown at y = 0 (a lathe of a real bell's profile). */
export function bellGeometry(h = 0.5) {
  const r = h * 0.55;
  const pts = [[0, 0], [r * 0.45, 0], [r * 0.55, -h * 0.15], [r * 0.6, -h * 0.55], [r * 0.8, -h * 0.85], [r, -h], [r * 0.9, -h * 1.02], [0, -h * 0.95]]
    .map(([a, b]) => new THREE.Vector2(a, b));
  return new THREE.LatheGeometry(pts, 10);
}

/** An A-frame canvas tent, ridge along z, door flap at +z: canvas, ridge pole, poles and guy ropes. */
export function tent(k: Kit, w: number, h: number, len: number, mat: THREE.Material) {
  k.gable(mat, w, h, len, 0, 0, 0);
  // Door: a dark opening with one flap tied back.
  k.gable(KIT.window, w * 0.42, h * 0.62, 0.04, 0, 0, len / 2 + 0.01);
  k.box(mat, w * 0.2, h * 0.55, 0.04, -w * 0.3, h * 0.3, len / 2 + 0.08, 0.5, 0, 0.62);
  k.beam(KIT.timberLight, [0, h + 0.02, -len / 2 - 0.22], [0, h + 0.02, len / 2 + 0.22], 0.06);
  for (const s of [-1, 1]) {
    k.beam(KIT.timberLight, [0, 0, s * (len / 2 + 0.06)], [0, h + 0.18, s * (len / 2 + 0.06)], 0.06);
    k.beam(KIT.timber, [0, h, s * (len / 2 + 0.2)], [0, 0.02, s * (len / 2 + 0.42)], 0.025); // guy rope
    k.box(KIT.timber, 0.05, 0.16, 0.05, 0, 0.08, s * (len / 2 + 0.44));
  }
}
