// The countryside's ground and water: one merged, flat-shaded, vertex-coloured terrain mesh (the flat town square,
// rolling hills beyond it, a ring of ridges on the horizon), the river as one ribbon with a cheap animated shader,
// and the old road east running on past the signpost. Heights and the river come from src/sim/terrain.ts, so what
// is drawn is what the sim walks and builds on.
import * as THREE from 'three';
import { BANK_MARGIN, CROSSINGS, RIVER, ROAD_ON, fbm, groundHeight, noise2, riverAt, riverHalfWidth, riverLevel, smoothstep } from '../sim/terrain';
import { snowUniform, withSnow } from './snow';

/** How the ground's colour changes through the year (multiplies grass; earth, gravel and rock keep their colour). */
const GROUND_TINT = [0x6a8040, 0x68843c, 0x84744a, 0x6d6150];
/** Forest cover (0..1) at a place: shared with the trees so the forest floor is darker where they stand. */
export function forestAt(x: number, z: number) {
  const r = Math.hypot(x * 0.8, z);
  const woodlot = x < -34 && x > -72 && Math.abs(z) < 32 ? 1 - smoothstep(26, 32, Math.abs(z)) * 0.6 : 0; // the Thornes' woodlot
  const wild = smoothstep(0.42, 0.62, fbm(x * 0.017 + 40, z * 0.017, 21)) * smoothstep(44, 60, r);
  const far = smoothstep(160, 330, Math.hypot(x, z)) * 0.55; // the ridges are wooded
  return Math.min(1, Math.max(woodlot, wild + far * (0.4 + 0.6 * fbm(x * 0.01, z * 0.01, 5))));
}

// ---------------------------------------------------------------- terrain
/** Grid lines along one axis: 3 m over the town, finer where the river runs, wider and wider towards the horizon. */
function axis(fine: [number, number, number][], extent = 820) {
  const sp = (c: number) => {
    for (const [a, b, s] of fine) if (c >= a && c <= b) return s;
    const e = Math.abs(c) - 104;
    return e <= 0 ? 3 : Math.min(56, 3 + e * 0.14);
  };
  const out = [0];
  for (let c = 0; c < extent;) { c += sp(c + 0.01); out.push(c); }
  for (let c = 0; c > -extent;) { c -= sp(c - 0.01); out.unshift(c); }
  return out;
}

const col = new THREE.Color();
function lin(hex: number): [number, number, number] { col.setHex(hex); return [col.r, col.g, col.b]; }
const mix3 = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const G_DRY = lin(0x8a8a48), G_BASE = lin(0x6a8040), G_LIGHT = lin(0x839a4a), G_DARK = lin(0x56723a), G_LUSH = lin(0x4f6c34), G_FOREST = lin(0x4a6234);
const G_HEATH = lin(0x6e6a48), EARTH = lin(0x7a6449), ROCK = lin(0x8a8478), GRAVEL = lin(0x9a8d72), MUD = lin(0x6a5a44), BED = lin(0x5b4d3a);
const F_WHEAT = lin(0xa89a52), F_PLOUGH = lin(0x7a6248), F_HAY = lin(0x8f9a4e), F_PASTURE = lin(0x739046);
const G_REF = lin(GROUND_TINT[0]);

/** The patchwork of other people's fields on the far slopes: [colour, grass weight] or null. */
export const FIELD = { u: 46, v: 30, rIn: 112, rOut: 300 };
/** Which way the fields run in the sector of the countryside around (x, z). */
export function fieldAngle(x: number, z: number) { return 0.35 + Math.floor(Math.atan2(z, x) / 1.1) * 0.6; }
/** Is the field cell (i, j) in the sector at angle a ploughed or sown (rather than plain pasture)? */
export function fieldCell(i: number, j: number) { return noise2(i + 0.5, j + 0.5, 77) >= 0.35; }
export function farField(x: number, z: number, slopeY: number): [number[], number] | null {
  const r = Math.hypot(x, z);
  if (r < FIELD.rIn || r > FIELD.rOut || slopeY < 0.93 || forestAt(x, z) > 0.4) return null;
  const a = fieldAngle(x, z); // fields turn with the lie of the land
  const u = x * Math.cos(a) + z * Math.sin(a), v = -x * Math.sin(a) + z * Math.cos(a);
  const i = Math.floor(u / FIELD.u), j = Math.floor(v / FIELD.v);
  const e = Math.min(u / FIELD.u - i, 1 - (u / FIELD.u - i), v / FIELD.v - j, 1 - (v / FIELD.v - j));
  if (e < 0.04 || !fieldCell(i, j)) return null; // hedge lines and plain pasture
  const kind = noise2(i * 3.1 + 0.5, j * 1.7 + 0.5, 78);
  return kind < 0.3 ? [F_WHEAT, 0.25] : kind < 0.5 ? [F_PLOUGH, 0] : kind < 0.75 ? [F_HAY, 0.6] : [F_PASTURE, 1];
}

/** The meadow's seasonal tint (shared: the grass by the paths takes it too). */
export const grassTint = { value: new THREE.Vector3(1, 1, 1) };

export function buildTerrain() {
  const xs = axis([[86, 118, 1.8]]), zs = axis([[-82, -40, 1.4]]);
  const nx = xs.length, nz = zs.length;
  const H = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) H[j * nx + i] = groundHeight(xs[i], zs[j]);
  // Colour per vertex (smooth), with a little per-face jitter on the hills (flat-shaded kit look).
  const quads = (nx - 1) * (nz - 1);
  const pos = new Float32Array(quads * 18), clr = new Float32Array(quads * 18), grass = new Float32Array(quads * 6);
  const vcol = new Float32Array(nx * nz * 3), vgr = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = xs[i], z = zs[j], k = j * nx + i, h = H[k];
    // Slope from neighbouring heights.
    const hx = H[j * nx + Math.min(nx - 1, i + 1)] - H[j * nx + Math.max(0, i - 1)], dx = xs[Math.min(nx - 1, i + 1)] - xs[Math.max(0, i - 1)];
    const hz = H[Math.min(nz - 1, j + 1) * nx + i] - H[Math.max(0, j - 1) * nx + i], dz = zs[Math.min(nz - 1, j + 1)] - zs[Math.max(0, j - 1)];
    const gx = hx / dx, gz = hz / dz, slopeY = 1 / Math.sqrt(1 + gx * gx + gz * gz);
    const inTown = Math.max(Math.abs(x), Math.abs(z)) < 84;
    // Meadow: broad patches of lighter and darker grass, finer mottling, darker under the woods.
    const n1 = fbm(x * 0.03, z * 0.03, 31), n2 = noise2(x * 0.21, z * 0.21, 32);
    let c = mix3(G_BASE, n1 > 0.5 ? G_LIGHT : G_DARK, Math.min(1, Math.abs(n1 - 0.5) * 1.8));
    c = mix3(c, n2 > 0.5 ? G_LIGHT : G_DARK, Math.abs(n2 - 0.5) * 0.6);
    c = mix3(c, G_DRY, smoothstep(0.58, 0.75, fbm(x * 0.014 + 9, z * 0.014, 33)) * 0.45); // drier, yellower ground
    c = mix3(c, G_FOREST, forestAt(x, z) * 0.75);
    let g = 1;
    if (!inTown) {
      const f = farField(x, z, slopeY);
      if (f) { c = mix3(c, f[0], 0.85); g = f[1]; }
      if (h > 30) c = mix3(c, G_HEATH, smoothstep(30, 55, h) * 0.6);
      const steep = smoothstep(0.86, 0.62, slopeY);
      if (steep > 0) { c = mix3(c, slopeY < 0.7 ? ROCK : EARTH, steep * 0.8); g *= 1 - steep * 0.7; }
    }
    // The river: lush grass on the bank, then mud and gravel at the water's edge, the bed below.
    const r = riverAt(x, z);
    if (r.bank < 4) {
      if (r.bank < 0) { c = BED; g = 0; }
      else {
        c = mix3(c, G_LUSH, smoothstep(4, 1.2, r.bank) * 0.7);
        const edge = smoothstep(BANK_MARGIN + 0.1, 0.1, r.bank);
        const ford = CROSSINGS.some((cr) => cr.kind === 'ford' && Math.abs(r.s - cr.s) < cr.half + 2.5 && r.dist < r.hw + 3);
        c = mix3(c, ford ? GRAVEL : n2 > 0.55 ? GRAVEL : MUD, edge * 0.85); g *= 1 - edge * 0.8;
      }
    }
    vcol[k * 3] = c[0]; vcol[k * 3 + 1] = c[1]; vcol[k * 3 + 2] = c[2]; vgr[k] = g;
  }
  let q = 0;
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++, q++) {
    const k00 = j * nx + i, k10 = k00 + 1, k01 = k00 + nx, k11 = k01 + 1;
    // Split each quad along the diagonal that follows the ground best.
    const alt = Math.abs(H[k00] - H[k11]) > Math.abs(H[k10] - H[k01]);
    const tris = alt ? [k00, k01, k10, k10, k01, k11] : [k00, k01, k11, k00, k11, k10];
    const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
    const inTown = Math.max(Math.abs(cx), Math.abs(cz)) < 86;
    for (let t = 0; t < 2; t++) {
      const jit = inTown ? 1 : 1 + 0.07 * (noise2(cx * 1.7 + t * 0.5, cz * 1.7, 41) * 2 - 1);
      for (let v = 0; v < 3; v++) {
        const kk = tris[t * 3 + v], o = (q * 6 + t * 3 + v);
        const vi = kk % nx, vj = (kk / nx) | 0;
        pos[o * 3] = xs[vi]; pos[o * 3 + 1] = H[kk]; pos[o * 3 + 2] = zs[vj];
        clr[o * 3] = vcol[kk * 3] * jit; clr[o * 3 + 1] = vcol[kk * 3 + 1] * jit; clr[o * 3 + 2] = vcol[kk * 3 + 2] * jit;
        grass[o] = vgr[kk];
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(clr, 3));
  geo.setAttribute('aGrass', new THREE.BufferAttribute(grass, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const uTint = grassTint;
  const mat = withSnow(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true, flatShading: true }));
  const snowCompile = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    snowCompile.call(mat, sh, r);
    sh.uniforms.uGrassTint = uTint;
    sh.vertexShader = 'attribute float aGrass;\nvarying float vGrass;\n' + sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvGrass = aGrass;');
    sh.fragmentShader = 'uniform vec3 uGrassTint;\nvarying float vGrass;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(1.0), uGrassTint, vGrass);');
  };
  const key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key.call(mat) + '_terrain';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;

  const a = new THREE.Color(), b = new THREE.Color();
  return {
    mesh,
    /** Season (0 spring … 3 winter, fractional) → the grass tint. */
    season(idx: number, next: number, f: number) {
      a.setHex(GROUND_TINT[idx]).lerp(b.setHex(GROUND_TINT[next]), f);
      uTint.value.set(a.r / G_REF[0], a.g / G_REF[1], a.b / G_REF[2]);
    },
  };
}

// ---------------------------------------------------------------- water
export function buildWater() {
  const X = RIVER.x, Z = RIVER.z, S = RIVER.s;
  const COLS = [-1.25, -1, -0.7, -0.3, 0, 0.3, 0.7, 1, 1.25]; // across, in half-widths (beyond ±1 tucks under the bank)
  const pos: number[] = [], attr: number[] = [], idx: number[] = [];
  const ford = CROSSINGS.find((c) => c.kind === 'ford')!;
  let rows = 0;
  for (let k = 0; k < X.length; k++) {
    const inTown = Math.max(Math.abs(X[k]), Math.abs(Z[k])) < 90;
    if (!inTown && k % 2 && k !== X.length - 1) continue; // coarser out in the hills
    if (Math.hypot(X[k], Z[k]) > 560) continue;
    const ka = Math.max(0, k - 1), kb = Math.min(X.length - 1, k + 1);
    let tx = X[kb] - X[ka], tz = Z[kb] - Z[ka]; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    const nxv = -tz, nzv = tx; // left of the flow
    const hw = riverHalfWidth(S[k]), y = riverLevel(S[k]);
    const over = inTown ? 0.75 : 1.9; // how far past the edge the surface runs under the bank
    const fd = 1 - smoothstep(ford.half, ford.half + 6, Math.abs(S[k] - ford.s));
    for (const a of COLS) {
      const off = Math.abs(a) <= 1 ? a * hw : Math.sign(a) * (hw + over);
      pos.push(X[k] + nxv * off, y, Z[k] + nzv * off);
      attr.push(Math.abs(a) <= 1 ? a : Math.sign(a) * (1 + over / hw), S[k], fd);
    }
    if (rows) {
      const b0 = (rows - 1) * COLS.length, b1 = rows * COLS.length;
      for (let c = 0; c < COLS.length - 1; c++) idx.push(b0 + c, b0 + c + 1, b1 + c, b0 + c + 1, b1 + c + 1, b1 + c);
    }
    rows++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aWater', new THREE.Float32BufferAttribute(attr, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();

  const uTime = { value: 0 }, uSky = { value: new THREE.Color(0xc9d4dc) };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime; sh.uniforms.uSky = uSky; sh.uniforms.uSnow = snowUniform;
    sh.vertexShader = 'attribute vec3 aWater;\nvarying vec3 vWater;\nvarying vec2 vWXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWater = aWater;\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = `uniform float uTime; uniform vec3 uSky; uniform float uSnow;
      varying vec3 vWater; varying vec2 vWXZ;
      float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }
      ` + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wa = abs(vWater.x), ws = vWater.y, wf = vWater.z;
        float ice = smoothstep(0.0, 0.25, uSnow * 1.3 - (1.0 - min(wa, 1.0)) * 0.45);
        // Flowing streaks: noise stretched along the stream, drifting downstream.
        vec2 fl = vec2(ws * 0.22 - uTime * 0.55, vWater.x * 2.2);
        float streak = wNoise(fl) * 0.6 + wNoise(fl * 2.7 + 9.0) * 0.4;
        vec3 deep = vec3(0.016, 0.05, 0.068), shallow = vec3(0.05, 0.11, 0.1);
        vec3 wc = mix(deep, shallow, smoothstep(0.25, 1.0, wa) * 0.8 + wf * 0.5);
        wc *= 0.88 + streak * 0.3;
        // Foam where the water meets the bank, and broken water over the ford's stones.
        float foamN = wNoise(vec2(ws * 0.9 - uTime * 0.9, vWater.x * 6.0)) ;
        float foam = smoothstep(0.93, 1.02, wa) * smoothstep(0.4, 0.8, foamN) * 0.6;
        foam = max(foam, wf * smoothstep(0.78, 0.97, wNoise(vec2(ws * 2.2 - uTime * 2.2, vWater.x * 6.0))) * 0.4); // riffles over the ford
        wc = mix(wc, vec3(0.62, 0.68, 0.66), foam * (1.0 - ice));
        // Winter: the edges freeze first, then the middle; snow lies on the ice near the banks.
        vec3 iceC = mix(vec3(0.2, 0.3, 0.36), vec3(0.3, 0.4, 0.46), wNoise(vWXZ * 0.5) * 0.7 + streak * 0.3);
        iceC = mix(iceC, vec3(0.86, 0.89, 0.93), smoothstep(0.7, 1.0, wa + (wNoise(vWXZ * 0.45) - 0.5) * 0.35) * uSnow);
        diffuseColor.rgb = mix(wc, iceC, ice);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float calm = 1.0 - ice;
          vec2 p = vWXZ; float t = uTime;
          vec2 g = vec2(cos(p.x * 1.3 + p.y * 0.4 + t * 1.7), cos(p.y * 1.7 - p.x * 0.6 + t * 1.3)) * 0.07
                 + vec2(cos(p.x * 3.1 - p.y * 2.3 + t * 2.9), cos(p.y * 3.7 + p.x * 1.9 - t * 2.3)) * 0.035;
          g += (vec2(wNoise(p * 1.1 + t * 0.4), wNoise(p * 1.1 - t * 0.4 + 5.0)) - 0.5) * 0.12;
          g *= calm * (1.0 + wf * 0.8);
          normal = normalize(normal + (viewMatrix * vec4(g.x, 0.0, g.y, 0.0)).xyz);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // The sky in the water at a glancing angle.
          float fres = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
          totalEmissiveRadiance += uSky * fres * 0.12 * (1.0 - ice * 0.7);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.42, 0.65, smoothstep(0.0, 0.25, uSnow * 1.3 - 0.45));');
  };
  mat.customProgramCacheKey = () => 'river';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, uTime, uSky };
}

// ---------------------------------------------------------------- the road east, beyond the town's edge
export function buildRoadOn() {
  // A packed-earth ribbon draped over the ground, with darker worn edges (the town's road colours). It stops at the
  // road bridge, which carries it over the river.
  const bridge = CROSSINGS.find((c) => c.kind === 'road')!;
  const pts: [number, number][] = [];
  for (let k = 0; k + 1 < ROAD_ON.length; k++) {
    const [ax, az] = ROAD_ON[k], [bx, bz] = ROAD_ON[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2));
    for (let i = 0; i < n; i++) pts.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  }
  pts.push(ROAD_ON[ROAD_ON.length - 1]);
  const ACROSS = [-1.6, -1.15, -0.4, 0.4, 1.15, 1.6];
  const RIM = lin(0x5f4c38), TOP = lin(0x8a7255), MID = lin(0x937b5d);
  const pos: number[] = [], clr: number[] = [], idx: number[] = [];
  let rows = 0, prevSkip = true;
  for (let k = 0; k < pts.length; k++) {
    const [x, z] = pts[k];
    const r = riverAt(x, z);
    const skip = r.bank < 0.6 && Math.abs(r.s - bridge.s) < 12; // the bridge's abutments cover the ends
    if (skip) { prevSkip = true; continue; }
    const ka = Math.max(0, k - 1), kb = Math.min(pts.length - 1, k + 1);
    let tx = pts[kb][0] - pts[ka][0], tz = pts[kb][1] - pts[ka][1]; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    const nx = -tz, nz = tx, wob = (noise2(x * 0.3, z * 0.3, 51) - 0.5) * 0.5;
    const fade = smoothstep(380, 200, Math.hypot(x, z)); // the far end narrows into the hills
    for (const a of ACROSS) {
      const w = a * (0.55 + 0.45 * fade) + (Math.abs(a) > 1.5 ? wob * Math.sign(a) : 0);
      const px = x + nx * w, pz = z + nz * w;
      pos.push(px, groundHeight(px, pz) + 0.07, pz);
      const c = Math.abs(a) > 1.5 ? RIM : Math.abs(a) > 1 ? TOP : MID;
      clr.push(...c);
    }
    if (rows && !prevSkip) {
      const b0 = (rows - 1) * ACROSS.length, b1 = rows * ACROSS.length;
      for (let c = 0; c < ACROSS.length - 1; c++) idx.push(b0 + c, b0 + c + 1, b1 + c, b0 + c + 1, b1 + c + 1, b1 + c);
    }
    rows++; prevSkip = false;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
