// Kit-built buildings: food (see kit/registry.ts). Each entry draws one kind into ctx.body, door to +z, within its
// DEFS footprint; the optional update runs every frame.
//
// - Mill (5 × 5): a tower mill. A tapering lime-washed tower on a stone base with a reefing stage, a thatched cap
//   with its tail pole down the back, and four lattice sails high on the front. The sails turn while the miller
//   works, their cloth spread; idle, the cloth is furled along the whips.
// - Bakehouse (6 × 5, a family business): a timber-framed bakehouse with a clay bread oven dome on its end, the
//   oven's mouth glowing while it bakes, a stone chimney, a shop window whose lower shutter lets down into a counter
//   of loaves, a hanging sign, firewood and flour. The baking family's colour is on the door, shutters, sign, wash
//   and ridge.
// - Storehouse (7 × 5): a long store, stone below and timber-framed above, with big double doors standing open, a
//   loft door under a hoist hood with a sack on the rope, and an open lean-to of barrels and crates.
// - Granary (5 × 5): a square boarded store raised on nine staddle stones under a pyramid of thatch, with detached
//   steps up to its door, vents, and sacks at the foot.
import * as THREE from 'three';
import type { Building } from '../../sim/types';
import type { BView, MeshCtx } from '../town';
import { KIT, paint, rng, std, wash } from '../kit';
import { DAY_SECS, WORK_END, WORK_START } from '../../sim/data';
import type { KitBuilders, KitUpdaters } from './registry';
import { FKit, FOOD, barrel, boardedBox, crate, gableThatch, hipThatch, ladder, sack, staddle } from './foodParts';

const ridgeCache = new Map<string, THREE.MeshStandardMaterial>();
/** A ridge bound in a family's colour (as on their house). */
function ridgeMat(color: string | null) {
  if (!color) return KIT.thatchDark;
  let m = ridgeCache.get(color);
  if (!m) { m = std(new THREE.Color(0x86683a).lerp(new THREE.Color(color), 0.55).getHex(), 1, true, 0.1); ridgeCache.set(color, m); }
  return m;
}
const signCache = new Map<string, THREE.MeshStandardMaterial>();
/** The painted sign board: the family's colour, brighter than door paint so it reads from the camera. */
function signMat(color: string | null) {
  const key = color ?? 'none';
  let m = signCache.get(key);
  if (!m) { m = std(color ? new THREE.Color(color).lerp(new THREE.Color(0x6a5038), 0.15).getHex() : 0x8a5a30, 0.8, false, 0.03); signCache.set(key, m); }
  return m;
}
const straw = (r: () => number) => KIT.thatches[Math.floor(r() * 3)];
const finish = (k: FKit, into: THREE.Object3D) => { k.build(into); return into; };

// ================================================================== mill
const SAIL_R = 4.0; // sail length from the hub
const MILL_WHITE = std(0xebe5d8, 0.9, true, 0.03), MILL_TAR = std(0x3b3532, 0.8, true, 0.05);
/** A tower mill: a tall tapering lime-washed tower on a stone base, a reefing stage round it, a thatched cap on top
 *  that turns to the wind (its tail pole runs down the back), and the sails high on the front. */
function mill(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 11 + 5);
  const k = new FKit();
  const H = 6.8, R0 = 1.95, R1 = 1.38; // tower height, radius at the foot and at the top
  const rad = (y: number) => R0 + (R1 - R0) * (y / H);
  const wall = r() < 0.55 ? MILL_WHITE : MILL_TAR; // lime-washed white, or tarred black (both common)
  // Footing, a stone base course, then the tower in two lifts with a string course between.
  k.cyl(KIT.stoneDark, R0 + 0.2, R0 + 0.28, 0.3, 0, 0.15, 0, 16);
  k.cyl(KIT.stone, rad(1.0), R0 + 0.05, 0.75, 0, 0.3 + 0.375, 0, 16);
  k.cyl(wall, R1, rad(1.05), H - 1.05, 0, 1.05 + (H - 1.05) / 2, 0, 16);
  for (const y of [1.05, 4.3]) k.cyl(KIT.stoneDark, rad(y) + 0.06, rad(y) + 0.06, 0.12, 0, y, 0, 16);
  k.cyl(KIT.timber, R1 + 0.12, R1 + 0.12, 0.22, 0, H + 0.05, 0, 16); // the curb the cap turns on
  // The door at the foot, in a stone surround, with a step; small windows climbing round the tower.
  k.at(0, 0, rad(0.9) - 0.02, 0, () => {
    k.box(KIT.stone, 1.2, 2.0, 0.16, 0, 1.0, 0);
    k.door(0, 0.06, 0.3, paint(null), 1.6, 0.85);
    k.box(KIT.stone, 1.2, 0.18, 0.6, 0, 0.09, 0.3);
  });
  const wins: [number, number][] = [[3.0, 0.9], [3.4, -1.7], [5.3, -0.5], [5.6, 2.3], [2.6, 2.9]];
  for (const [y, a] of wins) k.at(Math.sin(a) * (rad(y) - 0.02), y, Math.cos(a) * (rad(y) - 0.02), a, () => {
    k.box(KIT.stone, 0.6, 0.72, 0.1, 0, 0, 0);
    k.box(KIT.window, 0.38, 0.52, 0.12, 0, -0.02, 0.01);
  });
  // The reefing stage: a timber gallery on braces, low enough for the sails to sweep clear above it.
  const GY = 1.75, GR = 2.42;
  k.add(KIT.timberLight, new THREE.CylinderGeometry(GR, GR, 0.12, 16).translate(0, GY, 0), 0.95);
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + 0.13, c = Math.cos(a), s2 = Math.sin(a);
    if (i % 2 === 0) k.beam(KIT.timber, [s2 * rad(1.0), 1.0, c * rad(1.0)], [s2 * (GR - 0.2), GY - 0.05, c * (GR - 0.2)], 0.1);
    k.beam(KIT.timber, [s2 * (GR - 0.05), GY, c * (GR - 0.05)], [s2 * (GR - 0.05), GY + 0.85, c * (GR - 0.05)], 0.07);
    const a2 = ((i + 1) / N) * Math.PI * 2 + 0.13;
    k.beam(KIT.timber, [s2 * (GR - 0.05), GY + 0.85, c * (GR - 0.05)], [Math.sin(a2) * (GR - 0.05), GY + 0.85, Math.cos(a2) * (GR - 0.05)], 0.07);
  }
  // The cap: layered thatch in a tall cone with a knob, and a boarded breast at the front where the windshaft comes out.
  const cs = straw(r), cy = H + 0.15;
  const ring: [number, number, number, number][] = [[R1 + 0.42, 1.25, cy - 0.12, cy + 0.6], [1.32, 0.9, cy + 0.52, cy + 1.15], [0.96, 0.52, cy + 1.07, cy + 1.62], [0.58, 0.12, cy + 1.55, cy + 2.05]];
  ring.forEach(([rb, rt, y0, y1], i) => k.add(cs, new THREE.CylinderGeometry(rt, rb, y1 - y0, 20, 1, i > 0).translate(0, (y0 + y1) / 2, 0), i % 2 ? 0.9 : 1.03));
  k.add(KIT.thatchDark, new THREE.SphereGeometry(0.2, 8, 6).translate(0, cy + 2.08, 0));
  k.box(KIT.timber, 0.04, 0.6, 0.04, 0, cy + 2.4, 0);
  k.box(FOOD.board, 1.3, 1.0, 0.5, 0, cy + 0.32, R1 + 0.15); // the breast
  k.box(KIT.timber, 0.55, 0.5, 0.3, 0, cy + 0.42, R1 + 0.42); // the windshaft's bearing
  // The tail pole the miller winds the cap round by, down the back to a wheel on the ground.
  k.beam(KIT.timber, [0, cy + 0.15, -R1 + 0.1], [0, 0.55, -2.38], 0.16);
  k.beam(KIT.timber, [-0.5, cy - 0.1, -R1 + 0.2], [0, 2.6, -2.05], 0.08);
  k.beam(KIT.timber, [0.5, cy - 0.1, -R1 + 0.2], [0, 2.6, -2.05], 0.08);
  k.cyl(KIT.timber, 0.42, 0.42, 0.1, 0.12, 0.44, -2.38, 10, 0, Math.PI / 2);
  // Flour sacks by the door waiting for the cart, and a worn millstone leant against the tower.
  const sx = r() < 0.5 ? -1 : 1;
  sack(k, sx * 1.0, 0, 2.05, 0.3, FOOD.flour);
  sack(k, sx * 1.5, 0, 1.85, -0.5, FOOD.flour);
  sack(k, sx * 1.25, 0, 2.3, 1.2, FOOD.sack, true);
  const ma = -sx * 1.15;
  k.at(Math.sin(ma) * (R0 + 0.32), 0, Math.cos(ma) * (R0 + 0.32), ma, () => {
    k.cyl(KIT.stone, 0.62, 0.62, 0.22, 0, 0.6, 0, 14, Math.PI / 2 - 0.25);
  });
  finish(k, ctx.body);

  // The sails: four lattice frames on the windshaft, its axis tilted up a little at the front, as real mills are.
  const sails = new THREE.Group();
  sails.position.set(0, cy + 0.42, R1 + 0.78); // on the windshaft, in front of the cap's breast
  sails.rotation.x = -0.1;
  const frame = new FKit(), cloth = new FKit(), furled = new FKit();
  frame.cyl(KIT.timber, 0.24, 0.24, 0.55, 0, 0, -0.15, 9, Math.PI / 2);
  frame.cyl(FOOD.iron, 0.12, 0.12, 0.2, 0, 0, 0.18, 8, Math.PI / 2);
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Matrix4().makeRotationZ((i * Math.PI) / 2 + 0.4);
    frame.under(m, () => {
      frame.beam(FOOD.sailWood, [0, 0.2, 0.05], [0, SAIL_R, 0.05], 0.14); // the whip
      frame.beam(FOOD.sailWood, [0.88, 0.95, 0.05], [0.88, SAIL_R, 0.05], 0.06); // the outer rail
      frame.beam(FOOD.sailWood, [-0.22, 0.95, 0.05], [-0.22, SAIL_R, 0.05], 0.05); // the leading board
      for (let y = 0.95; y <= SAIL_R + 0.01; y += 0.56) frame.beam(FOOD.sailWood, [-0.24, y, 0.05], [0.9, y, 0.05], 0.045);
    });
    cloth.under(m, () => cloth.box(FOOD.canvas, 0.98, SAIL_R - 1.0, 0.03, 0.39, (SAIL_R + 0.95) / 2, -0.02));
    furled.under(m, () => {
      furled.cyl(FOOD.canvas, 0.08, 0.08, SAIL_R - 1.1, 0.12, (SAIL_R + 1.0) / 2, -0.02, 6);
      for (const y of [1.4, 2.4, 3.3]) furled.add(FOOD.rope, new THREE.CylinderGeometry(0.1, 0.1, 0.06, 5, 1, true).translate(0.12, y, -0.02));
    });
  }
  const gCloth = new THREE.Group(), gFurl = new THREE.Group();
  finish(frame, sails); finish(cloth, gCloth); finish(furled, gFurl);
  gFurl.visible = false;
  sails.add(gCloth, gFurl);
  ctx.body.add(sails);
  ctx.view.sails = sails;
  ctx.view.extra = { ...ctx.view.extra, cloth: gCloth, furled: gFurl };
}
function millUpdate(b: Building, v: BView, t: number) {
  const e = v.extra as { cloth?: THREE.Object3D; furled?: THREE.Object3D } | undefined;
  if (!e?.cloth || !e.furled) return;
  const working = t - b.lastWork < 1.5;
  e.cloth.visible = working; e.furled.visible = !working;
}

// ================================================================== bakehouse
function bakehouse(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 13 + 7);
  const k = new FKit();
  const fam = ctx.famColor, pnt = paint(fam), infill = wash(fam);
  const w = 3.3, d = 3.0, cx = -1.15, z0 = -0.1, wallH = 2.2;
  let chim: [number, number, number] = [0, 0, 0];
  k.at(cx, 0, z0, 0, () => {
    const base = k.footing(w, d);
    const top = k.framedWalls(w, d, base, wallH, infill);
    const ridge = gableThatch(k, w, d, top, 2.0, infill, straw(r), { ridge: ridgeMat(fam), strips: 3, over: 0.14, eave: 0.4 });
    // The chimney stack at the oven end, against the gable.
    const chx = w / 2 + 0.34, chz = -0.55, ch = ridge + 0.65;
    k.box(KIT.stone, 0.66, ch, 0.74, chx, ch / 2, chz);
    k.box(KIT.stoneDark, 0.78, 0.14, 0.86, chx, ch + 0.07, chz);
    k.box(KIT.stoneDark, 0.5, 0.2, 0.56, chx, ch + 0.2, chz);
    chim = [cx + chx, ch + 0.4, z0 + chz];
    // Front: the door, and the shop window: its upper shutter propped up as an awning, the lower let down as a
    // counter set with loaves.
    const doorX = -w / 2 + 0.85;
    k.door(doorX, d / 2, base, pnt);
    const wx = 0.55, wy = base + 1.25, ww = 1.35, wh = 0.75;
    k.box(KIT.window, ww, wh, 0.05, wx, wy, d / 2 + 0.05);
    k.box(KIT.timber, ww + 0.2, 0.1, 0.14, wx, wy + wh / 2 + 0.05, d / 2 + 0.08);
    k.box(pnt, ww + 0.1, 0.05, 0.5, wx, wy + wh / 2 + 0.2, d / 2 + 0.3, 0, -0.5); // awning shutter
    k.box(pnt, ww + 0.1, 0.06, 0.55, wx, wy - wh / 2 - 0.02, d / 2 + 0.3); // counter shutter
    for (const s of [-1, 1]) k.beam(KIT.timber, [wx + s * (ww / 2 - 0.05), wy - wh / 2 - 0.05, d / 2 + 0.52], [wx + s * (ww / 2 - 0.05), base, d / 2 + 0.08], 0.05);
    for (let i = 0; i < 5; i++) {
      const lx = wx - ww / 2 + 0.2 + i * 0.24;
      k.add(FOOD.loaf, new THREE.IcosahedronGeometry(0.11, 0).scale(1.3, 0.62, 1).translate(lx, wy - wh / 2 + 0.06, d / 2 + 0.25 + (i % 2) * 0.12));
    }
    k.window(0.6, base + wallH * 0.62, -d / 2, pnt, r() < 0.6, -1);
    k.sideWindow(-w / 2, base + wallH * 0.62, 0.1, pnt, true, -1);
    // The sign: an iron bracket out from the front corner, a painted board with a loaf on it.
    const sxp = -w / 2 - 0.05;
    k.beam(FOOD.iron, [sxp, base + 2.0, d / 2 + 0.05], [sxp, base + 2.0, d / 2 + 1.0], 0.05);
    k.beam(FOOD.iron, [sxp, base + 1.6, d / 2 + 0.05], [sxp, base + 2.0, d / 2 + 0.7], 0.04);
    k.box(signMat(fam), 0.06, 0.55, 0.62, sxp, base + 1.62, d / 2 + 0.82);
    k.add(FOOD.loaf, new THREE.IcosahedronGeometry(0.15, 0).scale(0.6, 0.65, 1.35).translate(sxp, base + 1.62, d / 2 + 0.82));
    // Firewood stacked along the back, and a water butt at the back corner.
    k.woodpile(0.2, -d / 2 - 0.36, 2.6, 3);
    k.barrel(-w / 2 + 0.2, -d / 2 - 0.5, 0.75);
  });
  // The bread oven: a clay dome on a stone plinth against the chimney end, its mouth to the front.
  const ox = cx + w / 2 + 1.22, oz = z0 + 0.1, oR = 1.13, py = 0.45;
  k.box(KIT.stone, 2.3, py, 2.4, ox - 0.05, py / 2, oz);
  k.box(KIT.stoneDark, 2.4, 0.1, 2.5, ox - 0.05, py + 0.03, oz);
  k.add(FOOD.clay, new THREE.SphereGeometry(oR, 11, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 1).translate(ox, py + 0.05, oz));
  k.add(FOOD.clayDark, new THREE.CylinderGeometry(oR + 0.04, oR + 0.06, 0.16, 11).translate(ox, py + 0.13, oz));
  k.add(FOOD.clayDark, new THREE.CylinderGeometry(0.12, 0.16, 0.3, 7).translate(ox - 0.15, py + oR * 0.85 + 0.05, oz - 0.2)); // a vent
  const mz = oz + oR * 0.93;
  k.box(KIT.stoneDark, 0.72, 0.62, 0.22, ox, py + 0.32, mz - 0.02); // the mouth's stone surround
  k.box(KIT.window, 0.46, 0.38, 0.06, ox, py + 0.28, mz + 0.08);
  k.box(KIT.stoneDark, 0.6, 0.1, 0.4, ox, py + 0.05, mz + 0.18); // the hearth stone
  // The peel leant against the plinth, and a stack of oven wood.
  k.beam(KIT.timberLight, [ox + 0.7, 0.05, oz + 1.15], [ox + 0.85, 1.75, oz + 0.75], 0.05);
  k.box(KIT.timberLight, 0.34, 0.02, 0.42, ox + 0.7, 0.2, oz + 1.13, 0, 1.33);
  k.woodpile(ox + 0.15, oz - 1.38, 1.3, 2);
  // Flour sacks by the door.
  const dx = cx - w / 2 + 0.85;
  sack(k, dx - 0.75, 0, z0 + d / 2 + 0.35, 0.4, FOOD.flour);
  if (r() < 0.6) sack(k, dx - 0.75, 0, z0 + d / 2 + 0.85, -0.3, FOOD.flour);
  finish(k, ctx.body);

  // The oven's glow: shown while it bakes (update).
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x401808, emissive: 0xff7a26, emissiveIntensity: 1.6 });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), glowMat);
  glow.position.set(ox, py + 0.27, mz + 0.115);
  ctx.body.add(glow);
  ctx.view.extra = { ...ctx.view.extra, glow, glowMat };
  // Smoke from the chimney (town.ts lifts and fades it).
  ctx.view.smoke = []; ctx.view.smokeY = chim[1];
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 5), ctx.mats.smoke.clone());
    s.position.set(chim[0], chim[1], chim[2]); ctx.body.add(s); ctx.view.smoke.push(s);
  }
}
function bakehouseUpdate(b: Building, v: BView, t: number) {
  const e = v.extra as { glow?: THREE.Mesh; glowMat?: THREE.MeshStandardMaterial } | undefined;
  if (!e?.glow || !e.glowMat) return;
  const lit = b.built >= 1 && t - b.lastWork < 6;
  e.glow.visible = lit;
  if (lit) e.glowMat.emissiveIntensity = 1.4 + 0.35 * Math.sin(t * 7.3 + b.id) * Math.sin(t * 3.1);
}

// ================================================================== storehouse
function storehouse(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 17 + 3);
  const k = new FKit();
  const w = 4.8, d = 3.0, cx = -0.8, z0 = -0.2;
  const stoneH = 1.85, upH = 1.45;
  let top = 0;
  k.at(cx, 0, z0, 0, () => {
    const base = k.footing(w, d, 0.25);
    // Ground storey of rubble stone with dressed quoins at the corners; a timber-framed loft above.
    k.box(KIT.stone, w, stoneH, d, 0, base + stoneH / 2, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 3; i++) {
      const y = base + 0.3 + i * 0.6, long = i % 2 === 0;
      k.box(KIT.stoneDark, long ? 0.55 : 0.32, 0.3, long ? 0.32 : 0.55, sx * (w / 2 - (long ? 0.24 : 0.13) + 0.03), y, sz * (d / 2 - (long ? 0.13 : 0.24) + 0.03));
    }
    k.box(KIT.timber, w + 0.2, 0.18, d + 0.2, 0, base + stoneH + 0.05, 0); // the beam the loft stands on
    top = k.framedWalls(w, d, base + stoneH + 0.12, upH, KIT.plaster);
    const hstraw = straw(r);
    gableThatch(k, w, d, top, 2.1, KIT.plaster, hstraw, { strips: 2.3, eave: 0.3, over: 0.22 });
    // The big double doors, standing open on the dark inside, sacks stacked within.
    const dw = 1.7, dh = 1.75;
    k.box(KIT.window, dw, dh, 0.06, 0, base + dh / 2, d / 2 + 0.01);
    for (const s of [-1, 1]) {
      k.beam(KIT.timber, [s * (dw / 2 + 0.08), base, d / 2 + 0.07], [s * (dw / 2 + 0.08), base + dh + 0.12, d / 2 + 0.07], 0.16);
      // Each leaf swung back almost flat against the wall.
      k.box(KIT.timberLight, 0.07, dh - 0.05, dw / 2, s * (dw / 2 + 0.3), base + dh / 2, d / 2 + 0.05 + dw / 4, s * 0.35);
      for (const yy of [0.35, dh - 0.35]) k.box(FOOD.iron, 0.09, 0.07, dw / 2 - 0.1, s * (dw / 2 + 0.3), base + yy, d / 2 + 0.05 + dw / 4, s * 0.35);
    }
    k.beam(KIT.timber, [-dw / 2 - 0.22, base + dh + 0.12, d / 2 + 0.08], [dw / 2 + 0.22, base + dh + 0.12, d / 2 + 0.08], 0.2);
    k.box(KIT.stoneDark, dw + 0.5, 0.12, 0.5, 0, 0.06, d / 2 + 0.3);
    sack(k, -0.45, base, d / 2 - 0.3, 0.3); sack(k, 0.35, base, d / 2 - 0.35, -0.6); sack(k, -0.05, base + 0.42, d / 2 - 0.4, 1.5, FOOD.sack, true);
    // The hoist hood: a little gabled bay jutting from the loft over the doors, its beam out over the yard with a
    // pulley and a sack hanging on the rope.
    const hw = 1.45, hy0 = base + stoneH + 0.12, hy1 = top + 0.75, hd = 0.6, hz = d / 2 + hd / 2 - 0.1;
    k.box(KIT.plaster, hw, hy1 - hy0, hd, 0, (hy0 + hy1) / 2, hz);
    for (const s of [-1, 1]) k.beam(KIT.timber, [s * (hw / 2 + 0.04), hy0, d / 2 + hd - 0.06], [s * (hw / 2 + 0.04), hy1, d / 2 + hd - 0.06], 0.13);
    k.beam(KIT.timber, [-hw / 2 - 0.04, hy1, d / 2 + hd - 0.06], [hw / 2 + 0.04, hy1, d / 2 + hd - 0.06], 0.13);
    k.box(KIT.window, 0.75, 1.05, 0.05, 0, hy0 + 0.6, d / 2 + hd - 0.08);
    k.box(KIT.timberLight, 0.38, 1.0, 0.05, 0.6, hy0 + 0.58, d / 2 + hd + 0.08, 0.9); // loft door, opened out
    k.gable(KIT.plaster, hw, 0.75, 0.06, 0, hy1, d / 2 + hd - 0.06);
    // Its little roof, ridge front to back, running back into the main thatch: two thick slopes and a bound ridge.
    {
      const rise = 0.75, ang = Math.atan2(rise, hw / 2), sl = (hw / 2 + 0.28) / Math.cos(ang), len = 2.1, zc = d / 2 + hd + 0.2 - len / 2;
      for (const s of [-1, 1]) {
        const g = new THREE.BoxGeometry(sl, 0.24, len, 3, 1, 1).rotateZ(-s * ang).translate(s * (sl / 2 - 0.06) * Math.cos(ang), hy1 + rise - (sl / 2 - 0.06) * Math.sin(ang) + 0.12, zc);
        k.add(hstraw, g, s > 0 ? 0.95 : 1.02);
      }
      k.box(KIT.thatchDark, 0.26, 0.26, len + 0.06, 0, hy1 + rise + 0.2, zc, 0, 0, Math.PI / 4);
    }
    const beamY = hy1 + 0.35;
    k.box(KIT.timber, 0.18, 0.18, 1.1, 0, beamY, d / 2 + hd);
    k.cyl(KIT.timberLight, 0.16, 0.16, 0.08, 0, beamY - 0.2, d / 2 + hd + 0.42, 9, 0, Math.PI / 2);
    k.beam(FOOD.rope, [0, beamY - 0.3, d / 2 + hd + 0.42], [0, 2.0, d / 2 + hd + 0.42], 0.03);
    sack(k, 0, 1.45, d / 2 + hd + 0.42, 0.7, FOOD.sack, false, 0.9);
  });
  // The lean-to: an open shed on posts against the end wall, its roof sloping away, full of barrels and crates.
  const lx0 = cx + w / 2, lx1 = 3.25, lz = d / 2 + 0.15;
  const ly0 = 2.75, ly1 = 1.95;
  for (const zz of [-lz, 0, lz]) k.beam(KIT.timber, [lx1 - 0.1, 0, z0 + zz], [lx1 - 0.1, ly1 + 0.05, z0 + zz], 0.15);
  k.beam(KIT.timber, [lx1 - 0.1, ly1, z0 - lz - 0.1], [lx1 - 0.1, ly1, z0 + lz + 0.1], 0.15);
  {
    const run = lx1 + 0.2 - lx0, ang = Math.atan2(ly0 - ly1, run), sl = Math.hypot(run, ly0 - ly1);
    const g = new THREE.BoxGeometry(sl, 0.24, 2 * lz + 0.5, 1, 1, 7).rotateZ(-ang).translate(lx0 + run / 2 - 0.05, (ly0 + ly1) / 2 + 0.15, z0);
    k.add(straw(r), g, 0.95);
  }
  const shed = (zz: number) => z0 + zz;
  barrel(k, 2.0, 0, shed(1.05), 0.85, 0.32); barrel(k, 2.65, 0, shed(0.6), 0.85, 0.32);
  barrel(k, 1.95, 0, shed(-0.1), 0.8, 0.3, true, Math.PI / 2 + 0.15);
  crate(k, 2.25, 0, shed(-1.1), 0.7, 0.1); crate(k, 2.85, 0, shed(-0.75), 0.6, -0.2); crate(k, 2.3, 0.7, shed(-1.05), 0.55, 0.3);
  if (r() < 0.5) barrel(k, 2.75, 0, shed(1.35), 0.8, 0.3);
  // The yard in front: a stack of sacks, crates and a barrel by the doors, as if a cart has just come in.
  const yz = z0 + d / 2 + 0.6;
  const side = r() < 0.5 ? -1 : 1;
  const yx = cx + side * 1.65;
  sack(k, yx - 0.3, 0, yz, 0.2); sack(k, yx + 0.25, 0, yz + 0.1, -0.4); sack(k, yx, 0, yz + 0.38, 1.4, FOOD.sack, true);
  sack(k, yx - 0.05, 0.42, yz + 0.05, 2.7, FOOD.sack, true);
  crate(k, cx - side * 1.65, 0, yz + 0.05, 0.62, 0.25);
  if (r() < 0.6) barrel(k, cx - side * 2.25, 0, yz - 0.15, 0.8, 0.3);
  finish(k, ctx.body);
}

// ================================================================== granary
function granary(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 19 + 11);
  const k = new FKit();
  const w = 3.2, d = 3.0, z0 = -0.1;
  k.at(0, 0, z0, 0, () => {
    // Nine staddle stones under a frame of sill beams, the floor on top.
    let h = 0;
    for (const sx of [-1.3, 0, 1.3]) for (const sz of [-1.2, 0, 1.2]) h = staddle(k, sx, sz, 0.7);
    for (const sz of [-1.2, 0, 1.2]) k.box(KIT.timber, w + 0.3, 0.2, 0.22, 0, h + 0.1, sz);
    k.box(KIT.timberLight, w + 0.2, 0.12, d + 0.2, 0, h + 0.26, 0);
    const y0 = h + 0.32, wh = 2.05, top = y0 + wh;
    boardedBox(k, FOOD.boardDark, w, d, y0, wh, 0.3);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam(KIT.timber, [sx * (w / 2 + 0.05), y0 - 0.1, sz * (d / 2 + 0.05)], [sx * (w / 2 + 0.05), top, sz * (d / 2 + 0.05)], 0.17);
    for (const sz of [-1, 1]) k.beam(KIT.timber, [-w / 2 - 0.08, top - 0.06, sz * (d / 2 + 0.08)], [w / 2 + 0.08, top - 0.06, sz * (d / 2 + 0.08)], 0.15);
    for (const sx of [-1, 1]) k.beam(KIT.timber, [sx * (w / 2 + 0.08), top - 0.06, -d / 2 - 0.08], [sx * (w / 2 + 0.08), top - 0.06, d / 2 + 0.08], 0.15);
    hipThatch(k, w, w, top, 2.1, straw(r), { eave: 0.48 });
    // The door, up off the ground, and the steps that stop short of it (so rats can't climb in).
    k.door(0, d / 2 + 0.05, y0, KIT.timberLight, 1.5, 0.8);
    for (let i = 0; i < 3; i++) k.box(KIT.stone, 0.95, 0.25 + i * 0.25, 0.3, 0, (0.25 + i * 0.25) / 2, d / 2 + 0.95 - i * 0.3);
    // Vents: small louvred openings high on the sides and back.
    for (const [ry, off] of [[Math.PI / 2, w / 2], [-Math.PI / 2, w / 2], [Math.PI, d / 2]] as const) k.at(0, 0, 0, ry, () => {
      k.box(KIT.window, 0.5, 0.3, 0.05, 0, top - 0.45, off + 0.04);
      for (let i = 0; i < 3; i++) k.box(KIT.timber, 0.56, 0.04, 0.06, 0, top - 0.55 + i * 0.1, off + 0.08, 0, -0.5);
    });
  });
  // Sacks at the foot of the steps, and a bushel measure; sometimes a barrow.
  const s = r() < 0.5 ? -1 : 1;
  sack(k, s * 1.0, 0, z0 + d / 2 + 0.55, 0.4); sack(k, s * 1.45, 0, z0 + d / 2 + 0.3, -0.3);
  if (r() < 0.7) sack(k, s * 1.5, 0, z0 + d / 2 + 0.75, 1.9, FOOD.sack, true);
  k.add(KIT.timberLight, new THREE.CylinderGeometry(0.24, 0.22, 0.3, 9).translate(-s * 1.0, 0.15, z0 + d / 2 + 0.6));
  k.add(KIT.thatch, new THREE.CylinderGeometry(0.2, 0.2, 0.04, 9).translate(-s * 1.0, 0.29, z0 + d / 2 + 0.6));
  finish(k, ctx.body);
}


// ================================================================== brewhouse (5 × 4)
// A low timber-framed brewhouse with a louvred vent on its ridge for the steam, a copper under a lean-to at the
// end, casks stacked by the door and sacks of grain.
const BREW_COPPER = std(0xb06a3a, 0.45, false, 0.05);
function brewhouse(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 23 + 5);
  const k = new FKit();
  const infill = wash(null), pnt = paint(null);
  const w = 3.2, d = 2.6, cx = -0.6, z0 = -0.2, wallH = 2.0;
  let ridgeY = 0;
  k.at(cx, 0, z0, 0, () => {
    const base = k.footing(w, d);
    const top = k.framedWalls(w, d, base, wallH, infill);
    ridgeY = gableThatch(k, w, d, top, 1.6, infill, straw(r), { strips: 3 });
    // The louvred vent on the ridge, with its own little roof.
    k.box(KIT.timber, 0.7, 0.45, 0.6, 0, ridgeY + 0.25, 0);
    for (let i = 0; i < 3; i++) k.box(KIT.timberLight, 0.74, 0.04, 0.64, 0, ridgeY + 0.1 + i * 0.13, 0);
    k.gable(KIT.thatchDark, 0.9, 0.3, 0.8, 0, ridgeY + 0.5, 0);
    k.door(-w / 2 + 0.8, d / 2, base, pnt);
    k.window(0.6, base + wallH * 0.6, d / 2, pnt, true);
    k.sideWindow(-w / 2, base + wallH * 0.6, 0, pnt, r() < 0.5, -1);
  });
  // The copper: a squat vessel on a brick hearth under a lean-to at the east end.
  const ox = cx + w / 2 + 0.85;
  for (const sz of [-0.8, 0.8]) k.box(KIT.timber, 0.09, 1.9, 0.09, ox + 0.65, 0.95, z0 + sz);
  k.box(KIT.thatchDark, 1.6, 0.08, 2.0, ox + 0.05, 1.95, z0, 0, 0, -0.28);
  k.box(KIT.stoneDark, 1.0, 0.45, 1.0, ox, 0.22, z0);
  k.cyl(BREW_COPPER, 0.42, 0.38, 0.5, ox, 0.7, z0, 10);
  k.cyl(BREW_COPPER, 0.32, 0.42, 0.12, ox, 1.0, z0, 10);
  // Casks by the door, sacks of grain.
  const dx = cx - w / 2 + 0.8;
  barrel(k, dx + 1.0, 0, z0 + d / 2 + 0.55); barrel(k, dx + 1.5, 0, z0 + d / 2 + 0.45);
  k.cyl(KIT.timberLight, 0.26, 0.26, 0.62, dx + 1.25, 1.0, z0 + d / 2 + 0.5, 8, Math.PI / 2);
  sack(k, dx - 0.65, 0, z0 + d / 2 + 0.3, 0.3, FOOD.flour);
  sack(k, dx - 0.65, 0, z0 + d / 2 + 0.8, -0.4, FOOD.flour);
  finish(k, ctx.body);
  ctx.view.smoke = []; ctx.view.smokeY = 1.2;
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.35, 6, 5), ctx.mats.smoke.clone());
    s.position.set(ox, 1.2, z0); ctx.body.add(s); ctx.view.smoke.push(s);
  }
}

// ================================================================== tavern (6 × 5)
// A tall timber-framed alehouse with a jettied upper storey, a big chimney, an ale-stake (a pole with a green bush
// on it, the old sign that ale is for sale) and a painted sign with a tankard; benches and a trestle out front,
// casks by the wall. Its windows glow from dusk while the taverner keeps it open.
const TAV_BUSH = std(0x4f6e2e, 1, true, 0.12);
const TAV_PEWTER = std(0x9a9a92, 0.4, false, 0.04);
function tavern(b: Building, ctx: MeshCtx) {
  const r = rng(b.id * 29 + 3);
  const k = new FKit();
  const infill = wash(null), pnt = paint('#8a3a2a');
  const w = 4.4, d = 3.2, cx = -0.45, z0 = -0.35, h1 = 2.2, h2 = 1.9, jut = 0.3;
  const lit: [number, number, number, number][] = []; // window glows: x, y, z, facing
  k.at(cx, 0, z0, 0, () => {
    const base = k.footing(w, d);
    const top1 = k.framedWalls(w, d, base, h1, infill);
    // The jettied upper storey overhangs the front.
    k.box(KIT.timber, w + 0.1, 0.18, d + jut + 0.1, 0, top1 + 0.09, jut / 2);
    k.at(0, 0, jut, 0, () => {
      const top2 = k.framedWalls(w, d, top1 + 0.18, h2, infill);
      const ridge = gableThatch(k, w, d, top2, 2.0, infill, straw(r), { strips: 3, eave: 0.5 });
      const chx = -w / 2 - 0.3, ch = ridge + 0.7;
      k.box(KIT.stone, 0.7, ch, 0.9, chx, ch / 2, -0.2);
      k.box(KIT.stoneDark, 0.82, 0.16, 1.0, chx, ch + 0.08, -0.2);
      for (const x of [-1.2, 0.2, 1.4]) { k.window(x, top1 + 0.18 + h2 * 0.55, d / 2, pnt, false); lit.push([cx + x, top1 + 0.18 + h2 * 0.55, z0 + jut + d / 2 + 0.04, 1]); }
    });
    k.door(0.3, d / 2, base, pnt, 1.75, 0.95);
    for (const x of [-1.3, 1.5]) { k.window(x, base + h1 * 0.55, d / 2, pnt, true); lit.push([cx + x, base + h1 * 0.55, z0 + d / 2 + 0.04, 1]); }
    k.sideWindow(w / 2, base + h1 * 0.55, 0, pnt, true, 1);
    // The sign: a bracket from the corner and a board with a tankard.
    const sxp = w / 2 + 0.05;
    k.beam(FOOD.iron, [sxp, base + 2.3, d / 2 + 0.1], [sxp, base + 2.3, d / 2 + 1.1], 0.05);
    k.box(signMat('#8a3a2a'), 0.06, 0.62, 0.7, sxp, base + 1.9, d / 2 + 0.85);
    k.cyl(TAV_PEWTER, 0.12, 0.13, 0.28, sxp + 0.06, base + 1.9, d / 2 + 0.85, 8);
  });
  // The ale-stake: a pole leaning out over the door with a bush tied on the end.
  const ax = cx + 0.3 + 0.9, az = z0 + 3.2 / 2 + 0.05;
  k.beam(KIT.timber, [ax, 2.6, az], [ax + 0.2, 3.0, az + 1.3], 0.06);
  k.add(TAV_BUSH, new THREE.IcosahedronGeometry(0.32, 0).translate(ax + 0.22, 2.8, az + 1.4));
  // Benches and a trestle table out front, casks along the side.
  const tx = cx - 1.2, tz = z0 + 3.2 / 2 + 1.0;
  k.box(KIT.timberLight, 1.6, 0.07, 0.55, tx, 0.75, tz);
  for (const s of [-0.65, 0.65]) k.box(KIT.timber, 0.08, 0.72, 0.45, tx + s, 0.36, tz);
  for (const s of [-1, 1]) { k.box(KIT.timberLight, 1.5, 0.06, 0.25, tx, 0.44, tz + s * 0.55); for (const e of [-0.6, 0.6]) k.box(KIT.timber, 0.06, 0.42, 0.2, tx + e, 0.21, tz + s * 0.55); }
  for (let i = 0; i < 2; i++) k.cyl(TAV_PEWTER, 0.05, 0.045, 0.12, tx - 0.3 + i * 0.5, 0.85, tz + (r() - 0.5) * 0.2, 6);
  barrel(k, cx + 4.4 / 2 + 0.45, 0, z0 - 0.7); barrel(k, cx + 4.4 / 2 + 0.5, 0, z0 - 0.05);
  k.cyl(KIT.timberLight, 0.26, 0.26, 0.62, cx + 4.4 / 2 + 0.47, 1.0, z0 - 0.38, 8, Math.PI / 2);
  finish(k, ctx.body);
  // Window glows (update): warm panes from dusk while the tavern is open.
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x40280c, emissive: 0xffa040, emissiveIntensity: 1.1 });
  const glows = new THREE.Group();
  for (const [x, y, z] of lit) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.38), glowMat); m.position.set(x, y, z + 0.02); glows.add(m); }
  glows.visible = false;
  ctx.body.add(glows);
  ctx.view.extra = { ...ctx.view.extra, tavGlow: glows };
  ctx.view.smoke = []; ctx.view.smokeY = 6.5;
  for (let i = 0; i < 4; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.35, 6, 5), ctx.mats.smoke.clone());
    s.position.set(cx - 4.4 / 2 - 0.3, 6.5, z0 + 0.3 - 0.2); ctx.body.add(s); ctx.view.smoke.push(s);
  }
}
function tavernUpdate(b: Building, v: BView, t: number) {
  const g = (v.extra as { tavGlow?: THREE.Object3D } | undefined)?.tavGlow;
  if (!g) return;
  const d = (t % DAY_SECS) / DAY_SECS;
  g.visible = b.built >= 1 && t - b.lastWork < 20 && (d > WORK_END - 0.04 || d < 0.12);
  void WORK_START;
}

export const build: KitBuilders = { mill, bakehouse, storehouse, granary, brewhouse, tavern };
export const update: KitUpdaters = { mill: millUpdate, bakehouse: bakehouseUpdate, tavern: tavernUpdate };
