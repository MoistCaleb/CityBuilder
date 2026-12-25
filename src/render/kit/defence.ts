// Defences: the palisade (a ring of sharpened stakes with gates where the paths run) and the watchtower.
// The palisade's mesh is built in its own local frame (the building sits at its main gate, unturned); each stake
// stands on the ground where it is (the river banks dip). Rebuilt when the gates change (town.ts).
import * as THREE from 'three';
import type { Building } from '../../sim/types';
import { groundHeight } from '../../sim/terrain';
import { ringAt, ringLength } from '../../sim/walls';
import { KIT, Kit, rng } from '../kit';
import type { MeshCtx } from '../town';
import type { KitBuilders } from './registry';

const finish = (k: Kit, ctx: MeshCtx) => { const g = new THREE.Group(); k.build(g); ctx.body.add(g); return g; };
const STAKE = 0.42; // spacing

function inRuns(runs: number[] | undefined, d: number, L: number) {
  if (!runs) return false;
  for (let i = 0; i < runs.length; i += 2) {
    const a = runs[i], b = runs[i + 1];
    if ((d >= a && d <= b) || (d + L >= a && d + L <= b) || (d - L >= a && d - L <= b)) return true;
  }
  return false;
}

function makePalisade(b: Building, ctx: MeshCtx) {
  const r = b.ring;
  if (!r || r.length < 6) return;
  const k = new Kit(), rand = rng(b.id * 61 + 5), L = ringLength(r);
  const ox = b.x, oz = b.z;
  const local = (d: number): [number, number, number] => { const [x, z] = ringAt(r, d); return [x - ox, groundHeight(x, z), z - oz]; };
  // Stakes, leaning a little outward; two rails tie them on the inside.
  const n = Math.floor(L / STAKE);
  let runStart = -1;
  const rail = (d0: number, d1: number) => {
    for (const y of [0.7, 1.7]) {
      const steps = Math.max(1, Math.round((d1 - d0) / 4));
      for (let i = 0; i < steps; i++) {
        const a = local(d0 + ((d1 - d0) * i) / steps), c = local(d0 + ((d1 - d0) * (i + 1)) / steps);
        k.beam(KIT.timberLight, [a[0], a[1] + y, a[2]], [c[0], c[1] + y, c[2]], 0.07);
      }
    }
  };
  // Stone walls: laid from the main gate round (d < stoneTo); the stakes stand on the rest of the ring.
  const stoneTo = b.stone != null ? b.stone * L : 0;
  if (stoneTo > 0) stoneWall(k, b, local, L, stoneTo);
  for (let i = 0; i <= n; i++) {
    const d = i * (L / n);
    if (d < stoneTo) { if (runStart >= 0 && d - runStart > 0.5) rail(runStart, d - STAKE / 2); runStart = -1; continue; }
    const open = inRuns(b.gates, d, L) || inRuns(b.wet, d, L);
    if (open || i === n) { if (runStart >= 0 && d - runStart > 0.5) rail(runStart, d - STAKE / 2); runStart = -1; if (open) continue; }
    if (runStart < 0) runStart = d;
    const [x, y, z] = local(d);
    const h = 2.4 + rand() * 0.5, rad = 0.11 + rand() * 0.04;
    k.cyl(rand() < 0.5 ? KIT.log : KIT.timber, rad, rad * 1.05, h, x, y + h / 2 - 0.15, z, 6);
    k.add(KIT.timberLight, new THREE.ConeGeometry(rad, 0.35, 6).translate(x, y + h - 0.15 + 0.17, z));
  }
  // Gates: two tall posts, a lintel, and a gate leaf swung open (in stone: a gatehouse, drawn by stoneWall).
  const gates = b.gates ?? [];
  for (let i = 0; i < gates.length; i += 2) {
    if ((gates[i] + gates[i + 1]) / 2 < stoneTo) continue;
    const a = local(gates[i]), c = local(gates[i + 1]);
    for (const p of [a, c]) { k.cyl(KIT.log, 0.2, 0.22, 3.6, p[0], p[1] + 1.65, p[2], 8); k.add(KIT.timber, new THREE.ConeGeometry(0.21, 0.4, 8).translate(p[0], p[1] + 3.65, p[2])); }
    if (Math.hypot(c[0] - a[0], c[2] - a[2]) < 9) k.beam(KIT.timber, [a[0], a[1] + 3.2, a[2]], [c[0], c[1] + 3.2, c[2]], 0.18);
    // the leaf, opened inward against the stakes
    const dx = c[0] - a[0], dz = c[2] - a[2], len = Math.hypot(dx, dz) || 1, wLeaf = Math.min(2.2, len / 2);
    const nx = -dz / len, nz = dx / len; // a normal; which side is inside doesn't matter much for a leaf laid back
    const p0: [number, number, number] = [a[0], a[1] + 1.1, a[2]], p1: [number, number, number] = [a[0] + nx * wLeaf * 0.8 + (dx / len) * wLeaf * 0.3, a[1] + 1.1, a[2] + nz * wLeaf * 0.8 + (dz / len) * wLeaf * 0.3];
    for (const y of [-0.7, 0, 0.7]) k.beam(KIT.timberLight, [p0[0], p0[1] + y, p0[2]], [p1[0], p1[1] + y, p1[2]], 0.12);
  }
  finish(k, ctx);
}

const WALL_STONE = [new THREE.MeshStandardMaterial({ color: 0x9b958a, roughness: 0.95, flatShading: true }), new THREE.MeshStandardMaterial({ color: 0x8c867b, roughness: 0.95, flatShading: true })];
const WALL_H = 3.4, WALL_T = 1.0;
/** Stone curtain wall along the ring up to `to`: 2 m courses with a walkway and merlons, a round tower every ~30 m,
 *  and a gatehouse (two towers and an arch) at each gate along it. */
function stoneWall(k: Kit, b: Building, local: (d: number) => [number, number, number], L: number, to: number) {
  const SEG = 2;
  const segs = Math.ceil(to / SEG);
  for (let i = 0; i < segs; i++) {
    const d0 = i * SEG, d1 = Math.min(to, d0 + SEG), dm = (d0 + d1) / 2;
    if (inRuns(b.gates, dm, L) || inRuns(b.wet, dm, L)) continue;
    const a = local(d0), c = local(d1), len = Math.hypot(c[0] - a[0], c[2] - a[2]);
    if (len < 0.05) continue;
    const ang = Math.atan2(c[0] - a[0], c[2] - a[2]), y = Math.min(a[1], c[1]);
    const mx = (a[0] + c[0]) / 2, mz = (a[2] + c[2]) / 2, mat = WALL_STONE[i % 2];
    k.box(mat, WALL_T, WALL_H + 0.4, len + 0.06, mx, y - 0.4 + (WALL_H + 0.4) / 2, mz, ang);
    // Merlons along the outer edge, one every metre.
    const nx = Math.cos(ang), nz = -Math.sin(ang); // across the wall
    for (let m = 0; m < Math.max(1, Math.round(len)); m++) {
      const f = (m + 0.5) / Math.max(1, Math.round(len));
      k.box(WALL_STONE[(i + m) % 2], 0.28, 0.5, 0.5, a[0] + (c[0] - a[0]) * f + nx * 0.36, y + WALL_H + 0.25, a[2] + (c[2] - a[2]) * f + nz * 0.36, ang);
    }
  }
  const tower = (d: number, r: number, h: number) => {
    const [x, y, z] = local(d);
    k.cyl(WALL_STONE[0], r, r * 1.08, h + 0.5, x, y - 0.5 + (h + 0.5) / 2, z, 10);
    for (let m = 0; m < 8; m++) { const a = (m / 8) * Math.PI * 2; k.box(WALL_STONE[1], 0.32, 0.5, 0.32, x + Math.cos(a) * (r - 0.12), y + h + 0.25, z + Math.sin(a) * (r - 0.12), -a); }
  };
  for (let d = 6; d < to - 3; d += 30) if (!inRuns(b.gates, d, L) && !inRuns(b.wet, d, L)) tower(d, 1.3, WALL_H + 1.4);
  const gates = b.gates ?? [];
  for (let i = 0; i < gates.length; i += 2) {
    if ((gates[i] + gates[i + 1]) / 2 >= to) continue;
    tower(gates[i] - 0.6, 1.5, WALL_H + 2.2); tower(gates[i + 1] + 0.6, 1.5, WALL_H + 2.2);
    const a = local(gates[i]), c = local(gates[i + 1]), len = Math.hypot(c[0] - a[0], c[2] - a[2]);
    if (len < 10) { // the arch over the gate, with a walkway
      const ang = Math.atan2(c[0] - a[0], c[2] - a[2]), y = Math.max(a[1], c[1]);
      k.box(WALL_STONE[1], WALL_T + 0.3, 1.2, len + 0.4, (a[0] + c[0]) / 2, y + WALL_H + 0.2, (a[2] + c[2]) / 2, ang);
    }
  }
}

function makeWatchtower(b: Building, ctx: MeshCtx) {
  const k = new Kit(), r = rng(b.id * 67 + 3);
  const H = 7.5, s0 = 1.15, s1 = 0.8;
  // Four splayed legs on stone pads, cross-braced.
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) { k.box(KIT.stone, 0.5, 0.25, 0.5, sx * s0, 0.12, sz * s0); k.beam(KIT.log, [sx * s0, 0.2, sz * s0], [sx * s1, H, sz * s1], 0.22); }
  for (let lvl = 0; lvl < 3; lvl++) {
    const y0 = 0.6 + lvl * 2.2, y1 = y0 + 2.2, f0 = s0 + (s1 - s0) * (y0 / H), f1 = s0 + (s1 - s0) * (y1 / H);
    for (let i = 0; i < 4; i++) {
      const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
      k.beam(KIT.timber, [ax * f0, y0, az * f0], [bx * f1, y1, bz * f1], 0.09);
      k.beam(KIT.timber, [ax * f1, y1, az * f1], [bx * f1, y1, bz * f1], 0.1);
    }
  }
  // The platform, a parapet of planks, a little pitched roof on posts, and a horn hung by the post.
  k.box(KIT.timberLight, 2.6, 0.14, 2.6, 0, H, 0);
  for (const [sx, sz, w, d] of [[0, -1.25, 2.6, 0.08], [0, 1.25, 2.6, 0.08], [-1.25, 0, 0.08, 2.6], [1.25, 0, 0.08, 2.6]]) k.box(KIT.timberLight, w, 0.9, d, sx, H + 0.5, sz);
  for (const [sx, sz] of corners) k.beam(KIT.timber, [sx * 1.2, H, sz * 1.2], [sx * 1.2, H + 2.1, sz * 1.2], 0.1);
  k.gable(KIT.thatch, 3.0, 0.9, 3.0, 0, H + 2.1, 0, 0);
  // Ladder up one side.
  const lx = 0.35;
  for (const sx of [-lx, lx]) k.beam(KIT.timber, [sx, 0, s0 + 0.6], [sx, H, s1 + 0.15], 0.06);
  for (let i = 1; i < 16; i++) { const f = i / 16; k.beam(KIT.timberLight, [-lx, f * H, s0 + 0.6 + (s1 + 0.15 - s0 - 0.6) * f], [lx, f * H, s0 + 0.6 + (s1 + 0.15 - s0 - 0.6) * f], 0.035); }
  k.cyl(KIT.timberLight, 0.03, 0.08, 0.4, 1.05, H + 1.2, -1.05, 6, 0, 1.2);
  void r;
  finish(k, ctx);
}

// ------------------------------------------------------------------ barracks (7 × 5)
// A long timber hall on a stone footing, its door in the middle of the front; round shields hung along the front
// wall under the eaves, a spear rack by the door, a mounting block, and a trodden yard out front where they drill.
const SHIELDS = [0x7a2a22, 0x2e4f7a, 0xc8a040, 0x3e5a32].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true }));
function makeBarracks(b: Building, ctx: MeshCtx) {
  const k = new Kit(), r = rng(b.id * 71 + 9);
  const W = 6.4, D = 3.8, z0 = -0.5; // the hall sits back; the yard is in front
  const kk = new Kit(), base = kk.footing(W, D, 0.3);
  const top = kk.framedWalls(W, D, base, 2.3, KIT.plaster);
  kk.thatchRoof(W, D, top, 1.7, KIT.plaster, 0.5, 0.3);
  kk.door(0, D / 2, base, KIT.timber, 1.85, 1.1);
  for (const x of [-2.2, -1.2, 1.2, 2.2]) kk.window(x, base + 1.5, D / 2, KIT.timber, r() < 0.5);
  for (const x of [-2.2, 2.2]) kk.window(x, base + 1.5, -D / 2, KIT.timber, false, -1);
  // shields along the front wall, under the eaves
  for (let i = 0; i < 6; i++) {
    const x = -2.75 + i * 1.1;
    if (Math.abs(x) < 0.8) continue;
    kk.add(SHIELDS[i % 4], new THREE.CylinderGeometry(0.3, 0.3, 0.05, 10).rotateX(Math.PI / 2).translate(x, base + 0.75, D / 2 + 0.12));
    kk.add(KIT.stone, new THREE.CylinderGeometry(0.07, 0.07, 0.07, 6).rotateX(Math.PI / 2).translate(x, base + 0.75, D / 2 + 0.16));
  }
  finish(kk, ctx).position.z = z0;
  // the yard: trodden earth, a spear rack, a pell
  k.box(KIT.earth, 6.6, 0.04, 1.4, 0, 0.02, 1.85);
  const rx = 2.6, rz = 1.9;
  k.beam(KIT.timber, [rx - 0.6, 1.0, rz], [rx + 0.6, 1.0, rz], 0.06);
  for (const sx of [-0.6, 0.6]) k.beam(KIT.timber, [rx + sx, 0, rz], [rx + sx, 1.05, rz], 0.07);
  for (let i = 0; i < 5; i++) { const x = rx - 0.45 + i * 0.22; k.beam(KIT.timberLight, [x, 0, rz + 0.25], [x + 0.02, 2.2, rz - 0.1], 0.025); k.add(KIT.stone, new THREE.ConeGeometry(0.035, 0.18, 4).translate(x + 0.025, 2.3, rz - 0.12)); }
  k.cyl(KIT.log, 0.14, 0.16, 1.6, -2.7, 0.8, 1.9, 8);
  k.barrel(-2.0, 2.1, 0.7);
  finish(k, ctx);
}

export const build: KitBuilders = { palisade: makePalisade, watchtower: makeWatchtower, barracks: makeBarracks };
