// Trees and undergrowth in the kit's hand-made look: tiered pines and spruces, oaks, beeches and birches with
// clustered canopies, bushes, ferns, rocks, stumps, reeds by the water and meadow flowers. Each shape is one
// InstancedMesh (a draw call, and one more for shadows if it casts), and they all share one shader program:
// colours are baked into the vertices, leaves take a per-species seasonal tint, and in autumn and winter the
// canopies shrink towards their branches (bare-ish trees) and the flowers go. No per-frame CPU work but uniforms.
//
// Trees are kept as positions so building sites can clear them (clearTrees).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CROSSINGS, RIVER, ROAD_ON, fbm, groundHeight, noise2, riverAt, smoothstep } from '../sim/terrain';
import { withSnow } from './snow';
import { FIELD, farField, fieldAngle, fieldCell, forestAt } from './terrain';

// Leaf kinds (attribute aLeaf): 0 wood, bark and stone (baked colour); 1 leaves (seasonal tint, shrink in winter);
// 2 needles (evergreen tint); 3 petals (coloured per clump, gone after summer).
const WOOD = 0, LEAF = 1, NEEDLE = 2, PETAL = 3;

// ---------------------------------------------------------------- the builder
class Veg {
  private parts: THREE.BufferGeometry[] = [];
  private seed: number;
  constructor(seed = 1) { this.seed = seed; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  /** Add a part: `hex` is baked (wood) or a shade of white (leaves, tinted later); `center` is what it shrinks towards. */
  add(g: THREE.BufferGeometry, leaf: number, hex: number, shade = 1, jitter = 0.06, center: [number, number, number] = [0, 0, 0]) {
    const g2 = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(g2.attributes)) if (k !== 'position' && k !== 'normal') g2.deleteAttribute(k);
    const n = g2.attributes.position.count, col = new Float32Array(n * 3), lf = new Float32Array(n), cen = new Float32Array(n * 3);
    const c = new THREE.Color(leaf === LEAF || leaf === NEEDLE || leaf === PETAL ? 0xffffff : hex);
    for (let q = 0; q < n; q += 3) {
      const v = shade * (1 + jitter * (this.rnd() * 2 - 1));
      for (let i = q; i < Math.min(n, q + 3); i++) {
        col[i * 3] = c.r * v; col[i * 3 + 1] = c.g * v; col[i * 3 + 2] = c.b * v;
        lf[i] = leaf; cen[i * 3] = center[0]; cen[i * 3 + 1] = center[1]; cen[i * 3 + 2] = center[2];
      }
    }
    g2.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g2.setAttribute('aLeaf', new THREE.BufferAttribute(lf, 1));
    g2.setAttribute('aCenter', new THREE.BufferAttribute(cen, 3));
    this.parts.push(g2);
    return this;
  }
  trunk(r0: number, r1: number, h: number, hex: number, seg = 6, lean = 0) {
    const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, true).translate(0, h / 2, 0); // open: the ends are never seen
    if (lean) g.rotateZ(lean);
    return this.add(g, WOOD, hex, 1, 0.08);
  }
  /** A clump of leaves: a flat-shaded blob squashed a little, that shrinks to its own centre in winter. */
  blob(x: number, y: number, z: number, r: number, shade: number, sy = 0.85, detail = 0) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    g.rotateY(this.rnd() * 6).rotateX((this.rnd() - 0.5) * 0.5).scale(1, sy, 1).translate(x, y, z);
    return this.add(g, LEAF, 0xffffff, shade, 0.1, [x, y - r * 0.3, z]);
  }
  tier(y: number, r: number, h: number, shade: number, seg = 7) {
    const g = new THREE.ConeGeometry(r, h, seg, 1, true).rotateY(this.rnd() * 6).translate(0, y + h / 2, 0); // no base: seen from above
    return this.add(g, NEEDLE, 0xffffff, shade, 0.1, [0, y, 0]);
  }
  branch(a: [number, number, number], b: [number, number, number], r: number, hex: number) {
    const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = v.length();
    const g = new THREE.CylinderGeometry(r * 0.6, r, len, 4, 1, true).translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize())).translate(...a);
    return this.add(g, WOOD, hex, 1, 0.06);
  }
  geometry() {
    const g = mergeGeometries(this.parts)!;
    g.computeBoundingSphere();
    return g;
  }
}

const BARK = 0x4e3a2a, BARK_GREY = 0x6f6a5e, BIRCH = 0xd9d4c6;
const SHAPES = {
  pine() {
    const v = new Veg(3); v.trunk(0.2, 0.11, 2.6, BARK);
    for (let t = 0; t < 4; t++) v.tier(0.95 + t * 1.05, 1.8 - t * 0.37, 1.85 - t * 0.18, 0.8 + t * 0.08);
    v.tier(5.0, 0.42, 1.0, 1.12, 6);
    return v.geometry();
  },
  spruce() {
    const v = new Veg(5); v.trunk(0.18, 0.1, 2.2, BARK);
    for (let t = 0; t < 6; t++) v.tier(0.6 + t * 0.8, 1.3 - t * 0.17, 1.45 - t * 0.08, 0.78 + t * 0.06, 6);
    v.tier(5.35, 0.3, 1.0, 1.1, 5);
    return v.geometry();
  },
  oak() {
    const v = new Veg(7); v.trunk(0.34, 0.22, 2.7, BARK, 7);
    v.branch([0, 2.1, 0], [1.0, 3.3, 0.4], 0.13, BARK).branch([0, 2.3, 0], [-0.9, 3.4, -0.4], 0.12, BARK);
    for (const [x, y, z, r, s] of [[0, 3.95, 0, 1.6, 1.0], [1.2, 3.5, 0.45, 1.15, 0.84], [-1.15, 3.55, -0.4, 1.2, 0.82], [0.0, 3.4, -1.2, 1.05, 0.8],
      [0.35, 4.85, 0.2, 1.05, 1.12]] as const) v.blob(x, y, z, r, s);
    return v.geometry();
  },
  beech() {
    const v = new Veg(9); v.trunk(0.26, 0.17, 3.2, BARK_GREY, 7);
    v.branch([0, 2.6, 0], [0.7, 3.9, 0.2], 0.1, BARK_GREY).branch([0, 2.8, 0], [-0.6, 4.1, -0.3], 0.1, BARK_GREY);
    for (const [x, y, z, r, s, sy] of [[0, 4.5, 0, 1.55, 1.0, 1.25], [0.85, 3.7, 0.35, 1.1, 0.84, 1], [-0.8, 3.8, -0.45, 1.05, 0.82, 1],
      [0, 5.8, 0, 0.95, 1.12, 1.1], [-0.25, 3.6, 0.9, 0.95, 0.86, 1]] as const) v.blob(x, y, z, r, s, sy);
    return v.geometry();
  },
  birch() {
    const v = new Veg(11); v.trunk(0.15, 0.08, 4.4, BIRCH, 6, 0.04);
    for (const y of [0.8, 1.9, 3.0]) v.add(new THREE.CylinderGeometry(0.135, 0.14, 0.09, 6, 1, true).translate(0.02, y, 0), WOOD, 0x2a2622, 1, 0.05);
    for (const [x, y, z, r, s, sy] of [[0.1, 4.5, 0, 0.95, 1.06, 1.5], [0.55, 3.7, 0.2, 0.72, 0.9, 1.3], [-0.4, 3.9, -0.25, 0.7, 0.88, 1.3], [0.05, 3.4, 0.5, 0.6, 0.84, 1.2]] as const) v.blob(x, y, z, r, s, sy);
    return v.geometry();
  },
  farPine() {
    const v = new Veg(13); v.trunk(0.22, 0.12, 1.6, BARK, 3);
    v.tier(1.1, 1.8, 2.6, 0.82, 5); v.tier(2.9, 1.15, 2.3, 1.0, 5);
    return v.geometry();
  },
  farBroad() {
    const v = new Veg(15); v.trunk(0.3, 0.2, 2.4, BARK, 3);
    v.blob(0, 4.1, 0, 2.0, 0.95, 1.05);
    return v.geometry();
  },
  hedge() {
    // A length of hedge along x (1 m long before scaling), lumpy on top.
    const v = new Veg(29);
    v.blob(0, 0.55, 0, 0.75, 0.95, 0.85);
    return (() => { const g = v.geometry(); g.scale(1.9, 1, 0.9); return g; })();
  },
  bush() {
    const v = new Veg(17);
    v.blob(0, 0.45, 0, 0.62, 0.9, 0.8).blob(0.5, 0.35, 0.2, 0.46, 0.84, 0.8).blob(-0.35, 0.4, -0.3, 0.48, 0.95, 0.85).blob(0.1, 0.75, -0.1, 0.4, 1.08, 0.8);
    return v.geometry();
  },
  rock() {
    const v = new Veg(19);
    v.add(new THREE.DodecahedronGeometry(0.7).scale(1.3, 0.62, 1).rotateY(0.7).translate(0, 0.15, 0), WOOD, 0x8b877c, 1, 0.14);
    v.add(new THREE.DodecahedronGeometry(0.38).scale(1.1, 0.7, 1).translate(0.85, 0.05, 0.35), WOOD, 0x7e7a70, 1, 0.14);
    return v.geometry();
  },
  stump() {
    const v = new Veg(21);
    v.add(new THREE.CylinderGeometry(0.3, 0.38, 0.5, 8).translate(0, 0.25, 0), WOOD, BARK, 1, 0.08);
    v.add(new THREE.CylinderGeometry(0.27, 0.27, 0.04, 8).translate(0, 0.51, 0), WOOD, 0xb08a5a, 1, 0.05);
    v.add(new THREE.CylinderGeometry(0.16, 0.16, 1.9, 6).rotateZ(Math.PI / 2).rotateY(0.6).translate(1.1, 0.15, 0.6), WOOD, 0x5a4432, 1, 0.08); // a felled log
    return v.geometry();
  },
  fern() {
    const v = new Veg(23);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + v.rnd() * 0.4, len = 0.8 + v.rnd() * 0.35;
      const g = new THREE.ConeGeometry(0.16, len, 3, 1, true).scale(1, 1, 0.35).translate(0, len / 2, 0).rotateX(1.0 + v.rnd() * 0.25).rotateY(a);
      v.add(g, LEAF, 0xffffff, 0.85 + v.rnd() * 0.25, 0.08, [0, 0, 0]);
    }
    return v.geometry();
  },
  reeds() {
    const v = new Veg(25);
    for (let i = 0; i < 9; i++) {
      const a = v.rnd() * 6.28, r = v.rnd() * 0.55, h = 1.0 + v.rnd() * 0.8;
      const g = new THREE.ConeGeometry(0.05, h, 3, 1, true).translate(0, h / 2, 0).rotateX((v.rnd() - 0.5) * 0.35).rotateZ((v.rnd() - 0.5) * 0.35).translate(Math.cos(a) * r, 0, Math.sin(a) * r);
      v.add(g, LEAF, 0xffffff, 0.85 + v.rnd() * 0.3, 0.06, [Math.cos(a) * r, 0, Math.sin(a) * r]);
      if (i % 4 === 0) v.add(new THREE.CylinderGeometry(0.055, 0.055, 0.24, 4, 1, true).translate(Math.cos(a) * r, h * 0.82, Math.sin(a) * r), WOOD, 0x5a3a22, 1, 0.05);
    }
    return v.geometry();
  },
  flowers() {
    const v = new Veg(27);
    v.add(new THREE.ConeGeometry(0.45, 0.32, 5, 1, true).translate(0, 0.16, 0), LEAF, 0xffffff, 0.85, 0.12, [0, 0, 0]); // a tuft of leaves
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.28 + v.rnd(), r = 0.15 + v.rnd() * 0.45, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.28 + v.rnd() * 0.16;
      v.add(new THREE.OctahedronGeometry(0.07 + v.rnd() * 0.03).scale(1, 0.6, 1).translate(x, h, z), PETAL, 0xffffff, 1, 0.08, [x, 0, z]);
    }
    return v.geometry();
  },
};

// ---------------------------------------------------------------- seasons
type Four<T> = [T, T, T, T];
/** Per shape: leaf colour by season (spring, summer, autumn, winter), needles, and how full the leaves are. */
interface Look { leaf: Four<number>; needle?: Four<number>; full?: Four<number>; petals?: Four<number> }
const OAK: Look = { leaf: [0x7ea644, 0x4f7a2c, 0xa8642c, 0x5a4e44], full: [0.96, 1, 0.9, 0.36] };
const LOOKS: Record<keyof typeof SHAPES, Look> = {
  pine: { leaf: OAK.leaf, needle: [0x34552f, 0x2f4d2b, 0x31492d, 0x2c4430] },
  spruce: { leaf: OAK.leaf, needle: [0x2b4a37, 0x284534, 0x2a4434, 0x284034] },
  oak: OAK,
  beech: { leaf: [0x8ebb4c, 0x5a8834, 0xc07a2e, 0x7a5a42], full: [0.95, 1, 0.92, 0.55] }, // beech keeps its brown leaves
  birch: { leaf: [0xa0c656, 0x78a440, 0xe0b440, 0x7a6a58], full: [0.92, 1, 0.85, 0.3] },
  farPine: { leaf: OAK.leaf, needle: [0x34552f, 0x2f4d2b, 0x31492d, 0x2c4430] },
  farBroad: { leaf: [0x7ea644, 0x507c2e, 0xae7432, 0x5e544c], full: [0.96, 1, 0.92, 0.5] },
  bush: { leaf: [0x6f9a3c, 0x4a7430, 0x9a6a2c, 0x5e5040], full: [0.95, 1, 0.9, 0.6] },
  hedge: { leaf: [0x5e8a36, 0x41682a, 0x80602a, 0x55483a], full: [1, 1, 0.95, 0.8] },
  rock: { leaf: OAK.leaf },
  stump: { leaf: OAK.leaf },
  fern: { leaf: [0x6fa040, 0x4f8432, 0xa8702c, 0x8a5a36], full: [0.85, 1, 0.95, 0.55] }, // bracken goes rust-brown
  reeds: { leaf: [0x7a9a48, 0x6a8a3e, 0xb09a58, 0xc0b080], full: [0.8, 1, 1, 0.9] },
  flowers: { leaf: [0x6a9a3a, 0x5a8a34, 0x7a7a3a, 0x6a6048], full: [1, 1, 0.8, 0.5], petals: [1, 1, 0, 0] },
};

function vegMaterial(look: Look) {
  const u = {
    uLeafTint: { value: new THREE.Color(look.leaf[0]) },
    uNeedleTint: { value: new THREE.Color((look.needle ?? look.leaf)[0]) },
    uLeafScale: { value: 1 },
    uFlowerScale: { value: 1 },
  };
  const vert = (src: string) => 'attribute float aLeaf;\nattribute vec3 aCenter;\nuniform float uLeafScale;\nuniform float uFlowerScale;\n' + src.replace('#include <begin_vertex>', `#include <begin_vertex>
    {
      float vegS = (aLeaf > 0.5 && aLeaf < 1.5) ? uLeafScale : (aLeaf > 2.5 ? uFlowerScale : 1.0);
      transformed = aCenter + (transformed - aCenter) * vegS;
    }`);
  const mat = withSnow(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true, vertexColors: true }), -0.22, { cover: 0.85 }); // snow on the tops of things, the green still showing under it
  const snowCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    snowCompile.call(mat, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'uniform vec3 uLeafTint;\nuniform vec3 uNeedleTint;\n' + vert(sh.vertexShader).replace('#include <color_vertex>', `
      vColor = vec4(color, 1.0);
      #ifdef USE_INSTANCING_COLOR
        vec3 ic = instanceColor.rgb;
      #else
        vec3 ic = vec3(1.0);
      #endif
      if (aLeaf < 0.5) vColor.rgb *= mix(vec3(1.0), ic, 0.3);
      else if (aLeaf < 1.5) vColor.rgb *= uLeafTint * ic;
      else if (aLeaf < 2.5) vColor.rgb *= uNeedleTint * mix(vec3(1.0), ic, 0.6);
      else vColor.rgb *= ic;`);
  };
  const key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key.call(mat) + '_veg';
  // Shadows follow the leaves (a bare winter tree casts a thinner shadow).
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, u); sh.vertexShader = vert(sh.vertexShader); };
  depth.customProgramCacheKey = () => 'vegDepth';
  return { mat, depth, u, look };
}

// ---------------------------------------------------------------- placement
type ShapeName = keyof typeof SHAPES;
interface Inst { x: number; z: number; s: number; ry: number; tint: THREE.Color; sx?: number; sy?: number }
function mulberry(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function roadOnDist(x: number, z: number) {
  let best = Infinity;
  for (let k = 0; k + 1 < ROAD_ON.length; k++) {
    const [ax, az] = ROAD_ON[k], [bx, bz] = ROAD_ON[k + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}
/** Inside this, trees are drawn in full and cast shadows; beyond, simpler trees without. */
const NEAR = 128;

export interface Vegetation {
  group: THREE.Group;
  clear(x: number, z: number, w: number, d: number): void;
  season(idx: number, next: number, f: number): void;
  /** An empty instanced mesh of one of the countryside's shapes, in its seasonal material (for woodcutters' stands). */
  makeMesh(shape: 'pine' | 'oak' | 'birch' | 'stump', max: number): THREE.InstancedMesh;
}

export function buildVegetation(avoid: (x: number, z: number) => boolean): Vegetation {
  const rand = mulberry(11);
  const lists = Object.fromEntries(Object.keys(SHAPES).map((k) => [k, [] as Inst[]])) as Record<ShapeName, Inst[]>;
  const leafTint = () => { const c = new THREE.Color(1, 1, 1); c.r = 0.88 + rand() * 0.26; c.g = 0.9 + rand() * 0.16; c.b = 0.82 + rand() * 0.24; return c.multiplyScalar(0.92 + rand() * 0.14); };
  const put = (shape: ShapeName, x: number, z: number, s: number, extra: Partial<Inst> = {}) => lists[shape].push({ x, z, s, ry: rand() * Math.PI * 2, tint: leafTint(), ...extra });

  const blocked = (x: number, z: number, bank: number) => {
    if (avoid(x, z)) return true;
    if (riverAt(x, z).bank < bank) return true;
    if (CROSSINGS.some((c) => Math.hypot(x - c.x, z - c.z) < c.hw + 4.5)) return true; // keep the ways across clear
    return x > 60 && roadOnDist(x, z) < 3.4;
  };

  // Trees: a jittered grid, fine near the town, coarse towards the horizon.
  const scatter = (cell: number, lo: number, hi: number, fn: (x: number, z: number) => void) => {
    for (let gz = -hi; gz < hi; gz += cell) for (let gx = -hi; gx < hi; gx += cell) {
      const x = gx + rand() * cell, z = gz + rand() * cell;
      const m = Math.max(Math.abs(x), Math.abs(z));
      if (m < lo || m >= hi || Math.hypot(x, z) > hi * 1.05) continue;
      fn(x, z);
    }
  };
  const tree = (x: number, z: number, near: boolean) => {
    const f = forestAt(x, z), r = Math.hypot(x * 0.8, z);
    const woodlot = x < -34 && x > -72 && Math.abs(z) < 32;
    let p = f * 0.9;
    if (r < 46 && !woodlot) p = 0.015; // the clearing the town stands in: a few trees
    else p = Math.max(p, 0.035); // a tree or two in every meadow
    if (rand() > p) return;
    if (blocked(x, z, 1.8)) return;
    if (!near && farField(x, z, 1)) return; // not in the middle of someone's field
    const h = groundHeight(x, z);
    const cone = 0.38 + smoothstep(2, 26, h) * 0.45 + (z < -85 ? 0.2 : 0) + (fbm(x * 0.02, z * 0.02, 61) - 0.5) * 0.8;
    const s = (near ? 0.85 + rand() * 0.55 : 1.05 + rand() * 0.75) * (woodlot ? 1.05 : 1);
    if (near) {
      const bank = riverAt(x, z).bank;
      if (rand() < cone + (woodlot ? 0.15 : 0)) put(rand() < 0.55 ? 'pine' : 'spruce', x, z, s, { sy: 0.9 + rand() * 0.35 });
      else if ((bank < 10 || f < 0.35) && rand() < 0.45) put('birch', x, z, s * 0.95, { sy: 0.9 + rand() * 0.25 });
      else put(rand() < 0.55 ? 'oak' : 'beech', x, z, s, { sy: 0.88 + rand() * 0.24 });
    } else put(rand() < cone ? 'farPine' : 'farBroad', x, z, s, { sy: 0.85 + rand() * 0.4 });
  };
  scatter(3.4, 0, NEAR, (x, z) => tree(x, z, true));
  scatter(10.5, NEAR, 470, (x, z) => tree(x, z, false));

  // Undergrowth, near the town only.
  scatter(4.2, 0, NEAR, (x, z) => {
    const f = forestAt(x, z), r = Math.hypot(x * 0.8, z), bank = riverAt(x, z).bank;
    const inClearing = r < 44 && !(x < -34 && x > -72 && Math.abs(z) < 32);
    const u = rand();
    if (f > 0.45 && u < 0.4) { if (!blocked(x, z, 1)) put('fern', x, z, 0.8 + rand() * 0.6); return; }
    if (f > 0.15 && f < 0.75 && u < 0.5) { if (!blocked(x, z, 1)) put('bush', x, z, 0.8 + rand() * 0.7, { sy: 0.8 + rand() * 0.4 }); return; }
    if (bank > 0.6 && bank < 5 && u < 0.35) { if (!blocked(x, z, 0.6)) put(rand() < 0.6 ? 'bush' : 'rock', x, z, 0.7 + rand() * 0.6); return; }
    if (u < (inClearing ? 0.004 : 0.04)) { if (!blocked(x, z, 1)) put('rock', x, z, 0.5 + rand() * 0.9, { sy: 0.7 + rand() * 0.6 }); return; }
    if (x < -34 && x > -72 && Math.abs(z) < 32 && u < 0.14) { if (!blocked(x, z, 1)) put('stump', x, z, 0.85 + rand() * 0.3); return; }
    // Meadow flowers in drifts.
    const drift = noise2(x * 0.06, z * 0.06, 71);
    if (f < 0.4 && drift > 0.64 && u < 0.4) {
      const n = 1 + Math.floor(rand() * 2);
      for (let i = 0; i < n; i++) {
        const fx = x + (rand() - 0.5) * 3, fz = z + (rand() - 0.5) * 3;
        if (blocked(fx, fz, 1.2) || (inClearing && Math.hypot(fx, fz) < 10)) continue;
        const pal = [0xfbf8ee, 0xffe060, 0xf6c0d0, 0xb8b0f0, 0xfbf8ee, 0xffe060, 0xfff0a0]; // daisies, buttercups, campion, scabious
        put('flowers', fx, fz, 0.8 + rand() * 0.5, { tint: new THREE.Color(pal[Math.floor(noise2(x * 0.11, z * 0.11, 72) * 6.99 + rand() * 0.6) % pal.length]) });
      }
    }
  });
  // Hedgerows round the fields on the far slopes: walk each field line, a length of hedge every few metres.
  for (let sector = -3; sector < 3; sector++) {
    const a = fieldAngle(Math.cos(sector * 1.1 + 0.5), Math.sin(sector * 1.1 + 0.5)), ca = Math.cos(a), sa = Math.sin(a);
    const R = FIELD.rOut + 40;
    for (const along of [0, 1]) {
      const step = along ? FIELD.v : FIELD.u;
      for (let line = Math.floor(-R / step); line <= R / step; line++) for (let t = -R; t < R; t += 3.2) {
        const u = along ? t : line * step, v = along ? line * step : t;
        const x = u * ca - v * sa, z = u * sa + v * ca;
        if (Math.floor(Math.atan2(z, x) / 1.1) !== sector) continue;
        const r = Math.hypot(x, z);
        if (r < FIELD.rIn || r > FIELD.rOut) continue;
        // Only between fields (not out in open pasture), and not where the land is wooded or steep.
        const ci = along ? Math.floor(u / FIELD.u) : line, cj = along ? line : Math.floor(v / FIELD.v);
        const sides = along ? [fieldCell(ci, cj), fieldCell(ci, cj - 1)] : [fieldCell(ci, cj), fieldCell(ci - 1, cj)];
        if (!sides[0] && !sides[1]) continue;
        if (forestAt(x, z) > 0.4 || riverAt(x, z).bank < 3 || roadOnDist(x, z) < 4) continue;
        const h0 = groundHeight(x, z), h1 = groundHeight(x + 3, z);
        if (Math.abs(h1 - h0) > 1.5) continue;
        if (rand() < 0.08) continue; // gaps and gateways
        const dirA = along ? a : a + Math.PI / 2;
        put('hedge', x, z, 1.3 + rand() * 0.4, { ry: -dirA, sy: 0.8 + rand() * 0.4 });
        if (rand() < 0.06) put('farBroad', x, z, 0.9 + rand() * 0.4); // a hedgerow oak
      }
    }
  }

  // Reeds at the water's edge, in clumps with gaps.
  for (let k = 0; k < RIVER.x.length; k++) {
    const x0 = RIVER.x[k], z0 = RIVER.z[k];
    if (Math.max(Math.abs(x0), Math.abs(z0)) > NEAR + 10) continue;
    for (const side of [-1, 1]) {
      if (noise2(RIVER.s[k] * 0.08, side * 3, 81) < 0.5 || rand() < 0.35) continue;
      const k1 = Math.min(RIVER.x.length - 1, k + 1), tx = RIVER.x[k1] - x0, tz = RIVER.z[k1] - z0, l = Math.hypot(tx, tz) || 1;
      const hit = riverAt(x0, z0), off = hit.hw + 0.1 + rand() * 0.6;
      const x = x0 - (tz / l) * off * side, z = z0 + (tx / l) * off * side;
      if (avoid(x, z) || (x > 60 && roadOnDist(x, z) < 4) || CROSSINGS.some((c) => Math.abs(RIVER.s[k] - c.s) < c.half + 2.5)) continue;
      put('reeds', x, z, 0.8 + rand() * 0.5);
    }
  }

  // ------------------------------------------------------------ meshes
  const group = new THREE.Group();
  type Batch = { name: ShapeName; mesh: THREE.InstancedMesh; mat: ReturnType<typeof vegMaterial>; list: Inst[] };
  const meshes: Batch[] = [];
  const tmp = new THREE.Object3D();
  const CASTS: ShapeName[] = ['pine', 'spruce', 'oak', 'beech', 'birch', 'rock', 'stump'];
  /** Only things around the town cast shadows (the sun's shadow camera never looks further out). */
  const SHADOWS = 90;
  for (const name of Object.keys(SHAPES) as ShapeName[]) {
    if (!lists[name].length) continue;
    const m = vegMaterial(LOOKS[name]);
    const geo = SHAPES[name]();
    const casts = CASTS.includes(name);
    const near = (t: Inst) => Math.max(Math.abs(t.x), Math.abs(t.z)) < SHADOWS;
    const parts = casts ? [lists[name].filter(near), lists[name].filter((t) => !near(t))] : [lists[name]];
    parts.forEach((list, pi) => {
      if (!list.length) return;
      const mesh = new THREE.InstancedMesh(geo, m.mat, list.length);
      list.forEach((t, i) => {
        const y = groundHeight(t.x, t.z) - (name === 'rock' ? 0.1 : 0.05) * t.s;
        tmp.position.set(t.x, y, t.z);
        tmp.rotation.set(0, t.ry, 0);
        tmp.scale.set(t.s * (t.sx ?? 1), t.s * (t.sy ?? 1), t.s * (t.sx ?? 1));
        tmp.updateMatrix();
        mesh.setMatrixAt(i, tmp.matrix);
        mesh.setColorAt(i, t.tint);
      });
      mesh.castShadow = casts && pi === 0;
      mesh.receiveShadow = true;
      mesh.customDepthMaterial = m.depth;
      mesh.computeBoundingSphere();
      group.add(mesh);
      meshes.push({ name, mesh, mat: m, list });
    });
  }

  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  function clear(x: number, z: number, w: number, d: number) {
    for (const { name, mesh, list } of meshes) {
      const big = name === 'pine' || name === 'spruce' || name === 'oak' || name === 'beech' || name === 'birch';
      const m = big ? 1.5 : name === 'flowers' ? 0.8 : 0.6;
      let hit = false;
      list.forEach((t, i) => {
        if (Math.abs(t.x - x) < w / 2 + m && Math.abs(t.z - z) < d / 2 + m) { mesh.setMatrixAt(i, zero); hit = true; }
      });
      if (hit) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  const extra: ReturnType<typeof vegMaterial>[] = [];
  function makeMesh(shape: 'pine' | 'oak' | 'birch' | 'stump', max: number) {
    const m = vegMaterial(LOOKS[shape]);
    extra.push(m);
    const mesh = new THREE.InstancedMesh(SHAPES[shape](), m.mat, max);
    mesh.customDepthMaterial = m.depth; mesh.castShadow = true; mesh.receiveShadow = true; mesh.count = 0; mesh.frustumCulled = false;
    return mesh;
  }

  const ca = new THREE.Color(), cb = new THREE.Color();
  function season(idx: number, next: number, f: number) {
    for (const mat of [...meshes.map((b) => b.mat), ...extra]) {
      const L = mat.look;
      mat.u.uLeafTint.value.copy(ca.setHex(L.leaf[idx]).lerp(cb.setHex(L.leaf[next]), f));
      const nd = L.needle ?? L.leaf;
      mat.u.uNeedleTint.value.copy(ca.setHex(nd[idx]).lerp(cb.setHex(nd[next]), f));
      const full = L.full ?? [1, 1, 1, 1];
      mat.u.uLeafScale.value = full[idx] + (full[next] - full[idx]) * f;
      const pet = L.petals ?? [1, 1, 1, 1];
      mat.u.uFlowerScale.value = pet[idx] + (pet[next] - pet[idx]) * f;
    }
  }
  return { group, clear, season, makeMesh };
}
