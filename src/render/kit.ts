// The building kit (GAME_DESIGN: building redesign). Every building is assembled from the same parts (a stone
// footing, timber-framed lime-washed walls, thatch with eaves and a ridge, gables, chimneys, doors, shuttered
// windows, props) in one shared palette, so the town looks like one hand-made model village. Parts are collected
// per material and merged into one mesh per material when the building is finished: a house is a handful of draw
// calls however many beams it has.
//
// Coordinates are the building's own: door side faces +z, y up, centred on the plot.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withSnow } from './world';

// ------------------------------------------------------------------ palette
/** A kit material: flat-shaded, takes snow, and varies its shade face by face by `jitter`. */
export const std = (color: number, rough = 0.95, snow = true, jitter = 0.05) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true, vertexColors: true });
  m.userData.jitter = jitter; // how much each face's shade varies (Kit.add): straw is mottled, plaster nearly even
  m.userData.kit = true; m.userData.snow = snow;
  return snow ? withSnow(m, 0.3) : m; // kit roofs are steep: let snow lie on them
};
// What kit buildings are actually drawn with: the palette colours are baked into the vertices, so a whole building is
// two meshes (parts that take snow, parts that don't) and two draw calls, however many materials it was built from.
const OUT_SNOW = withSnow(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true, vertexColors: true }), 0.3);
const OUT_PLAIN = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true, vertexColors: true });
export const KIT = {
  plaster: std(0xdccdb0, 0.95, true, 0.03),
  timber: std(0x4b3524),
  timberLight: std(0x7a5a3c),
  stone: std(0x8d877b, 0.95, true, 0.12),
  stoneDark: std(0x6c675e),
  thatch: std(0xab8a4f, 1, true, 0.16),
  /** Thatch by age: fresh and golden, weathered, old and grey. */
  thatches: [std(0xb9954f, 1, true, 0.09), std(0xa48450, 1, true, 0.09), std(0x8e7b5a, 1, true, 0.09)],
  thatchDark: std(0x86683a, 1, true, 0.12),
  window: std(0x221c18, 0.6, false),
  log: std(0x6b4b30),
  logEnd: std(0xb08a5a),
  earth: std(0x5a4632, 1),
  leaf: std(0x56703a, 1),
};
const paintCache = new Map<string, THREE.MeshStandardMaterial>();
/** Paint for doors and shutters: a family's colour, softened like old paint. */
export function paint(color: string | null): THREE.MeshStandardMaterial {
  const key = color ?? 'none';
  let m = paintCache.get(key);
  if (!m) {
    const c = color ? new THREE.Color(color).lerp(new THREE.Color(0x5a4430), 0.35) : new THREE.Color(0x5a3e28);
    m = std(c.getHex(), 0.85, false, 0.04);
    paintCache.set(key, m);
  }
  return m;
}
const washCache = new Map<string, THREE.MeshStandardMaterial>();
/** Lime-wash with a little of a family's colour in it (ochre, rose, blue washes were all used). */
export function wash(color: string | null): THREE.MeshStandardMaterial {
  if (!color) return KIT.plaster;
  let m = washCache.get(color);
  if (!m) { m = std(new THREE.Color(0xdccdb0).lerp(new THREE.Color(color), 0.16).getHex(), 0.95, true, 0.03); washCache.set(color, m); }
  return m;
}

/** Small deterministic random numbers from a seed (a building's id), so each house is the same every time. */
export function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ------------------------------------------------------------------ the builder
export class Kit {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  private seed = 1;
  add(mat: THREE.Material, g: THREE.BufferGeometry, shade = 1) {
    const g2 = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g2.attributes)) if (k !== 'position' && k !== 'normal') g2.deleteAttribute(k);
    // A shade per face (per pair of triangles, so quads stay whole), varying by the material's jitter.
    const n = g2.attributes.position.count, col = new Float32Array(n * 3);
    const j = (mat as THREE.Material & { userData: { jitter?: number } }).userData.jitter ?? 0;
    // Kit materials bake their colour in (see OUT_SNOW); other materials keep it and take only the shade.
    const base = mat.userData.kit ? (mat as THREE.MeshStandardMaterial).color : new THREE.Color(1, 1, 1);
    for (let q = 0; q < n; q += 6) {
      this.seed = (this.seed * 16807) % 2147483647;
      const v = shade * (1 + j * ((this.seed / 2147483647) * 2 - 1));
      for (let i = q; i < Math.min(n, q + 6); i++) { col[i * 3] = base.r * v; col[i * 3 + 1] = base.g * v; col[i * 3 + 2] = base.b * v; }
    }
    g2.setAttribute('color', new THREE.BufferAttribute(col, 3));
    let list = this.parts.get(mat);
    if (!list) { list = []; this.parts.set(mat, list); }
    list.push(g2);
    return this;
  }

  /** A box centred at (x, y, z), turned ry about the vertical and rx / rz about its own axes. */
  box(mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
    const g = new THREE.BoxGeometry(sx, sy, sz);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    return this.add(mat, g.translate(x, y, z));
  }
  /** A beam from a to b, square in section. */
  beam(mat: THREE.Material, a: [number, number, number], b: [number, number, number], t = 0.14) {
    const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = v.length();
    const g = new THREE.BoxGeometry(t, len, t);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()));
    return this.add(mat, g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
  }
  cyl(mat: THREE.Material, rTop: number, rBot: number, h: number, x: number, y: number, z: number, seg = 8, rx = 0, rz = 0) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    return this.add(mat, g.translate(x, y, z));
  }
  /** A prism with a triangular end in the x–y plane (a gable), `depth` thick along z, base centred at (x, y, z). */
  gable(mat: THREE.Material, width: number, height: number, depth: number, x: number, y: number, z: number, ry = 0) {
    const s = new THREE.Shape();
    s.moveTo(-width / 2, 0); s.lineTo(width / 2, 0); s.lineTo(0, height); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
    g.translate(0, 0, -depth / 2);
    if (ry) g.rotateY(ry);
    return this.add(mat, g.translate(x, y, z));
  }

  /** Merges everything into one mesh per material, casting and receiving shadows, into `into`. */
  build(into: THREE.Object3D) {
    // Kit materials collapse into the two shared ones; anything else keeps its own material.
    const groups = new Map<THREE.Material, THREE.BufferGeometry[]>();
    for (const [mat, geos] of this.parts) {
      const out = mat.userData.kit ? (mat.userData.snow ? OUT_SNOW : OUT_PLAIN) : mat;
      const list = groups.get(out) ?? []; list.push(...geos); groups.set(out, list);
    }
    for (const [mat, geos] of groups) {
      const g = mergeGeometries(geos);
      if (!g) continue;
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true; m.receiveShadow = true;
      into.add(m);
    }
    this.parts.clear();
  }

  // ---------------------------------------------------------------- parts
  /** A stone footing, a little wider than the walls. */
  footing(w: number, d: number, h = 0.35) {
    this.box(KIT.stone, w + 0.24, h, d + 0.24, 0, h / 2, 0);
    return h;
  }

  /**
   * Timber-framed walls on a footing: lime-washed infill, with corner posts, sill and wall plate, a middle rail,
   * studs every ~1.1 m and braces at the corners of the long walls. Returns the wall top height.
   */
  framedWalls(w: number, d: number, base: number, h: number, infill: THREE.Material) {
    const top = base + h, t = 0.15, o = 0.05; // beams stand a little proud of the infill
    this.box(infill, w, h, d, 0, base + h / 2, 0);
    const xs = [-w / 2 - o, w / 2 + o], zs = [-d / 2 - o, d / 2 + o];
    for (const x of xs) for (const z of zs) this.beam(KIT.timber, [x, base, z], [x, top, z], t + 0.03);
    for (const z of zs) for (const y of [base + 0.06, top - 0.06, base + h * 0.52]) this.beam(KIT.timber, [-w / 2 - o, y, z], [w / 2 + o, y, z], t);
    for (const x of xs) for (const y of [base + 0.06, top - 0.06]) this.beam(KIT.timber, [x, y, -d / 2 - o], [x, y, d / 2 + o], t);
    // Studs along the long walls (front and back) and the gable walls.
    const studs = (len: number) => Math.max(1, Math.round(len / 1.1));
    for (const z of zs) { const n = studs(w); for (let i = 1; i < n; i++) { const x = -w / 2 + (w * i) / n; if (z > 0 && Math.abs(x) < 0.7) continue; this.beam(KIT.timber, [x, base, z], [x, top, z], t - 0.02); } }
    for (const x of xs) { const n = studs(d); for (let i = 1; i < n; i++) { const z = -d / 2 + (d * i) / n; this.beam(KIT.timber, [x, base, z], [x, top, z], t - 0.02); } }
    // Corner braces on the long walls, lower half.
    for (const z of zs) for (const sx of [-1, 1]) this.beam(KIT.timber, [sx * (w / 2 + o), base + h * 0.52, z], [sx * (w / 2 - 0.75), base + 0.06, z], t - 0.03);
    return top;
  }

  /**
   * A thatched gable roof, ridge along x: thick slopes with overhanging eaves, a darker ridge, and lime-washed,
   * timber-framed gable ends. Returns the ridge height.
   */
  thatchRoof(w: number, d: number, top: number, rise: number, infill: THREE.Material, eave = 0.45, gableOver = 0.3, straw: THREE.Material = KIT.thatch) {
    const t = 0.32; // thatch thickness
    const span = d / 2 + eave;
    const ang = Math.atan2(rise, d / 2);
    const len = span / Math.cos(ang) + 0.12;
    const run = w + gableOver * 2;
    // Each slope is laid in courses from the ridge down, each standing a little prouder than the one above,
    // so the roof reads as layered straw (and is thickest at the eaves, as thatch is).
    const COURSES = 4, cl = len / COURSES;
    for (const s of [-1, 1]) for (let i = 0; i < COURSES; i++) {
      const u = (i + 0.5) * cl, lift = t / 2 + 0.075 * i;
      const cz = s * u * Math.cos(ang), cy = top + rise - u * Math.sin(ang);
      const g = new THREE.BoxGeometry(run + i * 0.04, t, cl + 0.22, Math.max(8, Math.round(run * 5)), 1, 1); // strips down the slope, like bundles of straw
      g.rotateX(s * ang).translate(0, cy + lift * Math.cos(ang), cz + s * lift * Math.sin(ang));
      this.add(straw, g, i % 2 ? 0.9 : 1.03); // alternate courses a shade apart
    }
    // The ridge, bound with darker straw.
    this.box(KIT.thatchDark, run + 0.1, 0.34, 0.5, 0, top + rise + t * 0.55, 0, 0, Math.PI / 4);
    // Gable ends: infill triangles with a king post and a collar.
    for (const sx of [-1, 1]) {
      this.gable(infill, d, rise, 0.12, sx * (w / 2), top, 0, Math.PI / 2);
      this.beam(KIT.timber, [sx * (w / 2 + 0.06), top, 0], [sx * (w / 2 + 0.06), top + rise, 0], 0.13);
      const cy = top + rise * 0.45, half = (d / 2) * (1 - 0.45);
      this.beam(KIT.timber, [sx * (w / 2 + 0.06), cy, -half], [sx * (w / 2 + 0.06), cy, half], 0.12);
    }
    return top + rise;
  }

  /** A stone chimney against a gable end (side −1 left, +1 right), rising above the ridge. Returns its top (x, y, z). */
  chimney(w: number, ridge: number, side: number, z = -0.35): [number, number, number] {
    const x = side * (w / 2 + 0.32), h = ridge + 0.7;
    this.box(KIT.stone, 0.62, h, 0.7, x, h / 2, z);
    this.box(KIT.stoneDark, 0.74, 0.14, 0.82, x, h + 0.07, z);
    return [x, h + 0.2, z];
  }

  /** A plank door in a timber frame on the +z wall, with a step stone. */
  door(x: number, z: number, base: number, mat: THREE.Material, h = 1.65, w = 0.85) {
    this.box(mat, w, h, 0.08, x, base + h / 2, z + 0.03);
    this.beam(KIT.timber, [x - w / 2 - 0.07, base, z + 0.07], [x - w / 2 - 0.07, base + h + 0.1, z + 0.07], 0.13);
    this.beam(KIT.timber, [x + w / 2 + 0.07, base, z + 0.07], [x + w / 2 + 0.07, base + h + 0.1, z + 0.07], 0.13);
    this.beam(KIT.timber, [x - w / 2 - 0.14, base + h + 0.1, z + 0.07], [x + w / 2 + 0.14, base + h + 0.1, z + 0.07], 0.14);
    this.box(KIT.stoneDark, w + 0.3, 0.12, 0.45, x, 0.06, z + 0.3);
  }

  /** A small window on a wall facing +z (or −z with face −1): dark opening, sill, and shutters (open or shut). */
  window(x: number, y: number, z: number, mat: THREE.Material, open: boolean, face = 1, w = 0.55, h = 0.5) {
    const f = face * 0.06;
    this.box(KIT.window, w, h, 0.05, x, y, z + f);
    this.box(KIT.timber, w + 0.2, 0.08, 0.16, x, y - h / 2 - 0.04, z + f * 1.6);
    if (open) for (const s of [-1, 1]) this.box(mat, w / 2, h + 0.04, 0.05, x + s * (w * 0.75 + 0.04), y, z + f * 1.4);
    else this.box(mat, w + 0.04, h + 0.04, 0.05, x, y, z + f * 1.4);
  }

  /** The same window on a gable wall facing ±x. */
  sideWindow(x: number, y: number, z: number, mat: THREE.Material, open: boolean, face: number) {
    const g = new Kit();
    g.window(0, y, 0, mat, open, 1);
    // Rotate the parts a quarter turn and move them to the gable wall.
    for (const [m, geos] of g.parts) for (const geo of geos) this.add(m, geo.rotateY(face * Math.PI / 2).translate(x, 0, z));
  }

  /** A stack of split logs under the eaves, along x. */
  woodpile(x: number, z: number, len = 1.4, rows = 3, alongZ = false) {
    for (let r = 0; r < rows; r++) for (let i = 0; i < 3 - (r > 1 ? 1 : 0); i++) {
      const yy = 0.13 + r * 0.22, off = (i - 1 + r * 0.5) * 0.24;
      if (alongZ) this.cyl(KIT.log, 0.12, 0.12, len, x + off * 0.5, yy, z, 6, Math.PI / 2);
      else this.cyl(KIT.log, 0.12, 0.12, len, x, yy, z + off, 6, 0, Math.PI / 2);
    }
  }
  /** A water butt: a barrel with hoops. */
  barrel(x: number, z: number, h = 0.8) {
    this.cyl(KIT.timberLight, 0.3, 0.27, h, x, h / 2, z, 9);
    for (const y of [0.15, h - 0.15]) this.cyl(KIT.timber, 0.31, 0.31, 0.05, x, y, z, 9);
  }
  /** A wattle fence along a line (woven hurdles between stakes). */
  fence(a: [number, number], b: [number, number], h = 0.6) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 1.1));
    for (let i = 0; i <= n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[1] + ((b[1] - a[1]) * i) / n; this.cyl(KIT.timber, 0.04, 0.05, h + 0.15, x, (h + 0.15) / 2, z, 5); }
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    this.box(KIT.timberLight, len, h * 0.7, 0.06, (a[0] + b[0]) / 2, h * 0.5, (a[1] + b[1]) / 2, -ang);
  }
}
