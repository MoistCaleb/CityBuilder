// Detail for the paths and roads painted into the ground texture (town.ts): a fine tiled earth texture over them
// (grit, pebbles, small cracks), a broken-up edge and a darker lip where trodden earth meets the grass; and, along
// their edges, grass tufts and loose stones as instanced meshes, so paths sink into the meadow instead of ending
// in a line of colour.
import * as THREE from 'three';
import { grassTint } from './terrain';
import { withSnow } from './snow';

/** The detail texture covers this many metres before it repeats. */
const TILE_M = 3;

// ------------------------------------------------------------------ the detail texture
/** R: grain (0.5 = none), G: pebbles, B: small-scale noise for the edge. */
function detailTexture(): THREE.Texture {
  const N = 256, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!, img = g.createImageData(N, N), d = img.data;
  let seed = 4242;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // Tiling value noise at a few scales.
  const grid = (cells: number) => { const a = new Float32Array(cells * cells); for (let i = 0; i < a.length; i++) a[i] = rnd(); return a; };
  const octaves = [[8, grid(8)], [16, grid(16)], [32, grid(32)], [64, grid(64)]] as [number, Float32Array][];
  const val = (x: number, y: number, cells: number, a: Float32Array) => {
    const gx = (x / N) * cells, gy = (y / N) * cells, i = Math.floor(gx), j = Math.floor(gy), tx = gx - i, ty = gy - j;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (ii: number, jj: number) => a[((jj % cells) * cells) + (ii % cells)];
    const p = at(i, j) + (at(i + 1, j) - at(i, j)) * sx, q = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * sx;
    return p + (q - p) * sy;
  };
  const peb = new Float32Array(N * N);
  // Pebbles: small flattened discs scattered over the tile (wrapped at the edges so it tiles).
  for (let k = 0; k < 110; k++) {
    const px = rnd() * N, py = rnd() * N, r = 1.2 + rnd() * rnd() * 4.5, e = 0.6 + rnd() * 0.5, ang = rnd() * Math.PI;
    const ca = Math.cos(ang), sa = Math.sin(ang), shade = 0.45 + rnd() * 0.55;
    for (let y = Math.floor(py - r - 1); y <= py + r + 1; y++) for (let x = Math.floor(px - r - 1); x <= px + r + 1; x++) {
      const dx = x - px, dy = y - py, u = (dx * ca + dy * sa) / r, v = (-dx * sa + dy * ca) / (r * e), q = u * u + v * v;
      if (q > 1) continue;
      const k2 = (((y % N) + N) % N) * N + (((x % N) + N) % N);
      peb[k2] = Math.max(peb[k2], shade * Math.min(1, (1 - q) * 3));
    }
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n1 = val(x, y, ...octaves[1]) * 0.45 + val(x, y, ...octaves[2]) * 0.35 + val(x, y, ...octaves[3]) * 0.2;
    const crack = Math.abs(val(x, y, ...octaves[0]) - 0.5) < 0.012 ? 0.35 : 0; // thin dark lines where dry earth splits
    const grain = Math.max(0, Math.min(1, 0.5 + (n1 - 0.5) * 1.3 + (rnd() - 0.5) * 0.22 - crack));
    const o = (y * N + x) * 4;
    d[o] = grain * 255; d[o + 1] = peb[y * N + x] * 255; d[o + 2] = val(x, y, ...octaves[2]) * 255; d[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Add the detail to the ground-texture material of the paths (premultiplied colour + alpha: coverage). `metres` is
 * the size of the plane the texture covers.
 */
export function patchPathMaterial(mat: THREE.MeshStandardMaterial, metres: number) {
  const uDetail = { value: detailTexture() }, uRepeat = { value: metres / TILE_M };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uDetail = uDetail; sh.uniforms.uRepeat = uRepeat;
    sh.fragmentShader = 'uniform sampler2D uDetail;\nuniform float uRepeat;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      {
        vec4 dt = texture2D(uDetail, vMapUv * uRepeat);
        vec4 dt2 = texture2D(uDetail, vMapUv * uRepeat * 0.37 + 0.31); // a second, larger scale so the tile doesn't show
        float a = diffuseColor.a;
        // Break the edge up at the small scale (wider where the coverage is partial).
        float a2 = clamp(a + (dt.b - 0.5) * 1.6 * a * (1.0 - a), 0.0, 1.0);
        diffuseColor *= a2 / max(a, 0.001);
        a = a2;
        vec3 col = diffuseColor.rgb;
        col *= mix(0.72, 1.24, dt.r) * mix(0.9, 1.1, dt2.r);
        // Pebbles show where the ground is well trodden.
        float peb = dt.g * smoothstep(0.45, 0.9, a);
        col = mix(col, (col * 0.55 + vec3(0.2, 0.19, 0.17) * a) * (0.8 + 0.4 * dt.g), peb * 0.7);
        // A darker lip just inside the edge, where feet push the earth up against the grass.
        float lip = smoothstep(0.12, 0.45, a) * (1.0 - smoothstep(0.5, 0.9, a));
        col *= 1.0 - 0.22 * lip;
        diffuseColor.rgb = col;
      }`);
  };
  const key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key.call(mat) + '_pathdetail';
}

// ------------------------------------------------------------------ edge tufts and loose stones
function tuftGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + i * 0.7, h = 0.22 + (i % 3) * 0.07, lean = 0.35 + (i % 2) * 0.2;
    const blade = new THREE.ConeGeometry(0.035, h, 3, 1).translate(0, h / 2, 0);
    blade.rotateZ(lean); blade.rotateY(a);
    parts.push(blade.translate(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04));
  }
  const pos: number[] = [];
  for (const p of parts) { const q = p.toNonIndexed().attributes.position.array; for (let i = 0; i < q.length; i++) pos.push(q[i]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Grass by the paths takes the meadow's seasonal tint and the snow, like the ground around it. */
function grassMaterial() {
  const mat = withSnow(new THREE.MeshStandardMaterial({ color: 0x77924a, roughness: 1, flatShading: true }), 0.2);
  const snow = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    snow.call(mat, sh, r);
    sh.uniforms.uGrassTint = grassTint;
    sh.fragmentShader = 'uniform vec3 uGrassTint;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= uGrassTint;');
  };
  const key = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => key.call(mat) + '_pathgrass';
  return mat;
}

const MAX_TUFTS = 6000, MAX_STONES = 900;

export class PathEdges {
  readonly group = new THREE.Group();
  private tufts = new THREE.InstancedMesh(tuftGeometry(), grassMaterial(), MAX_TUFTS);
  private stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.1, 0), withSnow(new THREE.MeshStandardMaterial({ color: 0x8c877d, roughness: 0.95, flatShading: true }), 0.2), MAX_STONES);

  constructor() {
    for (const m of [this.tufts, this.stones]) { m.count = 0; m.castShadow = false; m.receiveShadow = true; m.raycast = () => {}; m.frustumCulled = false; this.group.add(m); }
  }

  /**
   * Rebuild from the path field (coverage 0..1 per cell, `n` cells a side, cell = 1 m, map from -half) and the laid
   * roads' centre lines (world metres).
   */
  rebuild(field: Float32Array | null, n: number, half: number, roads: [number, number][][], blocked: (x: number, z: number) => boolean) {
    let seed = 777;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    let nt = 0, ns = 0;
    const tuft = (x: number, z: number) => {
      if (nt >= MAX_TUFTS || blocked(x, z)) return;
      q.setFromAxisAngle(up, rnd() * Math.PI * 2); const k = 0.7 + rnd() * 0.8; s.set(k, k * (0.8 + rnd() * 0.5), k);
      this.tufts.setMatrixAt(nt++, m.compose(p.set(x, 0, z), q, s));
    };
    const stone = (x: number, z: number) => {
      if (ns >= MAX_STONES || blocked(x, z)) return;
      q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3)); const k = 0.6 + rnd() * 1.4; s.set(k, k * 0.55, k * (0.8 + rnd() * 0.4));
      this.stones.setMatrixAt(ns++, m.compose(p.set(x, 0.02, z), q, s));
    };
    const at = (x: number, z: number) => {
      if (!field) return 0;
      const i = Math.floor(x + half), j = Math.floor(z + half);
      return i < 0 || j < 0 || i >= n || j >= n ? 0 : field[j * n + i];
    };
    if (field) {
      // Sample the field every 0.6 m: tufts in the edge band, the odd stone on the trodden part.
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const v = field[j * n + i];
        if (v < 0.05) continue;
        for (let t = 0; t < 3; t++) {
          const x = i - half + rnd(), z = j - half + rnd(), w = at(x, z);
          if (w > 0.06 && w < 0.3 && rnd() < 0.55) tuft(x, z);
          else if (w >= 0.3 && rnd() < 0.025) stone(x, z);
        }
      }
    }
    // Laid roads: tufts along both verges, stones kicked to the side.
    for (const line of roads) for (let k = 1; k < line.length; k++) {
      const [ax, az] = line[k - 1], [bx, bz] = line[k], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      const nx = -dz / len, nz = dx / len;
      for (let d = 0; d < len; d += 0.5) {
        const cx = ax + (dx * d) / len, cz = az + (dz * d) / len;
        for (const side of [-1, 1]) {
          const off = 1.35 + rnd() * 0.35;
          if (rnd() < 0.6) tuft(cx + nx * off * side, cz + nz * off * side);
          if (rnd() < 0.04) stone(cx + nx * (0.9 + rnd() * 0.4) * side, cz + nz * (0.9 + rnd() * 0.4) * side);
        }
      }
    }
    this.tufts.count = nt; this.stones.count = ns;
    this.tufts.instanceMatrix.needsUpdate = true; this.stones.instanceMatrix.needsUpdate = true;
  }
}
