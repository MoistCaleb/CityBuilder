// Kit-built buildings: services (see kit/registry.ts). Each entry draws one kind into ctx.body, door to +z, within its
// DEFS footprint; the optional update runs every frame.
//
// Services and faith in the model-village look: a well with a stone ring and a shingled windlass roof, a wayside
// shrine, the healer's sage-washed cottage among herb beds, a walled churchyard with a lychgate and a yew, the stone
// chapel (the finest building in town: slate roof, buttresses, lancets, a bell-cote), the festival green with its
// maypole, the settlers' camp (covered cart, tents, a cooking fire), and the fire watch (bucket shed and bell tower).
// Generic parts are in servicesParts.ts.
import * as THREE from 'three';
import { graveLocal, isNotableGrave } from '../../sim/services';
import { MARKET_STALLS } from '../../sim/market';
import type { Building } from '../../sim/types';
import { DAYS_PER_SEASON, DAY_SECS, SEASON_SECS, WORK_START, WORK_END } from '../../sim/data';
import { KIT, Kit, paint, rng, std, wash } from '../kit';
import type { BView, MeshCtx } from '../town';
import type { KitBuilders, KitUpdaters } from './registry';
import { SV, archDoor, glassMat, at, bellGeometry, buttress, candleMat, lancet, pitchedRoof, roseWindow, stoneWall, tent, tree, wheel } from './servicesParts';

/** Per-view state of the animated parts (kept here rather than in view.extra, which the old service updater reads). */
interface Anim { traders?: THREE.Object3D; bloom?: THREE.Object3D; bell?: THREE.Object3D; flames?: THREE.Object3D[]; smoke?: THREE.Mesh[]; smokeAt?: THREE.Vector3; graves?: THREE.Group; graveCount?: number }
const anims = new WeakMap<BView, Anim>();
const anim = (v: BView) => { let a = anims.get(v); if (!a) { a = {}; anims.set(v, a); } return a; };

const finish = (k: Kit, ctx: MeshCtx, z = 0) => { const g = new THREE.Group(); g.position.z = z; k.build(g); ctx.body.add(g); return g; };
const blob = (k: Kit, mat: THREE.Material, r: number, x: number, y: number, z: number, sy = 1, shade = 1) =>
  k.add(mat, new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z), shade);
/** Smoke puffs that rise from a point (animated by town.ts when the building is working, via view.smoke). */
function workSmoke(ctx: MeshCtx, x: number, y: number, z: number) {
  ctx.view.smoke = []; ctx.view.smokeY = y;
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 5), (ctx.mats.smoke as THREE.Material).clone());
    s.position.set(x, y, z); s.visible = false; ctx.body.add(s); ctx.view.smoke.push(s);
  }
}

// ------------------------------------------------------------------ well (2 × 2)
function makeWell(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 13 + 1), k = new Kit();
  // Flagstone apron.
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) k.box(KIT.stone, 0.44, 0.08 + r() * 0.03, 0.44, -0.72 + i * 0.48, 0.04, -0.72 + j * 0.48, (r() - 0.5) * 0.12);
  // The ring: three courses of blocks, each course offset by half a block, and a capping course.
  const R = 0.7, N = 12;
  for (let c = 0; c < 3; c++) for (let i = 0; i < N; i++) {
    const a = ((i + (c % 2) * 0.5) / N) * Math.PI * 2;
    k.box(c === 1 ? KIT.stone : KIT.stone, 0.36, 0.26, 0.24, Math.cos(a) * R, 0.2 + c * 0.27, Math.sin(a) * R, -a + Math.PI / 2);
  }
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; k.box(KIT.stoneDark, 0.4, 0.12, 0.32, Math.cos(a) * (R + 0.02), 0.93, Math.sin(a) * (R + 0.02), -a + Math.PI / 2); }
  k.cyl(SV.water, 0.6, 0.6, 0.6, 0, 0.42, 0, 12);
  // Posts, braces, the windlass with its rope drum and crank, a bucket on the rope.
  const px = 0.93, top = 2.25;
  for (const s of [-1, 1]) {
    k.beam(KIT.timber, [s * px, 0, 0], [s * px, top, 0], 0.16);
    k.beam(KIT.timber, [s * px, top - 0.55, -0.45], [s * px, top - 0.05, 0], 0.08);
    k.beam(KIT.timber, [s * px, top - 0.55, 0.45], [s * px, top - 0.05, 0], 0.08);
  }
  k.beam(KIT.timber, [-px - 0.1, top, 0], [px + 0.1, top, 0], 0.12);
  k.cyl(KIT.timberLight, 0.05, 0.05, px * 2 + 0.25, 0, 1.5, 0, 6, 0, Math.PI / 2);
  k.cyl(KIT.thatchDark, 0.13, 0.13, 0.5, 0.05, 1.5, 0, 8, 0, Math.PI / 2); // rope wound on the drum
  k.beam(KIT.timber, [px + 0.12, 1.5, 0], [px + 0.12, 1.2, 0.05], 0.06);
  k.beam(KIT.timber, [px + 0.12, 1.2, 0.05], [px + 0.22, 1.2, 0.05], 0.05);
  k.beam(KIT.thatchDark, [0.05, 1.42, 0.12], [0.05, 1.12, 0.12], 0.025);
  k.cyl(KIT.timberLight, 0.15, 0.12, 0.24, 0.05, 1.0, 0.12, 8);
  k.cyl(KIT.timber, 0.155, 0.155, 0.04, 0.05, 1.06, 0.12, 8);
  // A spare bucket on the apron.
  k.cyl(KIT.timberLight, 0.15, 0.12, 0.26, 0.62, 0.21, 0.72, 8);
  k.cyl(KIT.timber, 0.155, 0.155, 0.04, 0.62, 0.3, 0.72, 8);
  // Roof: shingles (or thatch, now and then) with barge boards.
  const thatch = r() < 0.35, rise = 0.75;
  const ridge = pitchedRoof(k, thatch ? KIT.thatches[1] : SV.shingle, 1.8, 1.5, top, rise, { eave: 0.22, over: 0.12, t: thatch ? 0.2 : 0.1, courses: 3, ridge: thatch ? KIT.thatchDark : SV.shingleDark });
  for (const s of [-1, 1]) for (const zs of [-1, 1]) k.beam(KIT.timber, [s * 1.03, top - 0.05, zs * 0.95], [s * 1.03, ridge + 0.05, 0], 0.07);
  finish(k, ctx);
}

// ------------------------------------------------------------------ shrine (2 × 2)
function makeShrine(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 17 + 5), k = new Kit();
  k.box(KIT.stone, 1.6, 0.18, 1.6, 0, 0.09, 0);
  k.box(KIT.stone, 1.2, 0.18, 1.2, 0, 0.27, 0);
  // The pillar, with a niche holding a little figure and a candle.
  k.box(SV.lime, 0.72, 1.45, 0.62, 0, 0.36 + 0.72, 0);
  k.box(SV.limeLight, 0.82, 0.12, 0.72, 0, 0.42, 0);
  const ny = 1.2;
  k.box(KIT.window, 0.46, 0.6, 0.06, 0, ny, 0.29);
  k.gable(KIT.window, 0.46, 0.28, 0.06, 0, ny + 0.3, 0.29);
  k.box(SV.limeLight, 0.56, 0.08, 0.14, 0, ny - 0.32, 0.33);
  k.cyl(SV.limeLight, 0.07, 0.1, 0.36, 0.06, ny - 0.1, 0.27, 6);
  k.add(SV.limeLight, new THREE.IcosahedronGeometry(0.065, 0).translate(0.06, ny + 0.13, 0.27));
  k.add(candleMat, new THREE.CylinderGeometry(0.03, 0.03, 0.12, 5).translate(-0.12, ny - 0.22, 0.31));
  // Little gabled roof on stone gables, and a cross.
  const top = 1.81;
  for (const s of [-1, 1]) k.gable(SV.lime, 0.62, 0.42, 0.08, 0, top, s * 0.27);
  const roofMat = r() < 0.5 ? SV.slate : SV.shingle;
  const ridge = pitchedRoof(at(k, 0, 0, 0, Math.PI / 2), roofMat, 0.66, 0.72, top, 0.42, { eave: 0.16, over: 0.08, t: 0.08, courses: 2, ridge: roofMat === SV.slate ? SV.slateDark : SV.shingleDark });
  k.box(KIT.timber, 0.09, 0.75, 0.09, 0, ridge + 0.35, 0);
  k.box(KIT.timber, 0.4, 0.09, 0.09, 0, ridge + 0.5, 0);
  // Offerings at its foot: flowers, a candle stub, a little posy.
  const bloom = new Kit();
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + (i / 5) * 1.8 + (r() - 0.5) * 0.2, rr = 0.68 + r() * 0.06;
    blob(bloom, SV.flowers[(i + b.id) % 4], 0.07, Math.sin(a) * rr, 0.42, Math.cos(a) * rr * 0.7 + 0.12);
    blob(bloom, SV.herb, 0.08, Math.sin(a) * rr, 0.36, Math.cos(a) * rr * 0.7 + 0.12);
  }
  k.add(candleMat, new THREE.CylinderGeometry(0.035, 0.035, 0.1, 5).translate(0.32, 0.41, 0.52));
  finish(k, ctx);
  anim(ctx.view).bloom = finish(bloom, ctx); // no flowers in winter (hidden in update)
}

// ------------------------------------------------------------------ healer's hut (4 × 4)
function makeHealer(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 19 + 7), k = new Kit();
  // A low cottage set to the left and back, with a lean-to on its right gable where herbs are dried and simples made.
  const w = 2.6, d = 2.1, cx = -0.35, z0 = -0.6, infill = wash('#7c9a52'), pnt = paint('#4f7a3a');
  const g = at(k, cx, 0, z0);
  const base = g.footing(w, d);
  const top = g.framedWalls(w, d, base, 1.9, infill);
  const rise = 1.7, ridge = g.thatchRoof(w, d, top, rise, infill, 0.32, 0.25, KIT.thatches[2]);
  const sm = g.chimney(w, ridge, -1, -0.3);
  g.door(0.25, d / 2, base, pnt, 1.55, 0.78);
  g.window(-0.75, base + 1.2, d / 2, pnt, true);
  g.window(0.3, base + 1.2, -d / 2, pnt, false, -1);
  // Herbs drying under the front eave.
  const ez = d / 2 + 0.3;
  g.beam(KIT.timber, [-w / 2 - 0.2, top + 0.02, ez], [w / 2 + 0.2, top + 0.02, ez], 0.08);
  for (const x of [-1.15, -0.85, -0.45, 0.85, 1.15]) g.add(SV.dried, new THREE.ConeGeometry(0.11, 0.42, 5).rotateX(Math.PI).translate(x, top - 0.25, ez));
  // The lean-to: three posts, a single thatched slope down from the gable, racks of drying bundles, a bench of jars.
  const lx0 = cx + w / 2 + 0.12, lx1 = 1.85, lz0 = z0 - d / 2 + 0.05, lz1 = z0 + d / 2 + 0.15, ly0 = top + 0.35, ly1 = 1.75;
  for (const z of [lz0 + 0.05, (lz0 + lz1) / 2, lz1 - 0.05]) { k.beam(KIT.timber, [lx1 - 0.08, 0, z], [lx1 - 0.08, ly1, z], 0.12); k.box(KIT.stone, 0.24, 0.12, 0.24, lx1 - 0.08, 0.06, z); }
  k.beam(KIT.timber, [lx1 - 0.08, ly1, lz0 - 0.1], [lx1 - 0.08, ly1, lz1 + 0.1], 0.12);
  const lw = lx1 - lx0 + 0.3, la = Math.atan2(ly0 - ly1, lx1 - lx0);
  for (let i = 0; i < 2; i++) k.add(KIT.thatches[2], new THREE.BoxGeometry(lw / Math.cos(la) + 0.1, 0.24, lz1 - lz0 + 0.5, 1, 1, 10)
    .rotateZ(-la).translate((lx0 + lx1) / 2 + 0.15, (ly0 + ly1) / 2 + 0.16 + i * 0.07, (lz0 + lz1) / 2), i ? 0.93 : 1.02);
  for (const y of [1.45, 1.0]) k.beam(KIT.timberLight, [lx0 + 0.3, y, lz0 + 0.1], [lx0 + 0.3, y, lz1 - 0.1], 0.05);
  for (let i = 0; i < 10; i++) k.box([SV.lavender, SV.dried, SV.sage][i % 3], 0.13, 0.34, 0.13, lx0 + 0.3, (i < 5 ? 1.45 : 1.0) - 0.2, lz0 + 0.3 + (i % 5) * 0.42);
  k.box(KIT.timberLight, 0.5, 0.07, 1.1, lx1 - 0.4, 0.75, z0 + 0.6);
  for (const s of [-0.45, 0.45]) k.box(KIT.timber, 0.4, 0.72, 0.07, lx1 - 0.4, 0.36, z0 + 0.6 + s);
  for (let i = 0; i < 4; i++) k.cyl([KIT.stone, KIT.timberLight, SV.leather, KIT.stoneDark][i], 0.07, 0.08, 0.16 + (i % 2) * 0.06, lx1 - 0.4, 0.87 + (i % 2) * 0.03, z0 + 0.25 + i * 0.24, 7);
  k.cyl(KIT.stone, 0.12, 0.09, 0.16, lx1 - 0.5, 0.87, z0 + 1.05, 7); // the mortar
  k.beam(KIT.timberLight, [lx1 - 0.5, 0.9, z0 + 1.05], [lx1 - 0.42, 1.1, z0 + 1.0], 0.04);
  // Herb garden in front: two raised beds edged with planks, rows of lavender, chamomile, sage; a path to the door.
  // The plants are their own group, cut back in winter (hidden in update), leaving the beds to the snow.
  const herbs = new Kit();
  const dx = cx + 0.25;
  k.box(SV.gravel, 0.7, 0.04, 1.5, dx, 0.02, 1.22);
  for (const [bx, bw] of [[-1.35, 1.2], [1.05, 1.6]] as [number, number][]) {
    const bz = 1.4, bd = 1.1;
    k.box(SV.earth, bw, 0.2, bd, bx, 0.1, bz);
    for (const s of [-1, 1]) { k.box(KIT.timberLight, bw + 0.08, 0.24, 0.06, bx, 0.12, bz + s * bd / 2); k.box(KIT.timberLight, 0.06, 0.24, bd, bx + s * bw / 2, 0.12, bz); }
    const rows = [SV.lavender, SV.chamomile, SV.sage];
    for (let row = 0; row < 3; row++) {
      const n = Math.round(bw / 0.3);
      for (let i = 0; i < n; i++) {
        const x = bx - bw / 2 + (i + 0.5) * (bw / n), z = bz - bd / 2 + 0.22 + row * 0.33;
        const m = rows[(row + (bx > 0 ? 1 : 0)) % 3];
        blob(herbs, m, m === SV.sage ? 0.15 : 0.14, x + (r() - 0.5) * 0.06, 0.33, z, 0.8);
      }
    }
  }
  // A straw bee skep on a stand by the chimney end.
  k.box(KIT.timberLight, 0.44, 0.06, 0.44, -1.78, 0.5, 0.25);
  for (const s of [-0.16, 0.16]) k.box(KIT.timber, 0.07, 0.48, 0.36, -1.78 + s, 0.24, 0.25);
  for (let i = 0; i < 4; i++) k.cyl(SV.skep, 0.19 - i * 0.043, 0.22 - i * 0.043, 0.12, -1.78, 0.6 + i * 0.11, 0.25, 9);
  k.box(KIT.window, 0.08, 0.05, 0.03, -1.78, 0.58, 0.46);
  finish(k, ctx);
  anim(ctx.view).bloom = finish(herbs, ctx);
  workSmoke(ctx, sm[0] + cx, sm[1], sm[2] + z0);
}

// ------------------------------------------------------------------ cemetery (10 × 8)
function makeCemetery(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 23 + 9), k = new Kit();
  const hw = 4.68, hd = 3.4, gate = 1.7;
  k.box(SV.grass, hw * 2, 0.04, hd * 2, 0, 0.02, 0);
  // Swept gravel paths: from the gate, and across in front of the graves.
  k.box(SV.gravel, 1.1, 0.03, 2.0, 0, 0.055, hd - 1.0);
  k.box(SV.gravel, hw * 2 - 0.6, 0.03, 0.75, 0, 0.055, 1.78);
  // The dry-stone wall, with a gap for the lychgate.
  stoneWall(k, [-hw, -hd], [hw, -hd]);
  stoneWall(k, [-hw, -hd], [-hw, hd]);
  stoneWall(k, [hw, -hd], [hw, hd]);
  stoneWall(k, [-hw, hd], [-gate / 2 - 0.1, hd]);
  stoneWall(k, [gate / 2 + 0.1, hd], [hw, hd]);
  // The lychgate: four oak posts, tie beams, a shingled roof with framed gables, and a gate standing ajar.
  const lz = hd - 0.25, lx = gate / 2 + 0.12, ld = 0.45, ltop = 2.0;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam(KIT.timber, [sx * lx, 0, lz + sz * ld], [sx * lx, ltop, lz + sz * ld], 0.16);
  for (const sz of [-1, 1]) k.beam(KIT.timber, [-lx - 0.2, ltop, lz + sz * ld], [lx + 0.2, ltop, lz + sz * ld], 0.14);
  for (const sx of [-1, 1]) {
    k.beam(KIT.timber, [sx * lx, ltop, lz - ld - 0.15], [sx * lx, ltop, lz + ld + 0.15], 0.14);
    k.beam(KIT.timber, [sx * lx, ltop - 0.5, lz - ld], [sx * lx, ltop - 0.05, lz - ld + 0.4], 0.08);
    k.beam(KIT.timber, [sx * lx, ltop - 0.5, lz + ld], [sx * lx, ltop - 0.05, lz + ld - 0.4], 0.08);
    k.box(KIT.timberLight, 0.36, 0.08, ld * 2 - 0.16, sx * (lx - 0.25), 0.5, lz); // benches for the bearers
  }
  const lridge = pitchedRoof(at(k, 0, 0, lz), SV.shingle, lx * 2, ld * 2 + 0.3, ltop, 1.05, { eave: 0.12, over: 0.22, t: 0.11, courses: 3, ridge: SV.shingleDark });
  void lridge;
  for (const sx of [-1, 1]) {
    k.gable(KIT.plaster, ld * 2 + 0.3, 1.0, 0.08, sx * (lx + 0.02), ltop, lz, Math.PI / 2);
    k.beam(KIT.timber, [sx * (lx + 0.08), ltop, lz], [sx * (lx + 0.08), ltop + 1.0, lz], 0.1);
  }
  for (const s of [-1, 1]) { // the gate, two leaves standing open inward
    const L = gate / 2 - 0.06, a = 0.65, dx = -s * Math.cos(a), dz = -Math.sin(a);
    k.box(KIT.timberLight, L, 0.8, 0.06, s * gate / 2 + dx * L / 2, 0.55, lz + dz * L / 2, Math.atan2(-dz, dx));
  }
  // A yew by the gate, and a standing cross on a stepped base in the other front corner.
  tree(k, 3.4, 2.25, 0.95, 'yew', r);
  const cx = -3.4, cz = 2.45;
  for (let i = 0; i < 3; i++) k.box(KIT.stone, 1.2 - i * 0.32, 0.18, 1.2 - i * 0.32, cx, 0.09 + i * 0.18, cz);
  k.box(KIT.stone, 0.22, 2.0, 0.18, cx, 0.54 + 1.0, cz);
  k.box(KIT.stone, 0.8, 0.2, 0.18, cx, 2.05, cz);
  k.add(KIT.stone, new THREE.TorusGeometry(0.26, 0.05, 4, 10).translate(cx, 2.05, cz));
  // A bench along the front wall.
  k.box(KIT.timberLight, 1.4, 0.08, 0.32, -1.9, 0.45, hd - 0.5);
  for (const s of [-0.6, 0.6]) k.box(KIT.timber, 0.08, 0.42, 0.28, -1.9 + s, 0.21, hd - 0.5);
  finish(k, ctx);
  const a = anim(ctx.view);
  a.graves = new THREE.Group(); a.graveCount = -1;
  ctx.body.add(a.graves);
  // Note: view.extra is left unset, so the old updater (serviceMeshes.ts) skips this cemetery; graves are drawn below.
}

const earthPlain = std(0x5e4630, 1, true, 0.12);
/** All the graves, as one merged mesh (rebuilt only when someone is buried). Slots from graveLocal (sim). */
function buildGraves(b: Building, into: THREE.Group) {
  for (const c of [...into.children]) { into.remove(c); (c as THREE.Mesh).geometry?.dispose(); }
  const list = b.graves ?? [];
  if (!list.length) return;
  const k = new Kit();
  list.forEach((gv, i) => {
    const [x, z] = graveLocal(b.kind, i), r = rng(gv.id * 31 + 3);
    const notable = isNotableGrave(gv), old = gv.died <= 0, tilt = (r() - 0.5) * 0.12, sz = z - 0.35;
    const stone = old ? KIT.stoneDark : KIT.stone;
    const g = at(k, x, 0, sz, (r() - 0.5) * 0.1);
    if (notable && !old) { // a stone cross
      g.box(KIT.stone, 0.36, 0.14, 0.26, 0, 0.07, 0);
      g.box(KIT.stone, 0.14, 1.05, 0.12, 0, 0.6, 0);
      g.box(KIT.stone, 0.54, 0.13, 0.12, 0, 0.82, 0);
    } else if (notable) { // a tall headstone with a rounded head
      g.box(stone, 0.56, 0.82, 0.16, 0, 0.41, 0, 0, 0, tilt);
      g.cyl(stone, 0.28, 0.28, 0.16, 0, 0.82, 0, 10, Math.PI / 2);
    } else if (!old && r() < 0.25) { // a wooden cross
      g.box(KIT.timberLight, 0.08, 0.8, 0.07, 0, 0.4, 0, 0, 0, tilt);
      g.box(KIT.timberLight, 0.4, 0.07, 0.07, 0, 0.58, 0, 0, 0, tilt);
    } else { // a slab with a rounded top, a little crooked
      const h = 0.42 + r() * 0.16;
      g.box(stone, 0.46, h, 0.13, 0, h / 2, 0, 0, 0, tilt);
      g.cyl(stone, 0.23, 0.23, 0.13, -Math.sin(tilt) * h / 2, h / 2 + Math.cos(tilt) * h / 2, 0, 6, Math.PI / 2, tilt);
    }
    // The mound: bare earth for a new grave, grassed over for an old one.
    k.box(old ? SV.grass : earthPlain, 0.56, old ? 0.08 : 0.15, 0.85, x, old ? 0.06 : 0.08, z + 0.12);
  });
  k.build(into);
}

// ------------------------------------------------------------------ chapel (6 × 8)
function makeChapel(b: Building, ctx: MeshCtx) {
  const k = new Kit();
  const door = paint('#5a3a22');
  // Nave (z −1.3 … 3.5) and a lower, narrower chancel behind it (z −3.7 … −1.3).
  const NW = 4.2, nf = 3.5, nb = -1.3, NL = nf - nb, nz = (nf + nb) / 2, ntop = 3.6, nrise = 2.65;
  const CW = 3.2, cb = -3.7, CL = nb - cb, cz = (nb + cb) / 2, ctop = 3.0, crise = 2.0;
  k.box(KIT.stoneDark, NW + 0.3, 0.4, NL + 0.3, 0, 0.2, nz);
  k.box(KIT.stoneDark, CW + 0.3, 0.4, CL + 0.3, 0, 0.2, cz);
  k.box(SV.lime, NW, ntop - 0.4, NL, 0, (ntop + 0.4) / 2, nz);
  k.box(SV.lime, CW, ctop - 0.4, CL, 0, (ctop + 0.4) / 2, cz);
  // Eaves cornice.
  k.box(SV.limeLight, NW + 0.18, 0.16, NL - 0.1, 0, ntop - 0.08, nz);
  k.box(SV.limeLight, CW + 0.18, 0.16, CL - 0.1, 0, ctop - 0.08, cz);
  // Quoins: alternating long and short dressed blocks up each corner.
  const quoins = (x: number, z: number, sz: number, y0: number, y1: number) => {
    const sx = Math.sign(x), n = Math.floor((y1 - y0) / 0.36);
    for (let i = 0; i < n; i++) {
      const y = y0 + 0.18 + i * 0.36, a = i % 2 ? 0.3 : 0.52, c = i % 2 ? 0.52 : 0.3;
      k.box(SV.limeLight, a, 0.32, 0.04, x - sx * (a / 2 - 0.02), y, z + sz * 0.02);
      k.box(SV.limeLight, 0.04, 0.32, c, x + sx * 0.02, y, z - sz * (c / 2 - 0.02));
    }
  };
  for (const sx of [-1, 1]) { quoins(sx * NW / 2, nf, 1, 0.4, ntop - 0.16); quoins(sx * CW / 2, cb, -1, 0.4, ctop - 0.16); }
  // Roofs: stone slates, ridge along the length (built with ridge along x, turned a quarter).
  pitchedRoof(at(k, 0, 0, nz - 0.06, Math.PI / 2), SV.slate, NL - 0.32, NW, ntop, nrise, { eave: 0.32, over: 0, t: 0.13, courses: 5, ridge: SV.slateDark, seg: 3.2, lift: 0.035 });
  const c0 = cb + 0.15, c1 = nb + 0.2;
  pitchedRoof(at(k, 0, 0, (c0 + c1) / 2, Math.PI / 2), SV.slate, c1 - c0, CW, ctop, crise, { eave: 0.3, over: 0, t: 0.13, courses: 4, ridge: SV.slateDark, seg: 3.2, lift: 0.035 });
  // Stone gables with raised copings.
  const gableEnd = (z: number, w: number, top: number, rise: number, face: number) => {
    k.gable(SV.lime, w, rise, 0.3, 0, top, z - face * 0.15);
    for (const s of [-1, 1]) k.beam(SV.limeLight, [s * (w / 2 + 0.16), top + 0.2, z - face * 0.14], [0, top + rise + 0.5, z - face * 0.14], 0.38);
    k.box(SV.limeLight, 0.46, 0.4, 0.46, 0, top + rise + 0.52, z - face * 0.14, Math.PI / 4);
  };
  gableEnd(nf, NW, ntop, nrise, 1);
  gableEnd(nb, NW, ntop, nrise, -1);
  gableEnd(cb, CW, ctop, crise, -1);
  // A small cross on the chancel gable.
  const cy = ctop + crise + 0.5;
  k.box(SV.limeLight, 0.12, 0.62, 0.12, 0, cy + 0.28, cb + 0.12);
  k.box(SV.limeLight, 0.4, 0.11, 0.11, 0, cy + 0.38, cb + 0.12);
  // The west front: a pointed doorway up two steps, a rose window above, and the bell-cote on the apex.
  k.box(KIT.stoneDark, 2.2, 0.14, 0.42, 0, 0.07, nf + 0.38);
  k.box(KIT.stoneDark, 1.8, 0.14, 0.3, 0, 0.21, nf + 0.27);
  archDoor(at(k, 0, 0, nf + 0.15), 0, 0.28, 1.05, 1.55, door);
  roseWindow(at(k, 0, 0, nf), 0, ntop + 0.85, 0.42);
  // Angle buttresses at the front corners, buttresses between the bays down the sides.
  for (const s of [-1, 1]) {
    buttress(at(k, s * (NW / 2 - 0.25), 0, nf), 0, 0.0, 2.7);
    buttress(at(k, s * NW / 2, 0, nf - 0.3, s * Math.PI / 2), 0, 0.0, 2.7);
    for (const z of [0.3, 1.9]) buttress(at(k, s * NW / 2, 0, z, s * Math.PI / 2), 0, 0.0, 2.9);
    buttress(at(k, s * NW / 2, 0, nb + 0.25, s * Math.PI / 2), 0, 0.0, 2.6);
    // Lancets in each bay, one in each chancel wall.
    for (const z of [-0.5, 1.1, 2.7]) lancet(at(k, s * NW / 2, 0, z, s * Math.PI / 2), 0, 1.45, 0.44, 1.3);
    lancet(at(k, s * CW / 2, 0, cz, s * Math.PI / 2), 0, 1.3, 0.38, 0.95);
  }
  // The east window: three lancets, the middle one taller.
  const east = at(k, 0, 0, cb, Math.PI);
  lancet(east, -0.55, 1.35, 0.34, 0.95); lancet(east, 0, 1.35, 0.38, 1.25); lancet(east, 0.55, 1.35, 0.34, 0.95);
  // Bell-cote: a block on the front apex, two piers, an arched cap and a cross; the bell hangs between the piers.
  const bz = nf - 0.15, by = ntop + nrise;
  k.box(SV.lime, 1.4, 1.0, 0.56, 0, by - 0.1, bz);
  k.box(SV.limeLight, 1.52, 0.12, 0.66, 0, by + 0.44, bz);
  for (const s of [-1, 1]) k.box(SV.lime, 0.32, 1.2, 0.5, s * 0.52, by + 1.1, bz);
  k.box(SV.limeLight, 1.56, 0.14, 0.62, 0, by + 1.77, bz);
  k.gable(SV.lime, 1.5, 0.62, 0.52, 0, by + 1.84, bz);
  for (const s of [-1, 1]) k.beam(SV.limeLight, [s * 0.82, by + 1.84, bz], [0, by + 2.5, bz], 0.16);
  k.box(SV.limeLight, 0.13, 0.78, 0.13, 0, by + 2.82, bz);
  k.box(SV.limeLight, 0.46, 0.12, 0.12, 0, by + 2.92, bz);
  k.beam(KIT.timber, [-0.4, by + 1.58, bz], [0.4, by + 1.58, bz], 0.12); // headstock
  const grp = finish(k, ctx, -0.1);
  const bell = new THREE.Group();
  bell.position.set(0, by + 1.52, bz);
  const bm = new THREE.Mesh(bellGeometry(0.5), new THREE.MeshStandardMaterial({ color: 0xa47c3c, roughness: 0.4, metalness: 0.6, flatShading: true }));
  bm.castShadow = true; bell.add(bm);
  grp.add(bell);
  anim(ctx.view).bell = bell;
}

// ------------------------------------------------------------------ festival green (8 × 8)
function makeGreen(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 29 + 11), k = new Kit();
  // The lawn, with a ring worn by the dancers round the maypole (bare earth, so it reads in winter too).
  k.box(SV.lawn, 7.7, 0.05, 7.7, 0, 0.025, 0);
  // White-washed boundary stones round the edge, so the green's outline still reads under snow.
  for (let i = 0; i < 24; i++) {
    const side = Math.floor(i / 6), u = -3.6 + (i % 6) * 1.44, e = 3.85;
    const [x, z] = side === 0 ? [u, -e] : side === 1 ? [e, u] : side === 2 ? [-u, e] : [-e, -u];
    if (side === 2 && Math.abs(x) < 1) continue; // the way in
    k.box(KIT.plaster, 0.22, 0.3, 0.22, x, 0.15, z, r() * 0.5);
  }
  k.add(SV.trodden, new THREE.RingGeometry(1.35, 2.3, 28, 1).rotateX(-Math.PI / 2).translate(0, 0.06, 0));
  // The maypole: banded in colours, a garland crown, a pennant; ribbons out to pegs round the ring.
  const H = 6.4;
  k.cyl(KIT.timberLight, 0.08, 0.13, H, 0, H / 2, 0, 8);
  for (let i = 0; i < 7; i++) k.cyl(SV.ribbons[i % 4], 0.135 - i * 0.006, 0.14 - i * 0.006, 0.18, 0, 0.9 + i * 0.62, 0, 8);
  k.add(SV.oak, new THREE.TorusGeometry(0.5, 0.09, 4, 12).rotateX(Math.PI / 2).translate(0, H - 0.75, 0));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; blob(k, SV.flowers[i % 4], 0.08, Math.cos(a) * 0.5, H - 0.7, Math.sin(a) * 0.5); }
  k.cyl(KIT.timber, 0.0, 0.11, 0.35, 0, H + 0.15, 0, 6);
  k.box(SV.ribbons[0], 0.6, 0.3, 0.03, 0.32, H - 0.15, 0);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2, rr = 2.0;
    k.beam(SV.ribbons[i % 5], [0, H - 0.8, 0], [Math.cos(a) * rr, 0.25, Math.sin(a) * rr], 0.035);
    k.box(KIT.timber, 0.06, 0.3, 0.06, Math.cos(a) * rr, 0.15, Math.sin(a) * rr);
  }
  // An old oak in the back corner, and bunting from a pole to the tree.
  tree(k, 2.0, -2.0, 0.9, 'oak', r);
  const pa: [number, number, number] = [-3.5, 2.6, -3.4], pb: [number, number, number] = [1.75, 2.75, -1.9];
  k.beam(KIT.timber, [pa[0], 0, pa[2]], [pa[0], pa[1] + 0.2, pa[2]], 0.12);
  const NB = 14;
  for (let i = 0; i <= NB; i++) {
    const u = i / NB, x = pa[0] + (pb[0] - pa[0]) * u, z = pa[2] + (pb[2] - pa[2]) * u, y = pa[1] + (pb[1] - pa[1]) * u - Math.sin(u * Math.PI) * 0.55;
    if (i < NB) {
      const u2 = (i + 1) / NB, x2 = pa[0] + (pb[0] - pa[0]) * u2, z2 = pa[2] + (pb[2] - pa[2]) * u2, y2 = pa[1] + (pb[1] - pa[1]) * u2 - Math.sin(u2 * Math.PI) * 0.55;
      k.beam(KIT.timber, [x, y, z], [x2, y2, z2], 0.02);
      const ang = Math.atan2(z2 - z, x2 - x);
      k.gable(SV.ribbons[i % 5], 0.26, -0.3, 0.02, (x + x2) / 2, (y + y2) / 2, (z + z2) / 2, -ang);
    }
  }
  // Trestle tables and benches for the feast, a barrel of ale.
  const table = (x: number, z: number, ry: number) => {
    const t = at(k, x, 0, z, ry);
    t.box(KIT.timberLight, 2.2, 0.08, 0.7, 0, 0.78, 0);
    for (const s of [-0.85, 0.85]) { t.beam(KIT.timber, [s, 0, -0.3], [s, 0.75, 0.0], 0.07); t.beam(KIT.timber, [s, 0, 0.3], [s, 0.75, 0.0], 0.07); }
    for (const s of [-1, 1]) { t.box(KIT.timberLight, 2.1, 0.07, 0.28, 0, 0.45, s * 0.65); for (const e of [-0.8, 0.8]) t.box(KIT.timber, 0.07, 0.42, 0.24, e, 0.21, s * 0.65); }
    for (let i = 0; i < 3; i++) t.cyl(KIT.timber, 0.05, 0.045, 0.12, -0.6 + i * 0.55 + r() * 0.1, 0.88, (r() - 0.5) * 0.3, 6);
  };
  table(-2.3, 2.5, 0.05);
  table(2.5, 2.3, -0.12);
  k.barrel(-3.5, 1.2, 0.85); k.barrel(-3.3, 0.6, 0.75);
  // A bonfire built ready for the festival night, in a ring of stones.
  const fx = -2.5, fz = -2.3;
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; k.add(KIT.stone, new THREE.DodecahedronGeometry(0.16, 0).translate(fx + Math.cos(a) * 0.62, 0.1, fz + Math.sin(a) * 0.62)); }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.beam(KIT.log, [fx + Math.cos(a) * 0.5, 0.05, fz + Math.sin(a) * 0.5], [fx, 1.15, fz], 0.11); }
  finish(k, ctx);
}

// ------------------------------------------------------------------ camp (8 × 6)
const flameMat = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff6a10, emissiveIntensity: 1.4, roughness: 1, flatShading: true });
const flameCore = new THREE.MeshStandardMaterial({ color: 0xffe080, emissive: 0xffc040, emissiveIntensity: 1.6, roughness: 1, flatShading: true });
function makeCamp(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 37 + 13), k = new Kit();
  // The covered cart the families came with, shafts down, a canvas tilt over hoops.
  const cw = at(k, -2.0, 0, 1.7, 0.08);
  cw.box(KIT.timberLight, 2.4, 0.12, 1.25, 0, 0.82, 0);
  for (const s of [-1, 1]) cw.box(KIT.timberLight, 2.4, 0.4, 0.07, 0, 1.08, s * 0.6);
  cw.box(KIT.timberLight, 0.07, 0.4, 1.2, -1.17, 1.08, 0);
  cw.add(SV.canvas, new THREE.CylinderGeometry(0.68, 0.68, 2.1, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).translate(0.05, 1.25, 0));
  for (const x of [-0.9, 0, 0.9]) cw.add(KIT.timberLight, new THREE.TorusGeometry(0.7, 0.03, 3, 10, Math.PI).rotateY(Math.PI / 2).translate(x, 1.25, 0));
  cw.cyl(KIT.timber, 0.05, 0.05, 1.55, 0, 0.55, 0, 6, Math.PI / 2);
  for (const s of [-1, 1]) wheel(cw, 0, 0.55, s * 0.74, 0.55);
  for (const s of [-1, 1]) cw.beam(KIT.timberLight, [1.15, 0.8, s * 0.4], [2.25, 0.08, s * 0.32], 0.08);
  // Sacks and a crate unloaded by the cart.
  for (let i = 0; i < 4; i++) blob(k, SV.sack, 0.3, -0.5 + (i % 2) * 0.55 + r() * 0.1, 0.3 + (i > 1 ? 0.38 : 0), 2.55 - (i % 2) * 0.1, 1.15);
  k.box(KIT.timberLight, 0.6, 0.5, 0.6, -3.45, 0.25, -0.1, 0.3);
  k.barrel(-3.5, 0.65, 0.8); k.barrel(-2.95, 0.05, 0.7);
  // Three tents.
  tent(at(k, -1.8, 0, -1.55, 0.05), 1.9, 1.55, 2.3, SV.canvas);
  tent(at(k, 1.0, 0, -1.7, -0.08), 1.75, 1.45, 2.1, SV.canvasDark);
  tent(at(k, 2.85, 0, 1.0, -Math.PI / 2 - 0.1), 1.7, 1.4, 1.6, SV.canvas);
  // Bedrolls aired in front of the tents.
  k.cyl(SV.canvasPatch, 0.14, 0.14, 0.8, -0.55, 0.14, -0.15, 7, 0, Math.PI / 2 - 0.3);
  k.cyl(SV.canvasDark, 0.14, 0.14, 0.8, 2.15, 0.14, -0.25, 7, 0, Math.PI / 2 + 0.4);
  // The fire: a ring of stones, ash, crossed logs, a tripod and pot; log seats round it.
  const fx = 0.9, fz = 0.65;
  k.cyl(SV.ash, 0.5, 0.55, 0.05, fx, 0.03, fz, 10);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; k.add(KIT.stone, new THREE.DodecahedronGeometry(0.15 + r() * 0.04, 0).translate(fx + Math.cos(a) * 0.6, 0.1, fz + Math.sin(a) * 0.6)); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI + 0.3; k.beam(KIT.log, [fx + Math.cos(a) * 0.38, 0.08, fz + Math.sin(a) * 0.38], [fx - Math.cos(a) * 0.38, 0.08, fz - Math.sin(a) * 0.38], 0.1); }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + 0.5; k.beam(KIT.timber, [fx + Math.cos(a) * 0.75, 0, fz + Math.sin(a) * 0.75], [fx, 1.45, fz], 0.05); }
  k.beam(SV.iron, [fx, 1.45, fz], [fx, 0.95, fz], 0.02);
  k.cyl(SV.iron, 0.2, 0.15, 0.26, fx, 0.82, fz, 8);
  k.cyl(KIT.log, 0.17, 0.17, 1.1, fx, 0.17, fz + 1.35, 7, 0, Math.PI / 2);
  k.cyl(KIT.log, 0.17, 0.17, 1.0, fx - 1.25, 0.17, fz + 0.2, 7, Math.PI / 2, 0);
  // Alda's hand quern on a sack cloth, and firewood.
  k.box(SV.canvasPatch, 0.9, 0.02, 0.8, 2.75, 0.02, 2.4, 0.2);
  k.cyl(KIT.stone, 0.32, 0.34, 0.14, 2.75, 0.1, 2.4, 10);
  k.cyl(KIT.stone, 0.3, 0.32, 0.12, 2.75, 0.23, 2.4, 10);
  k.beam(KIT.timber, [2.97, 0.29, 2.4], [2.97, 0.55, 2.4], 0.05);
  k.woodpile(1.25, 2.6, 1.0, 2);
  finish(k, ctx);
  // Flames (flicker in update) and smoke from the fire.
  const fl = new THREE.Group(); fl.position.set(fx, 0.12, fz);
  const flames: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const m = new THREE.Mesh(new THREE.ConeGeometry(i ? 0.14 : 0.2, i ? 0.42 : 0.6, 5).translate(0, i ? 0.21 : 0.3, 0), i ? flameMat : flameCore);
    if (i) m.position.set(Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16);
    fl.add(m); flames.push(m);
  }
  ctx.body.add(fl);
  const smoke: THREE.Mesh[] = [];
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 5), (ctx.mats.smoke as THREE.Material).clone());
    ctx.body.add(s); smoke.push(s);
  }
  const a = anim(ctx.view); a.flames = flames; a.smoke = smoke; a.smokeAt = new THREE.Vector3(fx, 1.0, fz);
}

// ------------------------------------------------------------------ fire watch (4 × 3)
function makeFirepost(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 41 + 17), k = new Kit();
  // (front of the plot, z > 1, holds the bucket rack)
  // The bucket shed: open at the front, a boarded back wall with the buckets on pegs, thatched.
  const sx0 = -1.75, sx1 = 0.65, sw = sx1 - sx0, scx = (sx0 + sx1) / 2, sz0 = -1.3, sz1 = 0.95, sd = sz1 - sz0, scz = (sz0 + sz1) / 2, top = 2.15;
  for (const x of [sx0 + 0.08, sx1 - 0.08]) for (const z of [sz0 + 0.08, sz1 - 0.08]) {
    k.box(KIT.stone, 0.32, 0.16, 0.32, x, 0.08, z);
    k.beam(KIT.timber, [x, 0.16, z], [x, top, z], 0.16);
  }
  for (const z of [sz0 + 0.08, sz1 - 0.08]) k.beam(KIT.timber, [sx0 - 0.05, top - 0.05, z], [sx1 + 0.05, top - 0.05, z], 0.15);
  for (const x of [sx0 + 0.08, sx1 - 0.08]) k.beam(KIT.timber, [x, top - 0.05, sz0], [x, top - 0.05, sz1], 0.14);
  k.add(KIT.timberLight, new THREE.BoxGeometry(sw - 0.16, top - 0.2, 0.06, Math.round(sw / 0.22), 1, 1).translate(scx, 0.16 + (top - 0.2) / 2, sz0 + 0.06));
  for (const x of [sx0 + 0.08, sx1 - 0.08]) k.add(KIT.timberLight, new THREE.BoxGeometry(0.06, 1.1, sd - 0.2, 1, 1, 6).translate(x, 0.75, scz));
  // Gable to the street and open, so the buckets on the back wall show; boarded gable at the back.
  const ridge = pitchedRoof(at(k, scx, 0, scz, Math.PI / 2), KIT.thatches[1], sd, sw, top, 1.3, { eave: 0.12, over: 0.22, t: 0.26, courses: 3, ridge: KIT.thatchDark, lift: 0.06, seg: 3 });
  k.gable(KIT.timberLight, sw, 1.3, 0.06, scx, top, sz0 + 0.06);
  k.beam(KIT.timber, [scx, top, sz1 - 0.02], [scx, ridge, sz1 - 0.02], 0.1);
  k.beam(KIT.timber, [scx - sw * 0.3, top + 0.52, sz1 - 0.02], [scx + sw * 0.3, top + 0.52, sz1 - 0.02], 0.1);
  // Leather buckets, two rows on peg rails.
  for (const [y, n] of [[1.6, 5], [1.0, 4]] as [number, number][]) {
    k.box(KIT.timber, sw - 0.3, 0.08, 0.08, scx, y + 0.22, sz0 + 0.14);
    for (let i = 0; i < n; i++) {
      const x = sx0 + 0.42 + i * ((sw - 0.84) / (n - 1));
      k.cyl(SV.leather, 0.15, 0.12, 0.32, x, y, sz0 + 0.27, 6);
      k.cyl(KIT.timber, 0.155, 0.155, 0.04, x, y + 0.15, sz0 + 0.27, 6);
    }
  }
  // A bucket rack out in front, where the whole street can see the red buckets.
  const rz = 1.22, rx0 = sx0 + 0.15, rx1 = sx1 - 0.1;
  for (const x of [rx0, rx1]) { k.beam(KIT.timber, [x, 0, rz], [x, 1.45, rz], 0.1); k.beam(KIT.timber, [x, 0, rz - 0.25], [x, 0, rz + 0.2], 0.08); }
  k.beam(KIT.timber, [rx0 - 0.08, 1.4, rz], [rx1 + 0.08, 1.4, rz], 0.09);
  for (let i = 0; i < 5; i++) {
    const x = rx0 + 0.3 + i * ((rx1 - rx0 - 0.6) / 4), y = 1.0;
    k.beam(KIT.timber, [x - 0.1, 1.36, rz], [x, y + 0.2, rz], 0.02); k.beam(KIT.timber, [x + 0.1, 1.36, rz], [x, y + 0.2, rz], 0.02);
    k.cyl(SV.leather, 0.16, 0.12, 0.32, x, y, rz, 7);
    k.cyl(KIT.timber, 0.165, 0.165, 0.04, x, y + 0.15, rz, 8);
  }
  // Fire hooks on brackets under the eave, a stack of spare buckets, a great water tub.
  for (const s of [0, 1]) k.beam(KIT.timberLight, [sx0 - 0.06, 1.75 - s * 0.16, sz0 - 0.15], [sx0 - 0.06, 1.75 - s * 0.16, sz1 + 0.2], 0.05);
  for (const s of [0, 1]) k.beam(SV.iron, [sx0 - 0.06, 1.75 - s * 0.16, sz1 + 0.2], [sx0 - 0.06, 1.65 - s * 0.16, sz1 + 0.35], 0.04);
  k.cyl(KIT.timberLight, 0.5, 0.45, 0.7, -1.35, 0.35, 0.25, 12);
  for (const y of [0.12, 0.58]) k.cyl(KIT.timber, 0.51, 0.51, 0.05, -1.35, y, 0.25, 12);
  k.cyl(SV.water, 0.45, 0.45, 0.04, -1.35, 0.66, 0.25, 12);
  for (let i = 0; i < 3; i++) k.cyl(SV.leather, 0.15, 0.12, 0.3, -0.3 + (i % 2) * 0.05, 0.15 + i * 0.12, 0.2 + (r() - 0.5) * 0.04, 8);
  // The bell tower: four braced posts, a little pyramid roof, the bell and its rope, a ladder up the front.
  const tx = 1.45, tz = -0.15, th = 4.3, hw = 0.38;
  for (const ax of [-1, 1]) for (const az of [-1, 1]) {
    k.box(KIT.stone, 0.3, 0.16, 0.3, tx + ax * hw, 0.08, tz + az * hw);
    k.beam(KIT.timber, [tx + ax * hw, 0.16, tz + az * hw], [tx + ax * (hw - 0.04), th, tz + az * (hw - 0.04)], 0.15);
  }
  for (const y of [1.4, 2.8]) for (const s of [-1, 1]) {
    k.beam(KIT.timber, [tx - hw, y - 1.2, tz + s * hw], [tx + hw, y, tz + s * hw], 0.07);
    k.beam(KIT.timber, [tx + s * hw, y - 1.2, tz - hw], [tx + s * hw, y, tz + hw], 0.07);
  }
  for (const y of [th - 0.05, 2.9]) {
    for (const s of [-1, 1]) { k.beam(KIT.timber, [tx - hw - 0.08, y, tz + s * hw], [tx + hw + 0.08, y, tz + s * hw], 0.12); k.beam(KIT.timber, [tx + s * hw, y, tz - hw - 0.08], [tx + s * hw, y, tz + hw + 0.08], 0.12); }
  }
  k.box(KIT.timberLight, hw * 2 + 0.1, 0.06, hw * 2 + 0.1, tx, 2.92, tz); // watch floor
  k.add(SV.shingle, new THREE.ConeGeometry(0.8, 1.0, 4, 1).rotateY(Math.PI / 4).translate(tx, th + 0.5, tz));
  k.box(KIT.timber, 0.07, 0.5, 0.07, tx, th + 1.15, tz);
  k.beam(KIT.timber, [tx, th - 0.1, tz - hw], [tx, th - 0.1, tz + hw], 0.1); // bell beam
  k.beam(KIT.thatchDark, [tx + 0.05, th - 0.7, tz + 0.08], [tx + hw + 0.1, 1.2, tz + hw + 0.12], 0.025); // bell rope
  const lad = at(k, tx, 0, tz + hw + 0.12, 0);
  for (const s of [-1, 1]) lad.beam(KIT.timberLight, [s * 0.2, 0, 0.55], [s * 0.2, 2.95, 0.0], 0.06);
  for (let i = 1; i < 9; i++) { const u = i / 9; lad.box(KIT.timberLight, 0.4, 0.04, 0.05, 0, u * 2.95, 0.55 - u * 0.55); }
  finish(k, ctx);
  const bell = new THREE.Group(); bell.position.set(tx, th - 0.15, tz);
  const bm = new THREE.Mesh(bellGeometry(0.45), new THREE.MeshStandardMaterial({ color: 0xa47c3c, roughness: 0.4, metalness: 0.6, flatShading: true }));
  bm.castShadow = true; bell.add(bm); ctx.body.add(bell);
  anim(ctx.view).bell = bell;
}


// ------------------------------------------------------------------ market (10 × 8)
// A gravelled square round a stone market cross, ringed by six stall frames. On market day (the last day of each
// season, in daylight) the stalls are dressed: striped awnings, trestles and goods; the rest of the season they stand bare.
const TRADER_TILT = std(0x6a4a8a, 1, true, 0.05);
const STALL_GOODS = [0x8a5a2e, 0xc9a25a, 0x6d8a3a, 0xb04a32, 0x7a7a72, 0xd8c08a].map((c) => std(c, 1, true, 0.12));
function makeMarket(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 31 + 7), k = new Kit(), kd = new Kit();
  k.box(SV.gravel, 9.8, 0.05, 7.8, 0, 0.025, 0);
  // Kerb stones round the square, so it reads in snow; the way in to the south.
  for (let i = 0; i < 28; i++) {
    const side = i % 4, u = -1 + ((Math.floor(i / 4) + 0.5) / 7) * 2;
    const [x, z] = side === 0 ? [u * 4.8, -3.85] : side === 1 ? [4.85, u * 3.8] : side === 2 ? [u * 4.8, 3.85] : [-4.85, u * 3.8];
    if (side === 2 && Math.abs(x) < 1.2) continue;
    k.box(KIT.stone, 0.4, 0.14, 0.3, x, 0.07, z, side % 2 ? Math.PI / 2 : 0);
  }
  // The market cross: three stepped courses, a tapering shaft and a cross head.
  for (let i = 0; i < 3; i++) k.box(SV.lime, 1.9 - i * 0.5, 0.22, 1.9 - i * 0.5, 0.6, 0.11 + i * 0.22, 0.4, 0.785 * (i % 2) * 0);
  k.cyl(SV.limeLight, 0.12, 0.17, 2.6, 0.6, 0.66 + 1.3, 0.4, 6);
  k.box(SV.limeLight, 0.16, 0.7, 0.16, 0.6, 3.2, 0.4);
  k.box(SV.limeLight, 0.6, 0.15, 0.16, 0.6, 3.25, 0.4);
  // Stalls.
  MARKET_STALLS.forEach(([x, z, ry], i) => {
    const t = at(k, x, 0, z, ry), d = at(kd, x, 0, z, ry);
    // The frame: four posts and a ridge, always there.
    for (const sx of [-0.95, 0.95]) for (const sz of [-0.5, 0.5]) t.box(KIT.timber, 0.09, sz < 0 ? 2.15 : 1.85, 0.09, sx, sz < 0 ? 1.07 : 0.92, sz);
    t.box(KIT.timber, 2.0, 0.08, 0.08, 0, 2.15, -0.5); t.box(KIT.timber, 2.0, 0.08, 0.08, 0, 1.85, 0.5);
    // Off days: a bare trestle board leant against the back.
    // Market day: the counter, a striped awning sloping to the front, and goods.
    d.box(KIT.timberLight, 1.85, 0.07, 0.75, 0, 0.82, 0.1);
    for (const sx of [-0.8, 0.8]) d.box(KIT.timber, 0.07, 0.8, 0.6, sx, 0.4, 0.1);
    const a = SV.ribbons[i % 4], w = SV.canvas;
    for (let s = 0; s < 6; s++) d.box(s % 2 ? w : a, 0.34, 0.03, 1.25, -0.85 + s * 0.34, 2.03, 0.02, 0, 0.24);
    d.box(a, 2.04, 0.18, 0.02, 0, 1.78, 0.66); // the scalloped valance, simplified
    const g = (j: number) => STALL_GOODS[(i * 2 + j + Math.floor(r() * 3)) % STALL_GOODS.length];
    for (let j = 0; j < 3; j++) {
      const gx = -0.55 + j * 0.55;
      d.cyl(SV.skep, 0.2, 0.15, 0.14, gx, 0.92, 0.1, 7);
      for (let q = 0; q < 4; q++) d.box(g(j), 0.1, 0.09, 0.1, gx + (r() - 0.5) * 0.2, 1.02, 0.1 + (r() - 0.5) * 0.2, r());
    }
    d.box(SV.sack, 0.38, 0.5, 0.32, -1.25, 0.25, -0.1, 0.3);
    if (i % 2) k.barrel(x + Math.cos(ry) * 1.3, z - Math.sin(ry) * 1.3 - 0.2, 0.7);
  });
  // A pair of handcarts that bring the goods in.
  const cart = at(kd, -3.6, 0, 2.6, 0.5);
  cart.box(KIT.timberLight, 1.0, 0.25, 0.7, 0, 0.55, 0); cart.box(STALL_GOODS[1], 0.8, 0.2, 0.5, 0, 0.75, 0);
  cart.beam(KIT.timber, [0.5, 0.5, -0.2], [1.3, 0.2, -0.2], 0.05); cart.beam(KIT.timber, [0.5, 0.5, 0.2], [1.3, 0.2, 0.2], 0.05);
  finish(k, ctx);
  anim(ctx.view).bloom = finish(kd, ctx); // the market-day dressing (shown by update.market)
  // Eastmere's traders: a covered wagon with a dyed tilt at the south-east corner, a trestle of their wares beside it.
  const kt = new Kit(), wg = at(kt, 2.9, 0, 2.7, 0);
  wg.box(KIT.timberLight, 2.0, 0.18, 1.1, 0, 0.75, 0);
  for (const sz of [-0.55, 0.55]) wg.box(KIT.timber, 2.0, 0.35, 0.06, 0, 1.0, sz);
  wg.add(TRADER_TILT, new THREE.CylinderGeometry(0.62, 0.62, 1.9, 10, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2).translate(0, 1.15, 0));
  for (const sx of [-0.7, 0.7]) for (const sz of [-0.62, 0.62]) wheel(wg, sx, 0.42, sz, 0.4);
  wg.beam(KIT.timber, [-1.0, 0.65, 0], [-1.9, 0.35, 0], 0.05);
  const tt = at(kt, 1.6, 0, 1.55, 0);
  tt.box(KIT.timberLight, 1.3, 0.06, 0.55, 0, 0.75, 0);
  for (const sx of [-0.55, 0.55]) tt.box(KIT.timber, 0.06, 0.72, 0.45, sx, 0.36, 0);
  for (let i = 0; i < 3; i++) tt.cyl(STALL_GOODS[(i + 3) % STALL_GOODS.length], 0.09, 0.09, 0.5, -0.4 + i * 0.4, 0.86, 0, 6, 0, Math.PI / 2); // bolts of cloth
  tt.box(TRADER_TILT, 0.3, 0.2, 0.3, 0.5, 0.9, 0.1);
  const tg = finish(kt, ctx); tg.visible = false; anim(ctx.view).traders = tg;
  void r;
}

// ------------------------------------------------------------------ training ground (8 × 6)
// Beaten earth inside a post-and-rail fence; straw archery butts on trestles at the far end, two pells (posts hacked
// at with practice swords), straw-sack dummies on crosses, a rack of spears and a bench with bows and a quiver.
function makeDrillyard(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 53 + 7), k = new Kit();
  k.box(SV.trodden, 7.7, 0.05, 5.7, 0, 0.025, 0);
  // The fence (open at the front, z > 0, where the men come in).
  const post = (x: number, z: number) => k.box(KIT.timber, 0.14, 1.05, 0.14, x, 0.52, z, (r() - 0.5) * 0.2);
  for (let i = 0; i <= 6; i++) { const x = -3.8 + i * (7.6 / 6); post(x, -2.85); }
  for (let i = 1; i <= 4; i++) { const z = -2.85 + i * (5.7 / 5); post(-3.8, z); post(3.8, z); }
  for (const y of [0.45, 0.9]) {
    k.beam(KIT.timberLight, [-3.8, y, -2.85], [3.8, y, -2.85], 0.06);
    for (const x of [-3.8, 3.8]) k.beam(KIT.timberLight, [x, y, -2.85], [x, y, 1.7], 0.06);
  }
  // Archery butts: straw drums on trestles, painted rings, a few arrows stuck in.
  const strawM = SV.skep, white = KIT.plaster, red = SV.ribbons[0];
  for (const x of [-2.4, -0.4]) {
    const t = at(k, x, 0, -2.25, 0);
    t.beam(KIT.timber, [-0.5, 0, -0.25], [-0.35, 1.3, 0.05], 0.06); t.beam(KIT.timber, [0.5, 0, -0.25], [0.35, 1.3, 0.05], 0.06);
    t.beam(KIT.timber, [-0.5, 0, 0.35], [-0.35, 1.3, 0.05], 0.06); t.beam(KIT.timber, [0.5, 0, 0.35], [0.35, 1.3, 0.05], 0.06);
    t.cyl(strawM, 0.62, 0.62, 0.32, 0, 1.15, 0.15, 14, Math.PI / 2);
    t.cyl(white, 0.42, 0.42, 0.02, 0, 1.15, 0.32, 14, Math.PI / 2);
    t.cyl(red, 0.25, 0.25, 0.025, 0, 1.15, 0.33, 12, Math.PI / 2);
    t.cyl(KIT.timber, 0.1, 0.1, 0.03, 0, 1.15, 0.34, 8, Math.PI / 2);
    for (let i = 0; i < 3; i++) { const ax = (r() - 0.5) * 0.6, ay = 1.15 + (r() - 0.5) * 0.6; t.beam(KIT.timberLight, [ax, ay, 0.3], [ax + (r() - 0.5) * 0.1, ay - 0.05, 0.85], 0.015); }
  }
  // A shooting line of pegs and a mark on the ground.
  for (let i = 0; i < 5; i++) k.box(KIT.timber, 0.06, 0.25, 0.06, -3 + i * 0.75, 0.12, 1.3);
  // Pells: thick posts, hacked and scarred.
  for (const [x, z] of [[1.4, -1.9], [2.6, -1.9]] as const) { k.cyl(KIT.log, 0.15, 0.17, 1.7, x, 0.85, z, 8); k.box(KIT.timberLight, 0.2, 0.08, 0.36, x, 1.25, z + 0.02, 0.3); }
  // Straw dummies on crosses.
  for (const [x, z] of [[1.6, -0.2], [2.9, 0.2]] as const) {
    const t = at(k, x, 0, z, r() * 0.6);
    t.cyl(KIT.timber, 0.05, 0.05, 1.7, 0, 0.85, 0, 6);
    t.beam(KIT.timber, [-0.45, 1.35, 0], [0.45, 1.35, 0], 0.05);
    t.cyl(SV.sack, 0.24, 0.2, 0.75, 0, 1.15, 0, 8);
    t.add(SV.sack, new THREE.SphereGeometry(0.17, 8, 6).translate(0, 1.7, 0));
    t.beam(SV.sack, [0.2, 1.35, 0], [0.42, 1.25, 0], 0.07); t.beam(SV.sack, [-0.2, 1.35, 0], [-0.42, 1.25, 0], 0.07);
  }
  // Spear rack: an A-frame with spears leaning in.
  { const t = at(k, -3.2, 0, -0.2, Math.PI / 2);
    t.beam(KIT.timber, [-0.8, 1.1, 0], [0.8, 1.1, 0], 0.07);
    for (const sx of [-0.8, 0.8]) { t.beam(KIT.timber, [sx, 0, -0.35], [sx, 1.15, 0], 0.06); t.beam(KIT.timber, [sx, 0, 0.35], [sx, 1.15, 0], 0.06); }
    for (let i = 0; i < 7; i++) { const x = -0.65 + i * 0.22; t.beam(KIT.timberLight, [x, 0, 0.3], [x + 0.03, 2.3, -0.12], 0.025); t.add(SV.iron, new THREE.ConeGeometry(0.04, 0.2, 4).translate(x + 0.035, 2.4, -0.15)); }
    for (const sz of [-0.5, 0.5]) t.add(KIT.timberLight, new THREE.CylinderGeometry(0.28, 0.28, 0.05, 10).rotateX(Math.PI / 2).translate(-0.2 + sz, 0.32, sz * 0.75)); // shields
  }
  // A bench with bows and a quiver; a water barrel.
  { const t = at(k, -1.4, 0, 0.6, 0);
    t.box(KIT.timberLight, 1.6, 0.07, 0.36, 0, 0.45, 0);
    for (const sx of [-0.65, 0.65]) t.box(KIT.timber, 0.07, 0.42, 0.3, sx, 0.21, 0);
    // Two bows laid on the bench: a bent stave (four short pieces along an arc) and its string.
    for (const sx of [-0.45, 0.05]) {
      const arc = (u: number): [number, number, number] => [sx + Math.sin(u) * 0.62, 0.52, 0.02 - (Math.cos(u) - Math.cos(0.75)) * 0.32];
      for (let i = 0; i < 4; i++) t.beam(KIT.timber, arc(-0.75 + (i * 1.5) / 4), arc(-0.75 + ((i + 1) * 1.5) / 4), 0.035);
      t.beam(KIT.plaster, arc(-0.75), arc(0.75), 0.008);
    }
    t.cyl(SV.leather, 0.08, 0.07, 0.5, 0.6, 0.72, 0, 8, 0.3);
  }
  k.barrel(3.3, 1.2, 0.75);
  finish(k, ctx);
}

export const build: KitBuilders = {
  well: makeWell, shrine: makeShrine, healer: makeHealer, cemetery: makeCemetery, chapel: makeChapel,
  green: makeGreen, camp: makeCamp, firepost: makeFirepost, market: makeMarket, drillyard: makeDrillyard,
};

/** Candlelit glass glows as the light goes: read from the scene's sun (found once per scene). */
const suns = new WeakMap<THREE.Object3D, THREE.DirectionalLight | null>();
function glow(view: BView) {
  let root: THREE.Object3D = view.group; while (root.parent) root = root.parent;
  let sun = suns.get(root);
  if (sun === undefined) { sun = null; root.traverse((o) => { if (!sun && (o as THREE.DirectionalLight).isDirectionalLight) sun = o as THREE.DirectionalLight; }); suns.set(root, sun); }
  const day = sun ? Math.min(1, sun.intensity / 2.4) : 1;
  glassMat.emissiveIntensity = 0.06 + 0.9 * (1 - day) ** 1.5;
  candleMat.emissiveIntensity = 0.6 + 1.0 * (1 - day);
}

/** Flowers and herbs show from spring to autumn; winter cuts them back. */
const bloomSeason = (view: BView, t: number) => { const a = anims.get(view); if (a?.bloom) a.bloom.visible = Math.floor(t / SEASON_SECS) % 4 !== 3; };
export const update: KitUpdaters = {
  shrine(_b, view, t) { glow(view); bloomSeason(view, t); },
  healer(_b, view, t) { bloomSeason(view, t); },
  // Stalls dressed on market day: the last day of the season, dawn to dusk.
  market(b, view, t) {
    const a = anims.get(view); if (!a?.bloom) return;
    const st = t % SEASON_SECS, dt = (t % DAY_SECS) / DAY_SECS;
    a.bloom.visible = b.built >= 1 && st >= (DAYS_PER_SEASON - 1) * DAY_SECS && dt >= WORK_START - 0.03 && dt <= WORK_END + 0.03;
    if (a.traders) a.traders.visible = a.bloom.visible && (b.traders ?? 0) > 0;
  },
  cemetery(b, view) {
    const a = anims.get(view); if (!a?.graves) return;
    const n = b.graves?.length ?? 0;
    if (n !== a.graveCount) { buildGraves(b, a.graves); a.graveCount = n; }
  },
  // The chapel bell swings while the priest holds a service.
  chapel(b, view, t) {
    glow(view);
    const a = anims.get(view); if (!a?.bell) return;
    const ringing = b.built >= 1 && t - b.lastWork < 1.5;
    a.bell.rotation.x = ringing ? Math.sin(t * 5) * 0.6 : a.bell.rotation.x * 0.9;
  },
  // The fire watch's bell rings out when the watch itself is burning (other fires are seen by the people, not here).
  firepost(b, view, t) {
    const a = anims.get(view); if (!a?.bell) return;
    a.bell.rotation.z = view.flames ? Math.sin(t * 7) * 0.7 : a.bell.rotation.z * 0.9;
    void b;
  },
  camp(b, view, t) {
    const a = anims.get(view); if (!a?.flames || !a.smoke || !a.smokeAt) return;
    const lit = b.built >= 1;
    a.flames.forEach((f, i) => {
      f.visible = lit;
      const s = 0.75 + 0.3 * Math.sin(t * (9 + i * 2.3) + i * 1.7) + 0.12 * Math.sin(t * 23 + i);
      f.scale.set(0.9 + 0.1 * Math.sin(t * 7 + i), s, 0.9 + 0.1 * Math.cos(t * 6 + i));
    });
    a.smoke.forEach((m, i) => {
      const p = (t * 0.3 + i / a.smoke!.length) % 1;
      m.visible = lit;
      m.position.set(a.smokeAt!.x + Math.sin(p * 3 + i) * 0.25 + p * 0.6, a.smokeAt!.y + p * 4, a.smokeAt!.z + p * 0.3);
      m.scale.setScalar(0.5 + p * 1.4);
      (m.material as THREE.MeshStandardMaterial).opacity = 0.45 * (1 - p);
    });
  },
};
