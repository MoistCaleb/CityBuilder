// Kit-built buildings: industry (see kit/registry.ts). Each entry draws one kind into ctx.body, door to +z, within its
// DEFS footprint; the optional update runs every frame.
//
// Wood and iron: the woodcutter's lean-to log store and yard, the bog-iron diggings (a muddy pit with rusty ore),
// the charcoal burner's clamp with the collier's hut, the bloomery's clay shaft furnace with its bellows, the smithy
// (an open-fronted forge in the family's colours) and the silver mine (a rocky hill, a timbered adit, a windlass).
// Fires glow and smoke while the place is worked, bellows pump, the grindstone and the windlass turn.
import * as THREE from 'three';
import type { Building } from '../../sim/types';
import type { BView, MeshCtx } from '../town';
import { KIT, Kit, paint, rng, std, wash } from '../kit';
import type { KitBuilders, KitUpdaters } from './registry';
import {
  IND, barrow, basket, bogWater, cordwood, ns, thatchSlopes, drawSmoke, glowMat, heap, ladder, leanTo, log, lump, makeSmoke, mound,
  planks, post, reeds, roughen, sack, tool, transplant, tub, tubWater, type Smoke,
} from './industryParts';

// ------------------------------------------------------------------ per-building state (view.extra.ind)
interface Ind {
  smoke: Smoke[];
  glow?: THREE.MeshStandardMaterial; // flares while worked, dies down after
  glowIdle?: number; // how bright it stays between spells of work (a clamp smoulders for days)
  spin?: { o: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number };
  bellows?: { top: THREE.Object3D; skin: THREE.Object3D; phase: number }[];
  sparks?: { p: THREE.Points; n: number; x: number; y: number; z: number };
  swing?: { o: THREE.Object3D; amp: number; speed: number };
  lever?: THREE.Object3D;
  smokeIdle?: number; // how long after work the smoke goes on (s)
}
const ind = (v: BView) => v.extra?.ind as Ind | undefined;

const sparkMat = new THREE.PointsMaterial({ color: 0xffc860, size: 0.09 });

/** A Kit built into its own group (for a part that moves), placed at (x, y, z) in the body. */
function moving(ctx: MeshCtx, k: Kit, x: number, y: number, z: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  k.build(g);
  ctx.body.add(g);
  return g;
}

// ------------------------------------------------------------------ woodcutter (4 × 4)
/** An open-fronted lean-to full of cordwood at the back; trunks, a sawhorse and a chopping block in the yard. */
function woodcutter(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 11 + 5), k = new Kit();
  const fx = r() < 0.5 ? 1 : -1; // which side the trunks lie
  const straw = KIT.thatches[Math.floor(r() * 3)];
  // The log store: posts, a plank back wall, a thatched lean-to falling to the front.
  const zF = -0.3, zB = -1.85, hF = 1.95, hB = 2.5, x0 = -1.75, x1 = 1.75;
  for (const x of [x0, 0, x1]) { post(k, x, zF, hF); post(k, x, zB, hB); }
  for (const x of [x0, x1]) { k.beam(KIT.timber, [x, hF - 0.1, zF], [x, hB - 0.1, zB], 0.14); k.beam(KIT.timber, [x, 1.2, zF], [x, 0.6, zB + 0.05], 0.1); }
  k.beam(KIT.timber, [x0 - 0.1, hF - 0.06, zF], [x1 + 0.1, hF - 0.06, zF], 0.16); // front plate
  k.beam(KIT.timber, [x0 - 0.1, hB - 0.06, zB], [x1 + 0.1, hB - 0.06, zB], 0.15);
  for (const s of [-1, 1]) for (const x of [x0, 0, x1]) if (x + s * 0.5 > x0 && x + s * 0.5 < x1) k.beam(KIT.timber, [x + s * 0.5, hF - 0.06, zF + 0.02], [x, hF - 0.55, zF + 0.02], 0.08); // knee braces
  planks(k, x0, x1, zB - 0.08, hB - 0.1);
  leanTo(k, straw, x0 - 0.22, x1 + 0.22, zB - 0.1, hB + 0.12, zF + 0.1, hF + 0.02, 0.3, 4);
  // Cordwood stacked to the eaves, cut ends out; one bay fuller than the other.
  const full = 1.6 + r() * 0.1, part = 0.8 + r() * 0.5;
  cordwood(k, -fx * 0.85, -1.1, 1.6, fx > 0 ? full : part, 1.3, 1);
  cordwood(k, fx * 0.85, -1.1, 1.6, fx > 0 ? part : full, 1.3, 1);
  // The yard: felled trunks on bearers along the side.
  const tx = fx * 1.3;
  for (const z of [0.25, 1.55]) k.box(KIT.timber, 1.1, 0.14, 0.18, tx, 0.07, z);
  const n = 3 + Math.floor(r() * 2);
  for (let i = 0; i < n; i++) {
    const top = i >= 3, rr = 0.2 + r() * 0.07;
    const lx = tx + (top ? (i - 3.5) * 0.4 : (i - 1) * 0.4) * fx, ly = 0.14 + rr + (top ? 0.36 : 0);
    log(k, lx, ly, 0.92 + (r() - 0.5) * 0.15, 1.85 + r() * 0.25, rr, Math.PI / 2, 8, 1, ns(KIT.log)); // handled daily: no snow lies
  }
  // A sawhorse with a log across, part sawn.
  const sx = -fx * 0.15, sz = 0.85;
  for (const s of [-0.45, 0.45]) {
    k.beam(KIT.timberLight, [sx + s - 0.25, 0, sz - 0.18], [sx + s + 0.12, 0.85, sz], 0.07);
    k.beam(KIT.timberLight, [sx + s + 0.25, 0, sz - 0.18], [sx + s - 0.12, 0.85, sz], 0.07);
    k.beam(KIT.timberLight, [sx + s - 0.25, 0, sz + 0.18], [sx + s + 0.12, 0.85, sz], 0.07);
    k.beam(KIT.timberLight, [sx + s + 0.25, 0, sz + 0.18], [sx + s - 0.12, 0.85, sz], 0.07);
  }
  log(k, sx, 0.98, sz, 1.6, 0.15, 0.08, 7, 1, ns(KIT.log));
  // A bow saw hung on the front post.
  k.box(KIT.timberLight, 0.06, 0.06, 0.7, fx * x1 + fx * 0.11, 1.55, zF + 0.05);
  k.box(IND.iron, 0.02, 0.05, 0.62, fx * x1 + fx * 0.11, 1.33, zF + 0.05);
  for (const s of [-0.33, 0.33]) k.box(KIT.timberLight, 0.05, 0.3, 0.05, fx * x1 + fx * 0.11, 1.43, zF + 0.05 + s);
  // The chopping block with an axe in it, split billets and chips about.
  const cx = -fx * 1.25, cz = 1.35;
  k.cyl(KIT.log, 0.32, 0.36, 0.5, cx, 0.25, cz, 9);
  k.cyl(KIT.logEnd, 0.29, 0.29, 0.02, cx, 0.505, cz, 9);
  k.beam(KIT.timberLight, [cx + 0.05 * fx, 0.5, cz], [cx + 0.5 * fx, 1.02, cz + 0.25], 0.055);
  k.add(IND.iron, new THREE.BoxGeometry(0.06, 0.16, 0.24).rotateY(Math.atan2(0.25, 0.5)).translate(cx + 0.04, 0.52, cz));
  for (let i = 0; i < 7; i++) {
    const a = r() * Math.PI * 2, d = 0.45 + r() * 0.3;
    k.box(KIT.logEnd, 0.13, 0.12, 0.42, cx + Math.cos(a) * d * 0.8, 0.06, Math.min(1.8, cz + Math.sin(a) * d * 0.7), r() * 3);
  }
  for (let i = 0; i < 14; i++) { const a = r() * Math.PI * 2, d = 0.3 + r() * 0.6; k.box(IND.chips, 0.12, 0.025, 0.07, cx + Math.cos(a) * d, 0.015, Math.min(1.9, cz + Math.sin(a) * d * 0.8), r() * 3); }
  k.woodpile(-fx * 1.55, 0.25, 0.9, 2, true);
  for (const [x, z] of [[fx * 1.75, -0.05], [-fx * 0.55, 1.85]]) { k.cyl(KIT.log, 0.2, 0.25, 0.3, x, 0.15, z, 7); k.cyl(KIT.logEnd, 0.18, 0.18, 0.02, x, 0.3, z, 7); }
  k.build(ctx.body);
}

// ------------------------------------------------------------------ diggings (5 × 5)
/** A muddy pit with standing water inside banks of spoil; rusty ore heaped by the way out, a barrow and baskets. */
function diggings(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 13 + 7), k = new Kit();
  const fx = r() < 0.5 ? 1 : -1;
  // The pit floor: dark wet mud, a ragged oval.
  const floor = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
  floor.scale(1.95, 1, 1.75);
  roughen(floor, 0.12, b.id, 0);
  k.add(IND.mud, floor.translate(0, 0.04, -0.25));
  k.box(IND.mud, 1.0, 0.04, 1.3, 0, 0.03, 1.45); // the trodden way out
  // Spoil banks round the back and sides, dug earth with rusty streaks; open at the front.
  for (let i = 0; i < 8; i++) {
    const a = Math.PI * (-0.2 + i * 0.2) + (r() - 0.5) * 0.08; // from front-right round the back to front-left
    const bx = Math.cos(a) * 2.02, bz = -0.2 - Math.sin(a) * 1.82;
    mound(k, i % 3 === 1 ? IND.ore[2] : IND.spoil, 0.8 + r() * 0.2, 0.42 + r() * 0.25, 0.42, bx, bz, b.id + i, 0.14, 9, 3, 0, a + Math.PI / 2);
  }
  // Boards shoring the back bank.
  for (const x of [-1.2, 0, 1.2]) post(k, x, -1.75, 0.75, 0.12);
  for (const y of [0.2, 0.45]) k.box(KIT.timberLight, 2.7, 0.18, 0.06, 0, y, -1.7);
  // Standing water, rust-brown.
  const pools: [number, number, number, number][] = [[fx * 0.75, -0.75, 0.75, 0.5], [-fx * 0.85, 0.1, 0.45, 0.35]];
  for (const [px, pz, rx, rz] of pools) {
    const g = new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2); g.scale(rx, 1, rz);
    roughen(g, 0.06, px * 10, 0);
    k.add(bogWater, g.translate(px, 0.075, pz));
  }
  // Planks across the mud.
  k.box(KIT.timberLight, 0.36, 0.06, 2.5, -fx * 0.05, 0.09, 0.05, 0.35 * fx);
  k.box(KIT.timberLight, 0.34, 0.06, 1.3, fx * 0.45, 0.1, -0.35, -0.9 * fx);
  // Reeds at the water and the banks.
  reeds(k, fx * 1.35, -1.0, 1); reeds(k, fx * 0.2, -1.05, 2, 4); reeds(k, -fx * 1.25, 0.3, 3, 4); reeds(k, fx * 2.15, 1.6, 4, 6); reeds(k, -fx * 2.2, -1.9, 5, 6);
  // The ore heap by the way out, rusty lumps; baskets of ore beside it.
  heap(k, [IND.ore[0], IND.ore[1], IND.ore[2]], -fx * 1.5, 1.45, 0.78, 0.7, b.id, 12);
  basket(k, -fx * 0.6, 1.95, IND.ore[1]);
  basket(k, -fx * 0.85, 1.35, IND.ore[0], 0.25, 0.36);
  barrow(k, fx * 0.7, 1.45, fx * 0.9 + Math.PI, IND.ore);
  // A pick dropped in the mud, a spade stuck in by the pool.
  tool(k, [fx * 0.1, 0.12, -0.9], [fx * 0.9, 0.12, -1.25], 'pick');
  // A washing trough on trestles along one side.
  const wx = fx * 1.85, wz = 1.45;
  k.box(KIT.timberLight, 0.36, 0.22, 1.1, wx, 0.62, wz);
  k.box(IND.ore[2], 0.26, 0.05, 1.0, wx, 0.72, wz);
  for (const z of [wz - 0.4, wz + 0.4]) for (const s of [-1, 1]) k.beam(KIT.timber, [wx + s * 0.22, 0, z], [wx + s * 0.06, 0.52, z], 0.07);

  // The spade, rocking in the mud while someone digs (update).
  const sp = new Kit();
  tool(sp, [0, 0.0, 0], [0.05, 1.1, -0.15], 'spade');
  const spade = moving(ctx, sp, fx * 0.45, 0.05, -0.15);
  spade.rotation.y = fx * 0.4;
  k.build(ctx.body);
  ctx.view.extra = { ind: { smoke: [], swing: { o: spade, amp: 0.35, speed: 2.2 } } satisfies Ind };
}

// ------------------------------------------------------------------ charcoal (4 × 4)
/** An earth-covered clamp of stacked wood, smoking from its top and vents; the collier's turf hut, cordwood, sacks. */
function charcoal(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 17 + 3), k = new Kit();
  const fx = r() < 0.5 ? 1 : -1;
  const cx = -fx * 0.45, cz = 0.05, R = 1.32, H = 1.3;
  // The clamp: a dome of earth and turf, sooty at the top, banked at its foot.
  mound(k, ns(IND.clampEarth), R, H, R * 0.96, cx, cz, b.id, 0.06, 14, 6);
  mound(k, ns(IND.charred), R * 0.42, 0.3, R * 0.4, cx, cz, b.id + 1, 0.1, 10, 2, H - 0.22);
  for (let i = 0; i < 16; i++) { // sods of turf laid over it, flat to its surface
    const a = i * 2.4 + r() * 0.5, e = 0.12 + ((i * 0.37) % 1) * 0.95; // round and up the dome
    const n = new THREE.Vector3(Math.cos(e) * Math.cos(a) / R, Math.sin(e) / H, Math.cos(e) * Math.sin(a) / R).normalize();
    const g = roughen(new THREE.IcosahedronGeometry(0.42, 0), 0.06, i + b.id); g.scale(1, 0.2, 0.8);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n));
    k.add(ns(i % 3 ? IND.turf : IND.charred), g.translate(cx + Math.cos(e) * Math.cos(a) * R * 1.01, H * Math.sin(e) * 1.01, cz + Math.cos(e) * Math.sin(a) * R * 0.97), 0.85 + r() * 0.25);
  }
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + r() * 0.2; lump(k, ns(i % 2 ? IND.spoil : IND.turf), 0.2, cx + Math.cos(a) * (R + 0.05), 0.08, cz + Math.sin(a) * (R + 0.05), i, 0.6); }
  // Vents round its shoulder (dark holes; their coals glow) and the smoke hole at the top.
  const glow = glowMat(0xff5a14), vents: [number, number, number][] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3, e = 0.38, rr = R * Math.cos(e), y = H * Math.sin(e);
    const vx = cx + Math.cos(a) * rr, vz = cz + Math.sin(a) * rr;
    k.add(IND.hole, new THREE.BoxGeometry(0.16, 0.12, 0.08).rotateY(-a + Math.PI / 2).translate(vx, y, vz));
    k.add(glow, new THREE.BoxGeometry(0.1, 0.07, 0.04).rotateY(-a + Math.PI / 2).translate(cx + Math.cos(a) * (rr + 0.045), y, cz + Math.sin(a) * (rr + 0.045)));
    vents.push([vx, y, vz]);
  }
  k.cyl(IND.hole, 0.16, 0.12, 0.12, cx, H + 0.01, cz, 7);
  k.cyl(glow, 0.1, 0.1, 0.04, cx, H + 0.07, cz, 7);
  // A ladder up the side for tending it, a rake against it.
  const la = Math.PI / 2 - fx * 0.55;
  ladder(k, [cx + Math.cos(la) * (R + 0.45), 0, cz + Math.sin(la) * (R + 0.45)], [cx + Math.cos(la) * 0.4, H + 0.12, cz + Math.sin(la) * 0.4]);
  tool(k, [cx - fx * (R + 0.15), 0.05, cz - 0.5], [cx - fx * (R - 0.35), 1.2, cz - 0.3], 'rake');
  // The collier's hut: poles leaned into a cone and covered with turf, a dark doorway, pole ends crossing at the top.
  const hx = fx * 1.35, hz = -1.05, hr = 0.64, hh = 1.8;
  const cone = roughen(new THREE.ConeGeometry(hr, hh, 8, 2, true), 0.05, b.id + 9, 0.04);
  k.add(IND.turf, cone.translate(hx, hh / 2, hz));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; k.beam(KIT.timber, [hx + Math.cos(a) * hr * 1.02, 0, hz + Math.sin(a) * hr * 1.02], [hx - Math.cos(a) * 0.12, hh + 0.35, hz - Math.sin(a) * 0.12], 0.06); }
  const da = Math.atan2(1 - hz, -hx); // the doorway faces the front of the plot
  k.add(IND.hole, new THREE.BoxGeometry(0.4, 0.85, 0.12).translate(0, 0.42, 0).rotateY(Math.PI / 2 - da).translate(hx + Math.cos(da) * hr * 0.8, 0, hz + Math.sin(da) * hr * 0.8));
  // A wattle hurdle behind the clamp against the wind.
  k.fence([-fx * 1.9, -1.45], [-fx * 0.15, -1.9], 1.05);
  // Cordwood waiting for the next burn, and charcoal sacked and heaped.
  cordwood(k, fx * 1.3, 0.75, 1.1, 0.75, 0.55, 1);
  heap(k, [IND.coal], -fx * 1.45, 1.55, 0.5, 0.35, b.id + 4, 7);
  sack(k, fx * 0.4, 1.7, 0.3, IND.coal); sack(k, fx * 0.95, 1.65, -0.4, IND.sack); sack(k, fx * 0.65, 1.25, 1.1, IND.coal, 0.9);
  k.build(ctx.body);
  const smoke = [makeSmoke(ctx.body, ctx.mats.smoke, cx, H + 0.2, cz, { rise: 4.2, size: 1.15, rate: 0.16, alpha: 0.42 }, 5)];
  for (const i of [0, 3]) { const [vx, vy, vz] = vents[i]; smoke.push(makeSmoke(ctx.body, ctx.mats.smoke, vx, vy, vz, { rise: 1.6, size: 0.45, rate: 0.25, alpha: 0.35, drift: 0.3 }, 2)); }
  ctx.view.extra = { ind: { smoke, glow, glowIdle: 0.35, smokeIdle: 40 } satisfies Ind };
}

// ------------------------------------------------------------------ bloomery (4 × 4)
/** A clay shaft furnace on a stone base, its tapping arch and top aglow; twin bellows; ore and charcoal under a lean-to. */
function bloomery(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 19 + 1), k = new Kit();
  const fx0 = -0.25, fz = 0.1, H = 2.35, R0 = 0.88, R1 = 0.5;
  // The stone base and the clay shaft, banded where it was built up and patched.
  const base = roughen(new THREE.CylinderGeometry(1.02, 1.08, 0.38, 10), 0.04, b.id);
  k.add(KIT.stone, base.translate(fx0, 0.19, fz));
  const shaft = roughen(new THREE.CylinderGeometry(R1, R0, H, 10, 3), 0.035, b.id + 1, 0.02);
  k.add(ns(IND.clay), shaft.translate(fx0, 0.38 + H / 2, fz));
  for (const f of [0.35, 0.7]) { const rr = R0 + (R1 - R0) * f + 0.03; k.cyl(ns(IND.clayDark), rr, rr + 0.02, 0.1, fx0, 0.38 + H * f, fz, 10); }
  const topY = 0.38 + H;
  k.cyl(ns(IND.clayDark), R1 + 0.06, R1 + 0.04, 0.16, fx0, topY, fz, 10); // the lip (too hot for snow)
  const glow = glowMat();
  k.cyl(IND.hole, R1 - 0.04, R1 - 0.04, 0.02, fx0, topY + 0.07, fz, 9);
  k.cyl(glow, R1 - 0.15, R1 - 0.15, 0.03, fx0, topY + 0.085, fz, 9);
  // The tapping arch at the front, slag run out below it.
  const az = fz + R0 - 0.02;
  k.box(IND.hole, 0.46, 0.4, 0.3, fx0, 0.58, az - 0.1);
  k.add(IND.hole, new THREE.CylinderGeometry(0.23, 0.23, 0.3, 8, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(fx0, 0.78, az - 0.1));
  k.box(glow, 0.34, 0.32, 0.04, fx0, 0.55, az + 0.04);
  k.add(IND.clayDark, new THREE.TorusGeometry(0.28, 0.08, 4, 8, Math.PI).translate(fx0, 0.78, az + 0.02));
  for (const s of [-1, 1]) k.box(IND.clayDark, 0.15, 0.44, 0.16, fx0 + s * 0.28, 0.58, az + 0.02);
  for (let i = 0; i < 5; i++) lump(k, IND.slag, 0.14 + r() * 0.08, fx0 + (r() - 0.5) * 0.6, 0.06, az + 0.35 + r() * 0.35, i + b.id, 0.45);
  // The tuyere: a clay pipe from the bellows into the side of the shaft.
  k.cyl(IND.clayDark, 0.09, 0.11, 0.7, fx0 - R0 - 0.1, 0.7, fz, 7, 0, Math.PI / 2);
  // Twin bellows on a low bench to the left, worked in turn (update pumps their upper boards).
  const bx = -1.5, bellows: Ind['bellows'] = [];
  k.box(KIT.timber, 0.95, 0.35, 1.1, bx, 0.175, fz);
  for (const [i, z] of [[0, fz - 0.27], [1, fz + 0.27]] as const) {
    k.box(KIT.timberLight, 0.9, 0.05, 0.42, bx, 0.38, z); // bottom board
    k.cyl(KIT.timber, 0.05, 0.07, 0.3, bx + 0.55, 0.45, z * 0.6 + fz * 0.4, 6, 0, Math.PI / 2);
    const skinK = new Kit(); // the leather, a wedge that opens and closes
    const sh = new THREE.Shape(); sh.moveTo(0.45, 0); sh.lineTo(-0.45, 0); sh.lineTo(-0.45, 1); sh.closePath();
    skinK.add(IND.leather, new THREE.ExtrudeGeometry(sh, { depth: 0.38, bevelEnabled: false }).translate(0, 0, -0.19));
    const skin = moving(ctx, skinK, bx, 0.4, z);
    const topK = new Kit();
    topK.box(KIT.timberLight, 0.95, 0.05, 0.44, -0.47, 0, 0);
    topK.box(KIT.timber, 0.08, 0.08, 0.3, -0.85, 0.06, 0); // where the cord ties on
    const top = moving(ctx, topK, bx + 0.45, 0.42, z);
    bellows.push({ top, skin, phase: i * Math.PI });
  }
  // The frame and rocking lever that work them, a cord from each end of the lever to a bellows.
  const lx = bx - 0.4;
  for (const s of [-1, 1]) post(k, lx, fz + s * 0.62, 1.6, 0.12);
  k.beam(KIT.timber, [lx, 1.6, fz - 0.7], [lx, 1.6, fz + 0.7], 0.12);
  const lk = new Kit();
  lk.beam(KIT.timberLight, [0, 0, -0.62], [0, 0, 0.62], 0.09);
  for (const s of [-1, 1]) lk.beam(KIT.thatchDark, [0, 0, s * 0.27], [0, -1.0, s * 0.27], 0.025);
  lk.beam(KIT.timberLight, [0, 0, 0.5], [0.25, -0.1, 0.95], 0.06); // the handle
  const lever = moving(ctx, lk, lx, 1.72, fz);
  // A lean-to at the back over the ore and charcoal, wattle between them.
  const zF = -1.05, zB = -1.9, x0 = 0.35, x1 = 1.9;
  for (const x of [x0, x1]) { post(k, x, zF, 1.45, 0.15); post(k, x, zB, 2.0, 0.15); }
  k.beam(KIT.timber, [x0 - 0.1, 1.4, zF], [x1 + 0.1, 1.4, zF], 0.14);
  planks(k, x0, x1, zB - 0.05, 1.95);
  leanTo(k, KIT.thatches[1], x0 - 0.2, x1 + 0.08, zB + 0.12, 2.12, zF + 0.1, 1.52, 0.25, 3);
  heap(k, IND.ore, 0.75, -1.45, 0.45, 0.55, b.id + 3, 7);
  heap(k, [IND.coal], 1.55, -1.45, 0.45, 0.55, b.id + 5, 7);
  k.box(KIT.timberLight, 0.06, 0.55, 0.8, 1.15, 0.28, -1.45);
  // The slag heap: dark glassy lumps, growing at the front.
  heap(k, [IND.slag, KIT.stoneDark], 1.35, 0.85, 0.58, 0.45, b.id + 7, 10);
  // A stone block for hammering the bloom, the bloom on it (glowing while worked), tongs and a water trough.
  k.box(KIT.stone, 0.6, 0.45, 0.5, 0.35, 0.225, 1.55);
  const bloom = roughen(new THREE.IcosahedronGeometry(0.17, 0), 0.04, b.id); bloom.scale(1, 0.7, 1);
  k.add(glow, bloom.translate(0.3, 0.55, 1.55));
  k.beam(IND.iron, [0.3, 0.5, 1.55], [-0.35, 0.47, 1.85], 0.04);
  k.box(KIT.timberLight, 1.1, 0.35, 0.4, -1.45, 0.25, 1.55);
  k.add(tubWater, new THREE.BoxGeometry(1.0, 0.02, 0.3).translate(-1.45, 0.41, 1.55));
  basket(k, -1.55, 0.95, IND.coal, 0.24, 0.35);
  k.build(ctx.body);
  const smoke = [makeSmoke(ctx.body, ctx.mats.smoke, fx0, topY + 0.3, fz, { rise: 3.6, size: 0.9, rate: 0.3, alpha: 0.5 }, 4)];
  ctx.view.extra = { ind: { smoke, glow, bellows, lever, sparks: makeSparks(ctx, fx0, topY + 0.2, fz) } satisfies Ind };
}

function makeSparks(ctx: MeshCtx, x: number, y: number, z: number, n = 7) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const p = new THREE.Points(g, sparkMat);
  p.frustumCulled = false; p.visible = false;
  ctx.body.add(p);
  return { p, n, x, y, z };
}

// ------------------------------------------------------------------ smithy (5 × 4)
/**
 * An open-fronted forge in the family's colours: timber-framed walls on three sides under thatch, the stone hearth
 * and its chimney inside at the back, the anvil on its stump, a quench tub and a grindstone in the yard, and a sign.
 */
function smithy(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 23 + 9), k = new Kit();
  const infill = wash(ctx.famColor), pnt = paint(ctx.famColor);
  // The shed: gable end to the road and open, so the hearth shows inside; framed, lime-washed walls on three sides.
  const W = 3.7, L = 2.85, zc = -0.5, base = 0.15, wallH = 2.05 + r() * 0.15, rise = 2.05;
  const z0 = zc - L / 2, z1 = zc + L / 2, top = base + wallH, x0 = -W / 2, x1 = W / 2;
  const t = 0.15, o = 0.05;
  k.box(ns(KIT.stoneDark), W + 0.1, base, L + 0.1, 0, base / 2, zc); // flagged floor
  k.box(KIT.stone, W + 0.24, 0.3, 0.24, 0, 0.15, z0);
  for (const sx of [-1, 1]) k.box(KIT.stone, 0.24, 0.3, L + 0.24, sx * W / 2, 0.15, zc);
  k.box(infill, W, wallH, 0.14, 0, base + wallH / 2, z0);
  for (const sx of [-1, 1]) k.box(infill, 0.14, wallH, L, sx * W / 2, base + wallH / 2, zc);
  for (const x of [x0 - o, x1 + o]) for (const z of [z0 - o, z1 + o]) k.beam(KIT.timber, [x, z === z1 + o ? 0 : base, z], [x, top, z], t + 0.05);
  for (const x of [x0 - o, x1 + o]) for (const y of [base + 0.06, base + wallH * 0.5, top - 0.06]) k.beam(KIT.timber, [x, y, z0 - o], [x, y, z1 + o], t);
  for (const y of [base + 0.06, base + wallH * 0.5]) k.beam(KIT.timber, [x0 - o, y, z0 - o], [x1 + o, y, z0 - o], t);
  for (const x of [-1.0, 1.0]) k.beam(KIT.timber, [x, base, z0 - o], [x, top, z0 - o], t - 0.02);
  for (const sx of [-1, 1]) {
    k.beam(KIT.timber, [sx * (W / 2 + o), base, zc], [sx * (W / 2 + o), top, zc], t - 0.02);
    k.beam(KIT.timber, [sx * (W / 2 + o), base + wallH * 0.5, z0 + 0.1], [sx * (W / 2 + o), base + 0.06, z0 + 0.85], t - 0.03);
  }
  // The gables: the back one filled in; the front an open truss (tie beam, rafters, king post) with knee braces.
  k.gable(infill, W, rise, 0.12, 0, top, z0);
  for (const z of [z0 - o - 0.02, z1 + o]) {
    k.beam(KIT.timber, [x0 - o - 0.1, top, z], [x1 + o + 0.1, top, z], t + 0.03);
    for (const sx of [-1, 1]) k.beam(KIT.timber, [sx * (W / 2 + o), top, z], [0, top + rise, z], 0.13);
    k.beam(KIT.timber, [0, top, z], [0, top + rise, z], 0.13);
  }
  for (const sx of [-1, 1]) k.beam(KIT.timber, [sx * (W / 2 + o), top - 0.6, z1 + o], [sx * (W / 2 - 0.6), top, z1 + o], 0.11);
  k.beam(KIT.timber, [-W * 0.27, top + rise * 0.45, z1 + o], [W * 0.27, top + rise * 0.45, z1 + o], 0.11); // collar
  // The roof: the kit's thatch slopes, the ridge bound in the family's colour (as their house is).
  const roof = new Kit();
  const ridge = thatchSlopes(roof, KIT.thatches[Math.floor(r() * 3)], L, W, top, rise, 0.1, 0.12);
  roof.box(ridgeMat(ctx.famColor), L + 0.46, 0.36, 0.52, 0, ridge + 0.32 * 0.55 + 0.01, 0, 0, Math.PI / 4);
  transplant(roof, k, Math.PI / 2, 0, 0, zc);
  // The forge chimney up the back wall and out above the ridge.
  const hx = -0.45, hz = z0 + 0.62, cz = z0 + 0.3, chH = ridge + 0.85;
  k.box(KIT.stone, 0.85, chH - 1.85, 0.6, hx, 1.85 + (chH - 1.85) / 2, cz);
  k.box(KIT.stoneDark, 0.98, 0.16, 0.74, hx, chH + 0.08, cz);
  // The hearth: a waist-high stone bed of coals under a hood; the bellows beside it on the left.
  k.box(ns(KIT.stone), 1.4, 0.8, 0.95, hx, base + 0.4, hz);
  k.box(ns(KIT.stoneDark), 1.5, 0.1, 1.05, hx, base + 0.82, hz);
  const glow = glowMat(0xff6418);
  k.box(IND.coal, 0.9, 0.06, 0.6, hx, base + 0.88, hz + 0.05);
  k.add(glow, roughen(new THREE.BoxGeometry(0.66, 0.09, 0.44, 2, 1, 2), 0.035, b.id).translate(hx, base + 0.93, hz + 0.05));
  const hood = new THREE.CylinderGeometry(0.42, 0.88, 0.75, 4, 1); hood.rotateY(Math.PI / 4); hood.scale(1, 1, 0.7);
  k.add(ns(KIT.stoneDark), hood.translate(hx, 1.85, hz - 0.12));
  const bwx = hx - 1.0;
  k.add(IND.leather, new THREE.BoxGeometry(0.44, 0.3, 0.85).translate(bwx, base + 0.73, hz));
  k.box(ns(KIT.timberLight), 0.48, 0.05, 0.9, bwx, base + 0.9, hz - 0.02, 0, 0.12);
  k.beam(ns(KIT.timber), [bwx, base + 0.95, hz + 0.35], [bwx + 0.05, base + 1.45, hz + 0.8], 0.05);
  k.box(ns(KIT.timber), 0.42, 0.58, 0.65, bwx, base + 0.29, hz);
  // Tongs and horseshoes hung on the right wall; a bench with iron bars against it.
  for (let i = 0; i < 4; i++) { const z = z0 + 0.5 + i * 0.22; k.beam(IND.iron, [x1 - 0.12, base + 1.65, z], [x1 - 0.12, base + 1.05, z + 0.06], 0.035); }
  for (let i = 0; i < 3; i++) k.add(IND.iron, new THREE.TorusGeometry(0.1, 0.025, 3, 8, Math.PI * 1.5).rotateZ(-Math.PI * 0.25).rotateY(Math.PI / 2).translate(x1 - 0.12, base + 1.55, z0 + 1.5 + i * 0.27));
  k.box(ns(KIT.timberLight), 0.6, 0.08, 1.3, x1 - 0.4, base + 0.82, z0 + 0.95);
  for (const z of [z0 + 0.4, z0 + 1.5]) k.box(ns(KIT.timber), 0.5, 0.8, 0.08, x1 - 0.4, base + 0.4, z);
  for (let i = 0; i < 4; i++) k.box(IND.iron, 0.06, 0.05, 0.95, x1 - 0.55 + i * 0.09, base + 0.89 + (i % 2) * 0.05, z0 + 0.95);
  // A shuttered window in the left wall, in the family's paint; a barrel of charcoal inside the front.
  k.sideWindow(x0, base + wallH * 0.62, zc + 0.35, pnt, r() < 0.7, -1);
  k.barrel(x0 + 0.45, z1 - 0.4, 0.75);
  k.cyl(IND.coal, 0.27, 0.27, 0.04, x0 + 0.45, 0.76, z1 - 0.4, 9);

  // The yard. The anvil on its stump, hot iron on it while worked, a hammer laid by.
  const ax = 0.1 + (r() - 0.5) * 0.3, az = 1.45;
  k.cyl(KIT.log, 0.27, 0.31, 0.5, ax, 0.25, az, 9);
  k.cyl(KIT.logEnd, 0.25, 0.25, 0.02, ax, 0.5, az, 9);
  k.box(IND.iron, 0.24, 0.12, 0.2, ax, 0.56, az);
  k.box(IND.iron, 0.14, 0.12, 0.12, ax, 0.66, az);
  k.box(IND.iron, 0.48, 0.13, 0.2, ax - 0.03, 0.78, az);
  k.add(IND.iron, new THREE.ConeGeometry(0.09, 0.32, 6).rotateZ(-Math.PI / 2).scale(1, 0.75, 1).translate(ax + 0.36, 0.8, az));
  k.add(glow, new THREE.BoxGeometry(0.32, 0.04, 0.05).translate(ax - 0.05, 0.865, az + 0.02));
  k.beam(IND.iron, [ax + 0.08, 0.87, az + 0.12], [ax + 0.28, 0.87, az + 0.28], 0.035);
  k.box(KIT.timber, 0.08, 0.1, 0.16, ax + 0.06, 0.88, az + 0.1);
  // The quench tub.
  tub(k, ax - 0.95, 1.6);
  // The grindstone in its frame over a trough (it turns while worked).
  const gx = 1.55, gz = 1.4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam(KIT.timberLight, [gx + sx * 0.24, 0, gz + sz * 0.3], [gx + sx * 0.24, 0.66, gz], 0.08);
  tub(k, gx, gz, 0.2, 0.3);
  const stone = new Kit();
  stone.cyl(KIT.stone, 0.4, 0.4, 0.13, 0, 0, 0, 14, 0, Math.PI / 2);
  stone.cyl(KIT.timber, 0.035, 0.035, 0.75, 0, 0, 0, 6, 0, Math.PI / 2);
  stone.beam(KIT.timber, [0.37, 0, 0], [0.37, -0.28, 0], 0.04); stone.beam(KIT.timber, [0.37, -0.28, 0], [0.55, -0.28, 0], 0.04);
  const grind = moving(ctx, stone, gx, 0.66, gz);
  // The sign by the road: a post and bracket, a board in the family's paint with an iron horseshoe on it.
  const sx = -2.2, sz = 1.8;
  post(k, sx, sz, 2.6, 0.14);
  k.beam(KIT.timber, [sx, 2.45, sz], [sx + 0.85, 2.45, sz], 0.08);
  k.beam(KIT.timber, [sx, 2.0, sz], [sx + 0.45, 2.45, sz], 0.06);
  k.box(pnt, 0.62, 0.48, 0.05, sx + 0.52, 2.08, sz);
  for (const y of [-1, 1]) k.box(KIT.timber, 0.66, 0.06, 0.07, sx + 0.52, 2.08 + y * 0.24, sz);
  for (const s2 of [-1, 1]) k.add(IND.iron, new THREE.TorusGeometry(0.14, 0.035, 3, 9, Math.PI * 1.45).rotateZ(Math.PI * 0.775).translate(sx + 0.52, 2.06, sz + s2 * 0.045));
  k.build(ctx.body);
  const smoke = [makeSmoke(ctx.body, ctx.mats.smoke, hx, chH + 0.3, cz, { rise: 3.4, size: 0.85, rate: 0.32, alpha: 0.5 }, 4)];
  ctx.view.extra = { ind: { smoke, glow, spin: { o: grind, axis: 'x', speed: 3.2 }, sparks: makeSparks(ctx, ax - 0.05, 0.9, az, 7) } satisfies Ind };
}

const ridgeCache = new Map<string, THREE.MeshStandardMaterial>();
/** The ridge binding in a family's colour (as on their house). */
function ridgeMat(color: string | null) {
  if (!color) return KIT.thatchDark;
  let m = ridgeCache.get(color);
  if (!m) { m = std(new THREE.Color(0x86683a).lerp(new THREE.Color(color), 0.55).getHex(), 1, true, 0.1); ridgeCache.set(color, m); }
  return m;
}

// ------------------------------------------------------------------ silver mine (5 × 5)
/** A rocky hill with a timbered adit and rails out to a spoil heap; a windlass over the shaft on top; a refining hearth. */
function silvermine(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 29 + 2), k = new Kit();
  const fx = r() < 0.5 ? 1 : -1;
  const hz = -0.85, RX = 2.25, RZ = 1.48, H = 2.05;
  // The hill: rough stone, grassed on top, boulders on its flanks.
  mound(k, IND.rock[0], RX, H, RZ, 0, hz, b.id, 0.16, 14, 6);
  const cap = new THREE.SphereGeometry(1, 12, 3, 0, Math.PI * 2, 0, 0.75); // turf over the top, rock showing through
  cap.scale(RX * 1.03, H * 1.03, RZ * 1.03);
  k.add(IND.turf, roughen(cap, 0.08, b.id + 1).translate(0, 0, hz));
  for (let i = 0; i < 11; i++) {
    const a = i * 0.57 + r() * 0.3 + Math.PI * 0.95, e = 0.15 + r() * 0.5;
    if (Math.sin(a) < -0.75) continue; // keep the adit clear
    const rr = Math.cos(e * 1.3) * 0.88, y = H * Math.sin(e * 1.3) * 0.95 + 0.1;
    lump(k, IND.rock[1 + (i % 2)], 0.22 + r() * 0.2, Math.cos(a) * RX * rr, y, hz - Math.sin(a) * RZ * rr, i + b.id, 0.7);
  }
  // The adit: a heavy timber portal into the hill's face, dry-stone cheeks either side.
  const pz = 0.62, pw = 0.62, ph = 1.6;
  k.box(IND.hole, pw * 2 - 0.1, ph - 0.05, 0.7, 0, ph / 2, pz - 0.45);
  k.box(KIT.timberLight, pw * 2 + 0.5, 0.1, 1.0, 0, ph + 0.28, pz - 0.45); // planked roof of the gallery mouth
  for (let i = 0; i < 4; i++) lump(k, IND.rock[i % 3], 0.3, (i - 1.5) * 0.45, ph + 0.42, pz - 0.6 - (i % 2) * 0.2, i + 40, 0.6);
  for (const s of [-1, 1]) { k.box(KIT.timber, 0.22, ph, 0.22, s * pw, ph / 2, pz); k.beam(KIT.timber, [s * (pw + 0.25), 0, pz + 0.35], [s * pw, ph * 0.7, pz], 0.12); }
  k.box(KIT.timber, pw * 2 + 0.6, 0.26, 0.28, 0, ph + 0.1, pz);
  k.box(KIT.timber, pw * 2 + 0.3, 0.16, 0.2, 0, ph + 0.33, pz - 0.1);
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) lump(k, IND.rock[i % 3], 0.24, s * (pw + 0.42 + (i % 2) * 0.22), 0.15 + Math.floor(i / 2) * 0.32, pz - 0.12 - (i % 2) * 0.12, i * 3 + s, 0.65);
  // Rails out of the adit to the spoil heap, a loaded cart on them.
  const rz0 = pz - 0.3, rz1 = 2.35;
  for (let z = rz0 + 0.15; z < rz1; z += 0.42) k.box(KIT.timber, 0.95, 0.07, 0.14, 0, 0.035, z);
  for (const s of [-1, 1]) k.box(IND.iron, 0.05, 0.06, rz1 - rz0, s * 0.3, 0.09, (rz0 + rz1) / 2);
  const cz = 1.55;
  k.box(KIT.timberLight, 0.72, 0.4, 0.85, 0, 0.47, cz);
  for (const y of [0.33, 0.6]) k.box(IND.iron, 0.75, 0.05, 0.88, 0, y, cz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(IND.iron, 0.13, 0.13, 0.06, sx * 0.36, 0.15, cz + sz * 0.27, 8, 0, Math.PI / 2);
  for (let i = 0; i < 5; i++) lump(k, i % 2 ? IND.silver : IND.rock[1], 0.15, (r() - 0.5) * 0.45, 0.68, cz + (r() - 0.5) * 0.55, i + b.id);
  // The spoil heap: grey rubble with bright glints of silver ore.
  heap(k, [ns(IND.rock[2]), ns(IND.rock[0]), IND.silver, ns(IND.rock[1])], fx * 1.6, 1.5, 0.72, 0.7, b.id + 4, 13);
  // The refining hearth: a clay hearth with its bellows, charcoal sacked beside, smoke from its little chimney.
  const ex = -fx * 1.7, ez = 1.55;
  k.cyl(ns(IND.clay), 0.42, 0.55, 0.75, ex, 0.375, ez, 9);
  k.cyl(IND.clayDark, 0.18, 0.24, 0.65, ex, 1.05, ez - 0.12, 7);
  const glow = glowMat(0xff7a2a);
  k.box(IND.hole, 0.36, 0.3, 0.2, ex, 0.35, ez + 0.45);
  k.box(glow, 0.26, 0.2, 0.05, ex, 0.33, ez + 0.54);
  k.add(IND.leather, new THREE.BoxGeometry(0.22, 0.2, 0.5).translate(ex + fx * 0.62, 0.3, ez - 0.1));
  k.box(KIT.timberLight, 0.26, 0.04, 0.55, ex + fx * 0.62, 0.42, ez - 0.1, 0, 0, fx * 0.15);
  sack(k, ex + fx * 0.6, ez + 0.7, 0.4, IND.coal, 0.75); sack(k, ex - fx * 0.05, ez - 0.8, 1.2, IND.coal, 0.8);
  // The shaft on the hilltop: a timber collar over a dark hole, a windlass on two uprights, a bucket on its rope.
  const wx = fx * 0.45, wz = hz - 0.15, wy = H * Math.sqrt(Math.max(0, 1 - (wx / RX) ** 2 - ((wz - hz) / RZ) ** 2)) - 0.08;
  k.box(IND.hole, 0.75, 0.2, 0.75, wx, wy + 0.05, wz);
  for (const s of [-1, 1]) { k.box(KIT.timber, 1.05, 0.16, 0.16, wx, wy + 0.12, wz + s * 0.45); k.box(KIT.timber, 0.16, 0.16, 1.05, wx + s * 0.45, wy + 0.13, wz); }
  for (const s of [-1, 1]) {
    k.beam(KIT.timber, [wx + s * 0.62, wy, wz - 0.3], [wx + s * 0.58, wy + 1.15, wz], 0.12);
    k.beam(KIT.timber, [wx + s * 0.62, wy, wz + 0.3], [wx + s * 0.58, wy + 1.15, wz], 0.12);
  }
  const drum = new Kit();
  drum.cyl(KIT.timberLight, 0.15, 0.15, 1.05, 0, 0, 0, 8, 0, Math.PI / 2);
  drum.cyl(KIT.thatchDark, 0.17, 0.17, 0.35, 0, 0, 0, 8, 0, Math.PI / 2); // the rope wound on
  for (const s of [-1, 1]) { drum.beam(KIT.timber, [s * 0.7, 0, 0], [s * 0.7, 0.32, 0], 0.05); drum.beam(KIT.timber, [s * 0.7, 0.32, 0], [s * 0.9, 0.32, 0], 0.05); }
  const spin = moving(ctx, drum, wx, wy + 1.15, wz);
  mound(k, IND.spoil, 0.75, 0.3, 0.75, wx, wz, b.id + 6, 0.1, 9, 2, wy - 0.2);
  const bk = new Kit();
  bk.beam(KIT.thatchDark, [0, 0, 0], [0, 0.72, 0], 0.025);
  bk.cyl(KIT.timberLight, 0.15, 0.12, 0.24, 0, -0.1, 0, 8);
  bk.cyl(IND.rock[1], 0.13, 0.13, 0.03, 0, 0.02, 0, 8);
  moving(ctx, bk, wx, wy + 0.3, wz + 0.15);
  k.build(ctx.body);
  const smoke = [makeSmoke(ctx.body, ctx.mats.smoke, ex, 1.5, ez - 0.12, { rise: 2.6, size: 0.6, rate: 0.35, alpha: 0.5 }, 3)];
  ctx.view.extra = { ind: { smoke, glow, spin: { o: spin, axis: 'x', speed: 1.6 } } satisfies Ind };
}

// ------------------------------------------------------------------ quarry (6 × 6)
/** A stepped pit cut into pale rock: ledges at the back, rubble, squared blocks stacked by the way out, sheerlegs with a
 *  hoist over the pit, and a mason's bench with a half-dressed block. */
const ROCK = [std(0xa9a294, 0.95, true, 0.14), std(0x9a9385, 0.95, true, 0.14), std(0xbab3a3, 0.95, true, 0.12)];
const DUST = std(0xc2baa8, 1);
function quarry(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 17 + 3), k = new Kit();
  // The floor of the pit: pale dust, and the trodden way out at the front.
  const floor = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2); floor.scale(2.5, 1, 2.2); roughen(floor, 0.08, b.id, 0);
  k.add(DUST, floor.translate(0, 0.03, -0.3));
  k.box(DUST, 1.4, 0.03, 1.6, 0, 0.02, 2.0);
  // The rock face: stepped ledges round the back and sides, each cut square, higher toward the back.
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (-0.15 + i * 0.1625), rr = 2.55 + r() * 0.2;
    const x = Math.cos(a) * rr, z = -0.3 - Math.sin(a) * rr * 0.9;
    const back = Math.sin(a), h = 0.5 + back * 1.0 + r() * 0.3;
    for (let step = 0; step < 2; step++) {
      const hh = h * (step ? 0.55 : 1), off = step ? 0.55 : 0;
      k.box(ROCK[(i + step) % 3], 1.25, hh, 0.9, x - Math.cos(a) * off, hh / 2, z + Math.sin(a) * off * 0.9, -a + Math.PI / 2 + (r() - 0.5) * 0.15);
    }
  }
  // Rubble about the floor.
  for (let i = 0; i < 9; i++) { const g = new THREE.DodecahedronGeometry(0.12 + r() * 0.12, 0); k.add(ROCK[i % 3], g.translate((r() - 0.5) * 3.2, 0.08, -0.6 + (r() - 0.5) * 2)); }
  // Squared blocks stacked by the way out, ready for the carters.
  const sx = 1.75, sz = 1.9;
  for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++) k.box(ROCK[(row + i) % 3], 0.55, 0.36, 0.42, sx - 0.3 + i * 0.6 + row * 0.3 - 0.3, 0.18 + row * 0.37, sz);
  k.box(ROCK[2], 0.55, 0.36, 0.42, sx - 0.4, 0.18, sz + 0.5);
  // Sheerlegs over the pit: two legs splayed and lashed, a rope and a hanging block.
  const hx = -0.6, hz = -0.6;
  k.beam(KIT.timberLight, [hx - 1.0, 0, hz - 0.4], [hx, 3.2, hz], 0.1);
  k.beam(KIT.timberLight, [hx + 1.0, 0, hz - 0.4], [hx, 3.2, hz], 0.1);
  k.beam(KIT.timberLight, [hx, 0, hz + 1.5], [hx, 3.2, hz], 0.09); // the back stay
  k.beam(KIT.timber, [hx, 3.1, hz], [hx, 1.2, hz], 0.025); // the rope
  k.box(ROCK[0], 0.5, 0.34, 0.4, hx, 1.0, hz);
  // A windlass at the foot of the stay.
  k.cyl(KIT.log, 0.11, 0.11, 0.9, hx, 0.55, hz + 1.3, 8, 0, Math.PI / 2);
  for (const s2 of [-0.5, 0.5]) k.beam(KIT.timber, [hx + s2, 0, hz + 1.3], [hx + s2, 0.65, hz + 1.3], 0.08);
  // The mason's bench: a half-dressed block, a mallet.
  const mx = -1.8, mz = 1.7;
  k.box(KIT.timberLight, 1.1, 0.08, 0.5, mx, 0.55, mz);
  for (const s2 of [-0.45, 0.45]) for (const t of [-0.18, 0.18]) k.beam(KIT.timber, [mx + s2, 0, mz + t], [mx + s2, 0.52, mz + t], 0.06);
  k.box(ROCK[2], 0.5, 0.32, 0.38, mx, 0.75, mz);
  tool(k, [mx + 0.35, 0.61, mz + 0.1], [mx + 0.62, 0.61, mz - 0.05], 'pick');
  barrow(k, 0.6, 1.6, Math.PI * 0.85, ROCK);
  k.build(ctx.body);
  ctx.view.extra = { ind: { smoke: [] } satisfies Ind };
}

export const build: KitBuilders = { woodcutter, diggings, charcoal, bloomery, smithy, silvermine, quarry };

// ------------------------------------------------------------------ per frame
/** Fires flare while worked and die down after; smoke, bellows, wheels and the spade move with the work. */
function animate(b: Building, view: BView, t: number) {
  const e = ind(view);
  if (!e) return;
  const built = b.built >= 1;
  const since = built ? t - b.lastWork : 1e9;
  const working = since < 1.5;
  const lit = working ? 1 : Math.max(0, 1 - (since - 1.5) / ((e.smokeIdle ?? 6) - 1.5));
  for (const s of e.smoke) drawSmoke(s, t, lit);
  if (e.glow) {
    const flick = 0.82 + 0.18 * Math.sin(t * 7.3) * Math.sin(t * 3.1 + 1);
    const target = working ? 1.6 * flick : since < (e.smokeIdle ?? 8) ? Math.max(e.glowIdle ?? 0.3, 0.3) * flick : 0;
    e.glow.emissiveIntensity += (target - e.glow.emissiveIntensity) * 0.08;
  }
  if (e.spin && working) e.spin.o.rotation[e.spin.axis] -= 0.016 * e.spin.speed * 4;
  if (e.bellows) for (const bl of e.bellows) {
    const p = working ? 0.5 + 0.5 * Math.sin(t * 3.2 + bl.phase) : 0.6;
    bl.top.rotation.z = -0.32 * p; // hinged at the nozzle end
    bl.skin.scale.y = 0.03 + Math.sin(0.32 * p) * 0.9;
  }
  if (e.lever) e.lever.rotation.x = working ? 0.2 * Math.sin(t * 3.2) : 0;
  if (e.swing) e.swing.o.rotation.x = working ? -Math.max(0, Math.sin(t * e.swing.speed)) * e.swing.amp : 0;
  if (e.sparks) {
    const sp = e.sparks, pos = sp.p.geometry.attributes.position as THREE.BufferAttribute;
    sp.p.visible = working;
    if (working) {
      for (let i = 0; i < sp.n; i++) { // sparks thrown up and out, falling back
        const ph = t * 1.3 + i / sp.n, p = ph % 1, a = i * 2.39 + Math.floor(ph) * 1.7;
        pos.setXYZ(i, sp.x + Math.cos(a) * p * 0.6, sp.y + (p < 0.7 ? p * 0.9 - p * p * 0.9 : -9), sp.z + Math.sin(a) * p * 0.6);
      }
      pos.needsUpdate = true;
    }
  }
}

export const update: KitUpdaters = { woodcutter: animate, diggings: animate, charcoal: animate, bloomery: animate, smithy: animate, silvermine: animate, quarry: animate };
