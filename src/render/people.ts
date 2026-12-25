// The townsfolk: little hand-made figures in the same model-village style as the buildings.
//
// Every villager is one instance of one merged figure (legs, tunic or gown, arms in two pieces, head, hair, every
// kind of headwear, aprons and tools). Each vertex knows which body part it belongs to, which colour slot it takes
// (clothing, hose, skin, hair, hat, apron, or a fixed colour baked in) and which optional piece it is part of. Per
// instance the figure gets its look (which pieces show, palette colours, head size, stoop) and its motion (walk phase
// and amount, pose); the vertex shader poses the limbs. So all the townsfolk are two draw calls (a detailed figure near
// the camera, a plainer one further off) plus their shadows, however many there are.
//
// Figure space: feet on y = 0, facing +z, the figure's left hand on +x. About 1.65 m tall.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { snowUniform } from './world';
import { rng } from './kit';
import { FLAG_CART, FLAG_CHILD, FLAG_YOUTH, WORK_DIG, WORK_SHIFT, WORK_STOOP, WORK_SWING } from '../sim/types';

// ------------------------------------------------------------------ parts, slots, pieces
/** Body parts (how a vertex moves). */
const P = { chest: 0, legL: 1, legR: 2, armL: 3, armR: 4, head: 5, hips: 6, foreL: 7, foreR: 8, gown: 9 } as const;
/** Colour slots: 0 = the vertex colour as it is; the rest come from the instance's look. */
const S = { fixed: 0, body: 1, legs: 2, skin: 3, hair: 4, hat: 5, apron: 6, cape: 7 } as const;
/** Optional pieces, shown when the instance's mask has bit (piece - 1). 0 = always shown. */
const G = {
  always: 0, tunic: 1, gown: 2, apron: 3, bib: 4, hood: 5, coif: 6, straw: 7, cap: 8, veil: 9, plait: 10, beard: 11,
  axe: 12, hammer: 13, pick: 14, spade: 15, cape: 16, hair: 17,
} as const;
const bit = (g: number) => (g ? 2 ** (g - 1) : 0);

/** Pivots (figure space). */
const HIP_Y = 0.71, WAIST_Y = 0.74, SHOULDER_X = 0.25, SHOULDER_Y = 1.21, ELBOW_Y = 0.93, NECK_Y = 1.29;

// ------------------------------------------------------------------ palette (index 0 = the family's colour)
const PAL_HEX = [
  0x000000,
  // 1..6 skin
  0xf0caa6, 0xe2b48c, 0xd5a07a, 0xc08862, 0xa6704c, 0xeabd9c,
  // 7..14 hair: near-black, brown, chestnut, light brown, fair, ginger, grey, white
  0x2a1d14, 0x4a3020, 0x6b4428, 0x93683e, 0xc09858, 0x9a4a22, 0x9c968c, 0xe2ddd2,
  // 15..20 wool and linen: brown, undyed, dark grey, moss, cream linen, white linen
  0x6b5a44, 0x8f7f62, 0x4a4842, 0x5c6a48, 0xd9cfb6, 0xeee8da,
  // 21..22 straw
  0xd9ba68, 0xc29f52,
  // 23..24 leather
  0x6e4628, 0x4a3220,
  // 25..26 priest's black and dark brown; 27 sooty; 28 dark hose; 29 russet; 30 blue-grey; 31 madder; 32 woad
  0x26211d, 0x433528, 0x3a3632, 0x3e3428, 0x8a4a2a, 0x5a6a7a, 0x8e3b30, 0x445a80,
];
const GOWN_TOWARD = new THREE.Color(0xe8dcc0), GOWN_TMP = new THREE.Color();
const SKINS = [1, 2, 3, 4, 5, 6, 2, 1, 3];
const HAIRS = [7, 8, 9, 10, 11, 12, 8, 9, 8, 10];
const HOSE = [15, 16, 17, 28, 15, 18, 29];
const WOOL = [15, 16, 18, 29, 31, 32, 15, 16]; // hoods and capes (no greys: they read as iron)
const LINEN = [19, 20, 20, 19];

// ------------------------------------------------------------------ geometry
type Piece = { g: THREE.BufferGeometry; part: number; slot: number; group: number; col?: number; jitter?: number };

function figureGeometry(near: boolean): THREE.BufferGeometry {
  const pieces: Piece[] = [];
  const add = (g: THREE.BufferGeometry, part: number, slot: number, group: number = G.always, col?: number, jitter = 0.07) => pieces.push({ g, part, slot, group, col, jitter });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); return g.translate(x, y, z);
  };
  const cyl = (rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number, sz = 1) =>
    new THREE.CylinderGeometry(rt, rb, h, seg).rotateY(Math.PI / seg).scale(1, 1, sz).translate(x, y, z);
  /** A sphere segment: phi around the vertical (0 = -x, π/2 = +z front), theta down from the top. */
  const sph = (r: number, ws: number, hs: number, x: number, y: number, z: number, phi0 = 0, phiL = Math.PI * 2, th0 = 0, thL = Math.PI) =>
    new THREE.SphereGeometry(r, ws, hs, phi0, phiL, th0, thL).translate(x, y, z);
  const HY = 1.465;
  if (!near) {
    // The plain figure for the play camera: the same parts and pieces, a fraction of the faces (about 190 triangles).
    const ocyl = (rt: number, rb: number, h: number, seg: number, x: number, y: number, z: number) =>
      new THREE.CylinderGeometry(rt, rb, h, seg, 1, true).rotateY(Math.PI / seg).translate(x, y, z);
    const cone = (r: number, h: number, seg: number, y: number, z = 0) => new THREE.ConeGeometry(r, h, seg, 1, true).rotateY(Math.PI / seg).translate(0, y, z);
    const plane = (w: number, h: number, y: number, z: number, back = false) => { const g = new THREE.PlaneGeometry(w, h); if (back) g.rotateY(Math.PI); return g.translate(0, y, z); };
    for (const [side, part] of [[1, P.legL], [-1, P.legR]] as const) add(ocyl(0.075, 0.075, 0.71, 4, side * 0.085, 0.355, 0), part, S.legs);
    add(ocyl(0.185, 0.24, 0.33, 6, 0, 0.58, 0).scale(1, 1, 0.92), P.hips, S.body, G.tunic);
    add(ocyl(0.17, 0.35, 0.74, 7, 0, 0.39, 0).scale(1, 1, 0.92), P.gown, S.body, G.gown);
    add(box(0.4, 0.55, 0.29, 0, 1.0, 0), P.chest, S.body);
    add(plane(0.27, 0.44, 0.52, 0.245), P.hips, S.apron, G.apron);
    add(plane(0.22, 0.3, 1.0, 0.148), P.chest, S.apron, G.bib);
    add(cone(0.36, 0.3, 6, 1.13), P.chest, S.cape, G.cape);
    for (const [side, up, fore] of [[1, P.armL, P.foreL], [-1, P.armR, P.foreR]] as const) {
      add(box(0.105, 0.31, 0.115, side * SHOULDER_X, 1.07, 0), up, S.body);
      add(ocyl(0.05, 0.05, 0.3, 4, side * SHOULDER_X, 0.78, 0), fore, S.skin);
    }
    add(sph(0.168, 5, 3, 0, 0, 0).scale(1, 1.07, 1).translate(0, HY, 0), P.head, S.skin, G.always, undefined, 0.03);
    add(cone(0.19, 0.13, 5, HY + 0.12, -0.01), P.head, S.hair, G.hair);
    add(plane(0.2, 0.34, HY - 0.2, -0.16, true), P.head, S.hair, G.plait);
    add(cone(0.35, 0.2, 6, HY + 0.17), P.head, S.hat, G.straw, undefined, 0.12);
    add(cone(0.205, 0.13, 5, HY + 0.12), P.head, S.hat, G.cap);
    add(sph(0.215, 4, 3, 0, 0, 0, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5).scale(1, 1.04, 1.1).translate(0, HY, -0.03), P.head, S.hat, G.hood);
    add(sph(0.19, 5, 2, 0, HY, 0, 0, Math.PI * 2, 0, 1.6), P.head, S.hat, G.coif, undefined, 0.03);
    add(sph(0.2, 5, 2, 0, HY + 0.01, 0, 0, Math.PI * 2, 0, 1.85), P.head, S.hat, G.veil, undefined, 0.03);
    add(plane(0.28, 0.22, HY - 0.17, -0.18, true), P.head, S.hat, G.veil);
  } else {
    const seg = near ? 8 : 6;
    const SHOE = 0x3a2a1c, BELT = 0x4a3220, EYE = 0x1a1410, WOOD = 0x7a5a3a, IRON = 0x5f6368;

    // legs and shoes
    for (const [side, part] of [[1, P.legL], [-1, P.legR]] as const) {
      add(box(0.12, 0.64, 0.13, side * 0.085, 0.39, 0), part, S.legs);
      add(box(0.13, 0.08, 0.21, side * 0.085, 0.04, 0.03), part, S.fixed, G.always, SHOE);
    }
    // a man's tunic skirt, a woman's (or a priest's) long gown
    add(cyl(0.185, 0.24, 0.33, seg, 0, 0.58, 0, 0.92), P.hips, S.body, G.tunic);
    add(cyl(0.17, 0.35, 0.74, near ? 12 : 8, 0, 0.39, 0, 0.92), P.gown, S.body, G.gown); // a full gown, belled to the ground
    // chest, shoulders, belt, neck
    add(cyl(0.2, 0.175, 0.52, seg, 0, 0.99, 0, 0.78), P.chest, S.body);
    add(sph(0.2, seg, 3, 0, 0, 0, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.12, 0.42, 0.8).translate(0, 1.24, 0), P.chest, S.body);
    if (near) {
      add(cyl(0.192, 0.192, 0.05, seg, 0, 0.75, 0, 0.82), P.chest, S.fixed, G.always, BELT);
      add(box(0.08, 0.09, 0.05, 0.12, 0.68, 0.14), P.hips, S.fixed, G.always, BELT); // purse at the belt
    }
    add(cyl(0.06, 0.07, 0.1, 6, 0, 1.29, 0), P.chest, S.skin);
    // aprons: a skirt panel and a bib
    add(box(0.27, 0.44, 0.03, 0, 0.52, 0.235, -0.13), P.hips, S.apron, G.apron);
    add(box(0.22, 0.3, 0.03, 0, 1.0, 0.152), P.chest, S.apron, G.bib);
    // a short cape over the shoulders (with a hood, or alone in winter)
    add(sph(0.36, seg + 1, 3, 0, 0, 0, 0, Math.PI * 2, 0, 1.2).scale(1, 0.7, 0.85).translate(0, 1.04, -0.01), P.chest, S.cape, G.cape);

    // arms: upper arm, forearm with the hand
    for (const [side, up, fore] of [[1, P.armL, P.foreL], [-1, P.armR, P.foreR]] as const) {
      const x = side * SHOULDER_X;
      add(box(0.105, 0.31, 0.115, x, 1.07, 0), up, S.body);
      add(box(0.095, 0.25, 0.105, x, 0.82, 0), fore, S.body);
      add(near ? box(0.085, 0.09, 0.09, x, 0.65, 0.005) : box(0.08, 0.08, 0.08, x, 0.66, 0), fore, S.skin);
    }

    // head
    add(sph(0.165, near ? 8 : 6, near ? 6 : 4, 0, 0, 0).scale(1, 1.07, 1).translate(0, HY, 0), P.head, S.skin, G.always, undefined, 0.03);
    if (near) {
      for (const s of [1, -1]) add(box(0.03, 0.042, 0.02, s * 0.06, HY + 0.01, 0.152), P.head, S.fixed, G.always, EYE, 0);
      add(box(0.04, 0.05, 0.05, 0, HY - 0.03, 0.16), P.head, S.skin);
    }
    // hair: a cap over the crown and the back of the head
    add(sph(0.178, seg, 3, 0, HY + 0.005, -0.008, 0, Math.PI * 2, 0, 1.15), P.head, S.hair, G.hair, undefined, 0.08);
    add(sph(0.18, seg, 4, 0, HY, -0.012, Math.PI * 0.92, Math.PI * 1.16, 0.6, 1.5), P.head, S.hair, G.hair, undefined, 0.08);
    add(box(0.13, 0.46, 0.07, 0, HY - 0.26, -0.14), P.head, S.hair, G.plait); // long hair or a braid down the back
    add(sph(0.12, 6, 4, 0, 0, 0).scale(1, 0.85, 0.72).translate(0, HY - 0.1, 0.085), P.head, S.hair, G.beard);
    // headwear
    const open = (w: number) => [Math.PI / 2 + w, Math.PI * 2 - 2 * w] as const; // a sphere segment open at the front
    // a soft woollen hood, its face opening wide, its tail (the liripipe) falling down the back
    add(sph(0.215, seg + 1, 5, 0, 0, 0, ...open(0.78), 0, 2.3).scale(1.02, 1.04, 1.12).translate(0, HY + 0.005, -0.03), P.head, S.hat, G.hood);
    add(sph(0.215, seg, 2, 0, 0, 0, 0, Math.PI * 2, 0, 0.62).scale(1.02, 1.04, 1.12).translate(0, HY + 0.005, -0.03), P.head, S.hat, G.hood);
    add(new THREE.ConeGeometry(0.07, 0.3, 5).rotateX(-2.5).translate(0, HY - 0.02, -0.3), P.head, S.hat, G.hood);
    add(sph(0.186, seg, 4, 0, 0, 0, ...open(0.98), 0, 1.95).translate(0, HY + 0.005, -0.004), P.head, S.hat, G.coif, undefined, 0.03);
    add(sph(0.186, seg, 2, 0, 0, 0, 0, Math.PI * 2, 0, 0.9).translate(0, HY + 0.005, -0.004), P.head, S.hat, G.coif, undefined, 0.03);
    if (near) add(box(0.27, 0.035, 0.05, 0, HY - 0.14, 0.03), P.head, S.hat, G.coif); // tied under the chin
    add(cyl(0.34, 0.35, 0.025, near ? 12 : 8, 0, HY + 0.12, 0), P.head, S.hat, G.straw, undefined, 0.12);
    add(cyl(0.12, 0.165, 0.15, seg, 0, HY + 0.2, 0), P.head, S.hat, G.straw, undefined, 0.12);
    if (near) add(cyl(0.168, 0.168, 0.03, seg, 0, HY + 0.15, 0), P.head, S.fixed, G.straw, 0x6e4a30, 0); // hat band
    add(sph(0.19, seg, 3, 0, 0, 0, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.72, 1).translate(0, HY + 0.1, -0.01), P.head, S.hat, G.cap);
    add(cyl(0.212, 0.212, 0.06, seg, 0, HY + 0.1, -0.01), P.head, S.hat, G.cap);
    add(sph(0.198, seg + 1, 5, 0, 0, 0, ...open(0.82), 0, 2.0).scale(1, 1.06, 1.04).translate(0, HY + 0.012, -0.008), P.head, S.hat, G.veil, undefined, 0.03);
    add(sph(0.198, seg, 2, 0, 0, 0, 0, Math.PI * 2, 0, 0.85).scale(1, 1.06, 1.04).translate(0, HY + 0.012, -0.008), P.head, S.hat, G.veil, undefined, 0.03);
    add(box(0.28, 0.2, 0.035, 0, HY - 0.17, -0.17, 0.08), P.head, S.hat, G.veil, undefined, 0.03); // falling to the shoulders

    // tools in the right hand (hand at y 0.65, x -0.25); the handle points forward when the arm hangs
    const hx = -SHOULDER_X, hy = 0.65;
    const handle = (len: number, z0: number) => new THREE.CylinderGeometry(0.022, 0.022, len, 5).rotateX(Math.PI / 2).translate(hx, hy, z0 + len / 2);
    add(handle(0.78, -0.12), P.foreR, S.fixed, G.axe, WOOD, 0);
    add(box(0.035, 0.16, 0.12, hx, hy - 0.05, 0.6), P.foreR, S.fixed, G.axe, IRON, 0);
    add(handle(0.45, -0.05), P.foreR, S.fixed, G.hammer, WOOD, 0);
    add(box(0.08, 0.17, 0.08, hx, hy, 0.38), P.foreR, S.fixed, G.hammer, IRON, 0);
    add(handle(0.75, -0.1), P.foreR, S.fixed, G.pick, WOOD, 0);
    add(box(0.04, 0.4, 0.045, hx, hy - 0.02, 0.6), P.foreR, S.fixed, G.pick, IRON, 0);
    const sp = new THREE.Vector3(0, -0.72, 0.69).normalize();
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.82, 5).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), sp))
      .translate(hx, hy + sp.y * 0.36, sp.z * 0.36), P.foreR, S.fixed, G.spade, WOOD, 0);
    add(box(0.17, 0.22, 0.025, hx, hy + sp.y * 0.86, sp.z * 0.86, Math.atan2(sp.z, -sp.y)), P.foreR, S.fixed, G.spade, IRON, 0);
  }

  // merge, with the per-vertex part / slot / piece and a shade (or fixed colour) per face
  const r = rng(near ? 7 : 11);
  const geos = pieces.map((pc) => {
    const g = pc.g.index ? pc.g.toNonIndexed() : pc.g;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3), meta = new Float32Array(n * 3);
    const base = new THREE.Color(pc.col ?? 0xffffff);
    for (let q = 0; q < n; q += 6) {
      const v = 1 + (pc.jitter ?? 0) * (r() * 2 - 1);
      for (let i = q; i < Math.min(n, q + 6); i++) { col[i * 3] = base.r * v; col[i * 3 + 1] = base.g * v; col[i * 3 + 2] = base.b * v; }
    }
    for (let i = 0; i < n; i++) { meta[i * 3] = pc.part; meta[i * 3 + 1] = pc.slot; meta[i * 3 + 2] = pc.group; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPart', new THREE.BufferAttribute(meta, 3));
    return g;
  });
  return mergeGeometries(geos)!;
}

// ------------------------------------------------------------------ shader
const uniforms = { uTime: { value: 0 }, uWinter: { value: 0 }, uPal: { value: PAL_HEX.map((h) => new THREE.Color(h)) } };

const POSE_GLSL = /* glsl */ `
  attribute vec3 aPart;
  attribute vec4 aStyle; // summer mask, winter mask, head scale, stoop
  attribute vec4 aAnim;  // walk phase, walk amount, pose, seed
  uniform float uTime;
  uniform float uWinter;
  mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
  mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
  vec3 posePerson(vec3 p) {
    float part = aPart.x, grp = aPart.z;
    float mask = uWinter > 0.5 ? aStyle.y : aStyle.x;
    if (grp > 0.5 && mod(floor(mask / floor(exp2(grp - 1.0) + 0.5)), 2.0) < 0.5) return vec3(0.0); // (exp2 can be a hair off)
    float ph = aAnim.x, amt = aAnim.y, pose = aAnim.z, seed = aAnim.w;
    float sw = sin(ph);
    float idle = 1.0 - amt;
    float stride = mod(floor(aStyle.x / 2.0), 2.0) > 0.5 ? 0.36 : 0.55; // shorter steps under a long gown
    float legL = -sw * stride * amt, legR = sw * stride * amt;
    float shL = sw * 0.5 * amt + 0.05 * sin(uTime * 1.3 + seed) * idle, shR = -sw * 0.5 * amt + 0.05 * sin(uTime * 1.1 + seed * 1.7) * idle;
    float elL = -0.18 - 0.35 * amt, elR = elL;
    float roll = 0.09;
    float bend = aStyle.w + 0.06 * amt, nod = 0.0;
    float bob = 0.035 * amt * abs(cos(ph)) + 0.004 * sin(uTime * 2.0 + seed) * idle;
    if (pose > 0.5 && pose < 1.5) { // a load on the left shoulder, steadied with the left hand
      shL = -1.45; elL = -2.05; roll = 0.05;
    } else if (pose > 1.5 && pose < 2.5) { // a basket or a lump held in front
      shL = shR = -0.38 + 0.03 * sw * amt; elL = elR = -0.95; roll = -0.05;
    } else if (pose > 2.5 && pose < 4.5) { // chopping, picking (two hands) or hammering (one)
      float t = fract(uTime * 0.75 + seed);
      float a = t < 0.62 ? smoothstep(0.0, 0.62, t) : 1.0 - smoothstep(0.62, 0.74, t);
      shR = mix(-0.75, -2.85, a); elR = mix(-0.55, -0.25, a);
      if (pose < 3.5) { shL = shR; elL = elR; roll = -0.22; } else { shL = -0.75; elL = -0.7; roll = 0.04; }
      bend += mix(0.3, -0.06, a); nod = mix(0.2, -0.25, a);
      legL = -0.16; legR = 0.18; bob = 0.0;
    } else if (pose > 4.5 && pose < 5.5) { // stooped over the ground: planting, weeding, reaping
      float t = uTime * 2.6 + seed;
      bend += 0.95 + 0.04 * sin(t * 0.5); nod = -0.55;
      shL = -0.55 + 0.35 * sin(t); shR = -0.55 + 0.35 * sin(t + 2.2); elL = elR = -0.25; roll = 0.0;
      legL = -0.14; legR = 0.2; bob = 0.0;
    } else if (pose > 5.5 && pose < 6.5) { // digging with a spade
      float t = fract(uTime * 0.6 + seed);
      float a = smoothstep(0.0, 0.5, t) * (1.0 - smoothstep(0.6, 1.0, t));
      bend += 0.3 + 0.35 * a; shL = shR = mix(-0.35, -0.8, a); elL = elR = mix(-0.7, -0.35, a); roll = -0.12;
      legL = -0.12; legR = 0.25; bob = 0.0;
    } else if (pose > 6.5) { // pulling a handcart by its shafts
      shL = shR = -0.22; elL = elR = -0.45; roll = 0.2; bend += 0.12;
    }
    bool left = part == 1.0 || part == 3.0 || part == 7.0;
    if (part == 1.0 || part == 2.0) {
      p = vec3(0.0, ${HIP_Y}, 0.0) + rotX(left ? legL : legR) * (p - vec3(0.0, ${HIP_Y}, 0.0));
    } else if (part == 9.0) { // the gown swings a little with the stride
      float k = clamp((${WAIST_Y} - p.y) / 0.7, 0.0, 1.0);
      p.z += k * 0.07 * sw * amt; p.x += k * 0.025 * cos(ph) * amt;
    } else if (part != 6.0) {
      if (part == 7.0 || part == 8.0) {
        vec3 e = vec3(left ? ${SHOULDER_X} : -${SHOULDER_X}, ${ELBOW_Y}, 0.0);
        p = e + rotX(left ? elL : elR) * (p - e);
      }
      if (part == 3.0 || part == 4.0 || part == 7.0 || part == 8.0) {
        vec3 s = vec3(left ? ${SHOULDER_X} : -${SHOULDER_X}, ${SHOULDER_Y}, 0.0);
        p = s + rotZ(left ? roll : -roll) * rotX(left ? shL : shR) * (p - s);
      }
      if (part == 5.0) {
        vec3 n = vec3(0.0, ${NECK_Y}, 0.0);
        p = n + rotX(nod) * (p - n) * aStyle.z;
      }
      vec3 w = vec3(0.0, ${WAIST_Y}, 0.0);
      p = w + rotX(bend) * (p - w);
    }
    p.y += bob;
    return p;
  }
`;

const COLOR_GLSL = /* glsl */ `
  attribute vec4 aLook;  // body + 64 legs, skin + 64 hair, hat + 64 apron, winter hat + 64 cape
  attribute vec3 aCloth; // the family's colour
  uniform vec3 uPal[${PAL_HEX.length}];
  vec3 palette(float i) { return i < 0.5 ? aCloth : uPal[int(i)]; }
`;

function patch(shader: THREE.WebGLProgramParametersWithUniforms, colour: boolean) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = POSE_GLSL + (colour ? COLOR_GLSL : '') + shader.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = posePerson(transformed);');
  if (colour) shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
    {
      float sl = aPart.y;
      if (sl > 0.5) {
        float i = sl < 1.5 ? mod(aLook.x, 64.0) : sl < 2.5 ? floor(aLook.x / 64.0) : sl < 3.5 ? mod(aLook.y, 64.0)
          : sl < 4.5 ? floor(aLook.y / 64.0) : sl < 5.5 ? (uWinter > 0.5 ? mod(aLook.w, 64.0) : mod(aLook.z, 64.0))
          : sl < 6.5 ? floor(aLook.z / 64.0) : floor(aLook.w / 64.0);
        vColor.rgb = color.rgb * palette(i);
      }
    }`);
}

function makeMaterials() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, flatShading: true, vertexColors: true });
  mat.onBeforeCompile = (s) => patch(s, true);
  mat.customProgramCacheKey = () => 'people';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => patch(s, false);
  depth.customProgramCacheKey = () => 'people-depth';
  return { mat, depth };
}

// ------------------------------------------------------------------ looks
export interface PersonInfo { id: number; familyId: number; age?: number; male?: boolean; role?: string | null }
/** Per instance: style = summer pieces, winter pieces, head scale, stoop; look = packed palette indices (see COLOR_GLSL). */
interface Look { style: [number, number, number, number]; look: [number, number, number, number]; tool: number }

const ROLE_TOOL: Record<string, number> = { soldier: G.axe, woodcutter: G.axe, builder: G.hammer, miner: G.pick, digger: G.pick, quarrier: G.pick, burner: G.axe, gravedigger: G.spade };

/** How someone looks, from who they are (deterministic by id). */
function lookOf(id: number, p: PersonInfo | undefined, flags: number): Look {
  const r = rng(id * 7 + 3);
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length) % a.length];
  const child = (flags & FLAG_CHILD) !== 0, youth = (flags & FLAG_YOUTH) !== 0;
  const male = p?.male ?? r() < 0.5;
  const age = p?.age ?? (child ? 5 : youth ? 11 : 30);
  const role = p?.role ?? null;
  const elder = age >= 55;
  const skin = pick(SKINS);
  let hair = pick(HAIRS);
  if (elder) hair = r() < 0.5 ? 13 : 14; else if (age > 42 && r() < 0.4) hair = 13;
  let body = 0, legs = pick(HOSE), apron = pick(LINEN), hat = pick(WOOL), winterHat = pick(WOOL);
  let m = bit(G.hair);
  let gown = !male;
  let head: number = G.always;
  if (child || youth) {
    head = male ? (r() < 0.25 ? G.cap : r() < 0.3 ? G.hood : 0) : (r() < 0.45 ? G.coif : 0);
    if (!male && !head) m |= bit(G.plait);
    if (head === G.coif) hat = pick(LINEN);
  } else if (male) {
    const x = r();
    head = x < 0.3 ? 0 : x < 0.55 ? G.hood : x < 0.82 ? G.cap : G.straw;
    if (age > 22 && r() < (elder ? 0.75 : 0.4)) m |= bit(G.beard);
  } else {
    const x = r();
    head = age > 17 ? (x < 0.55 ? G.veil : x < 0.92 ? G.coif : 0) : (x < 0.5 ? G.coif : 0);
    hat = pick(LINEN);
    if (!head) m |= bit(G.plait);
  }
  switch (role) {
    case 'farmer': head = G.straw; break;
    case 'woodcutter': case 'burner': case 'gravedigger': head = G.hood; if (role !== 'woodcutter') { hat = 26; legs = 27; } break;
    case 'builder': head = G.cap; m |= bit(G.apron); apron = 23; break;
    case 'smith': case 'smelter': m |= bit(G.apron) | bit(G.bib); apron = 24; if (male) head = r() < 0.5 ? 0 : G.cap; hat = 17; break;
    case 'miner': case 'digger': case 'quarrier': head = G.cap; hat = 24; m |= bit(G.apron); apron = 23; legs = 28; break;
    case 'baker': case 'miller': m |= bit(G.apron) | bit(G.bib); apron = 20; head = male ? G.cap : G.coif; hat = 20; break;
    case 'healer': m |= bit(G.apron); apron = 20; if (!male) { head = G.veil; hat = 20; } break;
    case 'priest': gown = true; body = r() < 0.6 ? 25 : 26; head = G.hood; hat = 0; m &= ~bit(G.beard); break;
    case 'trader': head = G.cap; hat = 29; break;
    case 'carter': head = male ? G.cap : G.coif; hat = male ? 29 : 20; m |= bit(G.apron); apron = 23; break;
    case 'soldier': head = G.cap; hat = 17; body = 0; legs = 28; m |= bit(G.apron); apron = 23; if (r() < 0.6) m |= bit(G.beard); break; // an iron cap, a leather jerkin over a tunic in their town's colour (army.ts)
  }
  if (head === G.straw) hat = pick([21, 22]);
  m |= bit(gown ? G.gown : G.tunic);
  if (head) m |= bit(head);
  if (head === G.hood) m |= bit(G.cape);
  if (head === G.hood || head === G.veil) m &= ~bit(G.plait);
  // Linen coifs and veils sit close over the head: the hair under them is hidden (it poked through), but a woman's
  // braid still hangs below a coif.
  if (head === G.veil || head === G.coif) m &= ~bit(G.hair);
  if (head === G.coif && !male && !child) m |= bit(G.plait);
  // Winter: a straw hat, a cap or a bare head give way to a woollen hood and cape; veils and coifs stay, with a cape.
  let w = m, cape = hat;
  if (head === G.hood) winterHat = hat;
  else if (!child) {
    if (head === G.straw || head === G.cap || head === 0) w = (w & ~bit(G.straw) & ~bit(G.cap) & ~bit(G.plait)) | bit(G.hood) | bit(G.cape);
    else { w |= bit(G.cape); winterHat = hat; cape = pick(WOOL); }
  } else winterHat = hat;
  if (head !== G.hood && (w & bit(G.hood))) cape = winterHat;
  const hs = child ? 1.42 : youth ? 1.16 : 1;
  const stoop = elder ? 0.14 + (age - 55) * 0.006 : 0;
  return {
    style: [m, w, hs, stoop],
    look: [body + 64 * legs, skin + 64 * hair, hat + 64 * apron, winterHat + 64 * cape],
    tool: role ? ROLE_TOOL[role] ?? 0 : 0,
  };
}

// ------------------------------------------------------------------ the crowd
const NEAR_DIST = 32; // metres from the camera: the detailed figure inside, the plain one beyond
interface Walker { x: number; z: number; ph: number; amt: number; at: number }

class Crowd {
  readonly mesh: THREE.InstancedMesh;
  private style: THREE.InstancedBufferAttribute;
  private anim: THREE.InstancedBufferAttribute;
  private look: THREE.InstancedBufferAttribute;
  private cloth: THREE.InstancedBufferAttribute;
  private slotId: Int32Array;
  private slotKey: (Look | null)[];
  private slotCol: Float32Array;
  n = 0;
  private lookDirty = false;
  constructor(geo: THREE.BufferGeometry, mats: { mat: THREE.Material; depth: THREE.Material }, private max: number) {
    const inst = (k: number) => new THREE.InstancedBufferAttribute(new Float32Array(max * k), k).setUsage(THREE.DynamicDrawUsage);
    this.style = inst(4); this.anim = inst(4); this.look = inst(4); this.cloth = inst(3);
    geo.setAttribute('aStyle', this.style); geo.setAttribute('aAnim', this.anim); geo.setAttribute('aLook', this.look); geo.setAttribute('aCloth', this.cloth);
    this.mesh = new THREE.InstancedMesh(geo, mats.mat, max);
    this.mesh.customDepthMaterial = mats.depth;
    this.mesh.castShadow = true; this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.slotId = new Int32Array(max).fill(-1);
    this.slotKey = new Array(max).fill(null);
    this.slotCol = new Float32Array(max * 3);
  }
  push(id: number, m: THREE.Matrix4, lk: Look, col: THREE.Color, ph: number, amt: number, pose: number, tool: boolean) {
    const i = this.n++;
    if (i >= this.max) { this.n = this.max; return; }
    this.mesh.setMatrixAt(i, m);
    const a = this.anim.array as Float32Array;
    a[i * 4] = ph; a[i * 4 + 1] = amt; a[i * 4 + 2] = pose; a[i * 4 + 3] = (id * 0.618) % 1;
    const c = this.slotCol;
    const toolBit = tool ? bit(lk.tool) : 0;
    const s = this.style.array as Float32Array;
    if (this.slotId[i] !== id || this.slotKey[i] !== lk || c[i * 3] !== col.r || c[i * 3 + 1] !== col.g || c[i * 3 + 2] !== col.b || s[i * 4] !== (lk.style[0] | toolBit)) {
      this.slotId[i] = id; this.slotKey[i] = lk;
      c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b;
      const l = this.look.array as Float32Array, cl = this.cloth.array as Float32Array;
      s[i * 4] = lk.style[0] | toolBit; s[i * 4 + 1] = lk.style[1] | toolBit; s[i * 4 + 2] = lk.style[2]; s[i * 4 + 3] = lk.style[3];
      l.set(lk.look, i * 4);
      // A gown is dyed a lighter, softer shade of the family's colour (so women read apart from the men of the family).
      const g = (lk.style[0] & bit(G.gown)) && lk.look[0] % 64 === 0 ? GOWN_TMP.copy(col).lerp(GOWN_TOWARD, 0.32) : col;
      cl[i * 3] = g.r; cl[i * 3 + 1] = g.g; cl[i * 3 + 2] = g.b;
      this.lookDirty = true;
    }
  }
  finish() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.anim.needsUpdate = true;
    if (this.lookDirty) { this.style.needsUpdate = this.look.needsUpdate = this.cloth.needsUpdate = true; this.lookDirty = false; }
    this.n = 0;
  }
}

const POSE_SHOULDER = 1, POSE_FRONT = 2, POSE_CHOP = 3, POSE_HAMMER = 4, POSE_STOOP = 5, POSE_DIG = 6, POSE_CART = 7;
const SHOULDER_LOADS = [2, 3, 4, 7, 8, 9]; // grain, flour, wood, charcoal, iron, tools (CARRY_CODES)
const STRIDE = 5.2; // walk phase per metre (a stride of about 1.2 m)

/** All the townsfolk: call begin(), then add() for each visible villager, then end(). */
export class People {
  private near: Crowd;
  private far: Crowd;
  private info = new Map<number, PersonInfo>();
  private looks = new Map<number, Look>();
  private walkers = new Map<number, Walker>();
  private camPos = new THREE.Vector3();
  private frustum = new THREE.Frustum();
  private projM = new THREE.Matrix4();
  private sphere = new THREE.Sphere(new THREE.Vector3(), 1.4);
  private now = 0;
  private dt = 0;
  private tmpM = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpS = new THREE.Vector3();
  private tmpP = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private winter = 0;
  private cull = false;

  constructor(scene: THREE.Scene, max: number) {
    const mats = makeMaterials();
    this.near = new Crowd(figureGeometry(true), mats, max);
    this.far = new Crowd(figureGeometry(false), mats, max);
    scene.add(this.near.mesh, this.far.mesh);
  }

  /** Who is who (from each state): age, sex and trade decide clothes and headwear. */
  setInfo(list: PersonInfo[]) {
    for (const p of list) {
      const o = this.info.get(p.id);
      if (!o || o.age !== p.age || o.role !== p.role || o.male !== p.male) { this.info.set(p.id, p); this.looks.delete(p.id); }
    }
  }

  begin(now: number, camera?: THREE.Camera) {
    this.dt = this.now ? Math.min(0.1, (now - this.now) / 1000) : 0;
    this.now = now;
    uniforms.uTime.value = now / 1000;
    // hats change with a hysteresis, so they don't flicker as the snow comes and goes
    const sn = snowUniform.value;
    if (sn > 0.3) this.winter = 1; else if (sn < 0.15) this.winter = 0;
    uniforms.uWinter.value = this.winter;
    if (camera) {
      camera.getWorldPosition(this.camPos);
      this.projM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(this.projM);
      this.cull = true;
    } else { this.camPos.set(0, 1e6, 0); this.cull = false; }
  }

  /** Where what someone carries goes: their figure's matrix, risen in the stride and bent at the waist with them. */
  readonly loadMatrix = new THREE.Matrix4();
  private bendM = new THREE.Matrix4();

  /** One visible villager. Sets loadMatrix. */
  add(id: number, x: number, z: number, heading: number, flags: number, scale: number, col: THREE.Color) {
    let w = this.walkers.get(id);
    if (!w) { w = { x, z, ph: (id * 2.39) % 6.28, amt: 0, at: this.now }; this.walkers.set(id, w); }
    const d = Math.hypot(x - w.x, z - w.z);
    const dt = this.dt || 0.016;
    if (d > 4) w.amt = 0; // a jump (a frame skipped, or going out of a door): don't stride across it
    else {
      const speed = d / dt;
      const target = speed > 0.25 ? 1 : 0;
      w.amt += (target - w.amt) * Math.min(1, dt * (target ? 8 : 5));
      w.ph += Math.min(d * STRIDE / scale, dt * 15);
    }
    w.x = x; w.z = z; w.at = this.now;
    this.sphere.center.set(x, 0.8, z);
    const culled = this.cull && !this.frustum.intersectsSphere(this.sphere);

    let lk = this.looks.get(id);
    if (!lk) { lk = lookOf(id, this.info.get(id), flags); this.looks.set(id, lk); }
    const work = (flags >> WORK_SHIFT) & 3, carry = (flags >> 2) & 15;
    let pose = 0;
    if (work === WORK_SWING) pose = lk.tool === G.hammer ? POSE_HAMMER : POSE_CHOP;
    else if (work === WORK_STOOP) pose = POSE_STOOP;
    else if (work === WORK_DIG) pose = POSE_DIG;
    else if (flags & FLAG_CART) pose = POSE_CART;
    else if (carry) pose = SHOULDER_LOADS.includes(carry) ? POSE_SHOULDER : POSE_FRONT;
    const tool = work !== 0 && work !== WORK_STOOP && lk.tool !== 0 && !(work === WORK_DIG && lk.tool !== G.spade);
    const amt = pose >= POSE_CHOP && pose <= POSE_DIG ? 0 : w.amt * (lk.style[3] > 0 ? 0.75 : 1);

    this.tmpQ.setFromAxisAngle(this.up, heading);
    this.tmpS.setScalar(scale);
    this.tmpM.compose(this.tmpP.set(x, 0, z), this.tmpQ, this.tmpS);
    // the same rise and waist bend as the shader's (the sway of work left out)
    const bend = lk.style[3] + 0.06 * amt + (pose === POSE_STOOP ? 0.95 : pose === POSE_DIG ? 0.45 : pose === POSE_CHOP || pose === POSE_HAMMER ? 0.15 : pose === POSE_CART ? 0.12 : 0);
    const rise = 0.035 * amt * Math.abs(Math.cos(w.ph));
    this.bendM.makeRotationX(bend).setPosition(0, WAIST_Y - Math.cos(bend) * WAIST_Y + rise, -Math.sin(bend) * WAIST_Y);
    this.loadMatrix.multiplyMatrices(this.tmpM, this.bendM);
    if (culled) return;
    const near = this.camPos.distanceToSquared(this.tmpP) < NEAR_DIST * NEAR_DIST;
    (near ? this.near : this.far).push(id, this.tmpM, lk, col, w.ph, amt, pose, tool);
  }

  end() {
    this.near.finish(); this.far.finish();
    // forget people not seen for a while (died, left)
    if (this.walkers.size > 2000 || Math.random() < 0.01) for (const [id, w] of this.walkers) if (this.now - w.at > 5000) { this.walkers.delete(id); this.looks.delete(id); }
  }
}
