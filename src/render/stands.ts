// Woodcutters' stands (sim/woodland.ts) drawn: standing trees sized by their growth, a felled tree toppling away
// from the hut and lying in its branches, then a bare trunk cut shorter trip by trip beside its stump, and a sapling
// planted where it stood. The trees use the countryside's shapes and seasonal materials (vegetation.ts).
import * as THREE from 'three';
import type { Building } from '../sim/types';
import type { Vegetation } from './vegetation';
import { withSnow } from './snow';
import { groundHeight } from '../sim/terrain';

const SPECIES = ['pine', 'oak', 'birch'] as const;
const MAX = 600;
/** How long a felled tree takes to fall (ms). */
const FALL_MS = 1600;

function logGeometry() {
  // A trunk length lying along +x from 0 to 1: bark round the side, pale cut wood at the ends.
  const g = new THREE.CylinderGeometry(1, 1, 1, 7, 1).rotateZ(Math.PI / 2).translate(0.5, 0, 0).toNonIndexed();
  const pos = g.attributes.position, nor = g.attributes.normal, col: number[] = [];
  const bark = new THREE.Color(0x5a4430), cut = new THREE.Color(0xc9a878);
  for (let i = 0; i < pos.count; i++) { const end = Math.abs(nor.getX(i)) > 0.9; const c = end ? cut : bark; col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export class Stands {
  readonly group = new THREE.Group();
  private trees: Record<(typeof SPECIES)[number], THREE.InstancedMesh>;
  private stumps: THREE.InstancedMesh;
  private logs = new THREE.InstancedMesh(logGeometry(), withSnow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }), 0.1), MAX);
  private seen = new Map<string, { cut: number; start: number }>();
  private first = true;
  private sig = -1;
  private falling = false;

  constructor(veg: Vegetation) {
    this.trees = { pine: veg.makeMesh('pine', MAX), oak: veg.makeMesh('oak', MAX), birch: veg.makeMesh('birch', MAX) };
    this.stumps = veg.makeMesh('stump', MAX);
    this.logs.count = 0; this.logs.castShadow = true; this.logs.receiveShadow = true; this.logs.frustumCulled = false;
    for (const m of [...Object.values(this.trees), this.stumps, this.logs]) { m.raycast = () => {}; this.group.add(m); }
  }

  sync(buildings: Building[]) {
    const now = performance.now();
    // Notice trees being felled (cut goes 0 → 1) to play the fall; on the first look everything is already down.
    let sig = 0, n = 0;
    for (const b of buildings) {
      if (b.kind !== 'woodcutter' || !b.stand) continue;
      for (const t of b.stand) {
        const key = `${b.id}:${t.x},${t.z}`, prev = this.seen.get(key);
        if (!prev) this.seen.set(key, { cut: t.cut, start: this.first || t.cut !== 1 ? -1e9 : now });
        else if (prev.cut !== t.cut) { if (prev.cut === 0 && t.cut === 1) prev.start = now; prev.cut = t.cut; }
        sig = (sig * 31 + Math.round(t.g * 50) * 7 + t.cut * 3 + t.sp + n++) | 0;
      }
    }
    this.first = false;
    if (sig === this.sig && !this.falling) return;
    this.sig = sig;
    this.rebuild(buildings, now);
  }

  private rebuild(buildings: Building[], now: number) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3();
    const count = { pine: 0, oak: 0, birch: 0 }; let ns = 0, nl = 0;
    this.falling = false;
    for (const b of buildings) {
      if (b.kind !== 'woodcutter' || !b.stand) continue;
      for (const t of b.stand) {
        const sp = SPECIES[t.sp % 3], mesh = this.trees[sp], k = 0.12 + 0.88 * t.g, y = groundHeight(t.x, t.z) - 0.05;
        const ry = ((t.x * 12.9898 + t.z * 78.233) % 6.283);
        // The direction a felled tree lies: away from the hut.
        const dx = t.x - b.x, dz = t.z - b.z, dl = Math.hypot(dx, dz) || 1, ux = dx / dl, uz = dz / dl;
        if (t.cut === 0) {
          if (count[sp] >= MAX) continue;
          q.setFromAxisAngle(up, ry); s.set(k, k * (0.92 + ((t.x * 7.1) % 0.16)), k);
          mesh.setMatrixAt(count[sp]++, m.compose(p.set(t.x, y, t.z), q, s));
          continue;
        }
        // Felled: a stump where it stood.
        if (ns < MAX) { q.setFromAxisAngle(up, ry); const ks = 0.7 + 0.5 * t.g; this.stumps.setMatrixAt(ns++, m.compose(p.set(t.x, y, t.z), q, s.set(ks, ks, ks))); }
        if (t.cut === 1) {
          // Lying in its branches (falling, if it has just been cut).
          const st = this.seen.get(`${b.id}:${t.x},${t.z}`)?.start ?? -1e9, f = Math.min(1, (now - st) / FALL_MS);
          if (f < 1) this.falling = true;
          const ang = f * f * 1.42;
          axis.set(uz, 0, -ux); // tip towards (ux, uz)
          q2.setFromAxisAngle(axis, ang); q.setFromAxisAngle(up, ry); q2.multiply(q);
          if (count[sp] < MAX) mesh.setMatrixAt(count[sp]++, m.compose(p.set(t.x + ux * 0.25 * f, y + 0.45 * k * f, t.z + uz * 0.25 * f), q2, s.set(k, k, k)));
        } else if (nl < MAX) {
          // Limbed: a bare trunk lying along the fall, shorter each trip as lengths are cut off and carried away.
          const r = 0.13 + 0.17 * t.g, len = (2.6 * k) * (t.cut === 2 ? 1 : 0.5);
          q.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(ux, 0, uz));
          this.logs.setMatrixAt(nl++, m.compose(p.set(t.x + ux * 0.45, y + r + 0.03, t.z + uz * 0.45), q, s.set(len, r, r)));
        }
      }
    }
    for (const sp of SPECIES) { this.trees[sp].count = count[sp]; this.trees[sp].instanceMatrix.needsUpdate = true; }
    this.stumps.count = ns; this.stumps.instanceMatrix.needsUpdate = true;
    this.logs.count = nl; this.logs.instanceMatrix.needsUpdate = true;
  }
}
