// Ways across the river and the road's end, in the building kit's look: a timber footbridge north of the town,
// stepping stones at the ford, the road east's bridge on stone abutments, and the Eastmere signpost.
import * as THREE from 'three';
import { CROSSINGS, groundHeight, type Crossing } from '../sim/terrain';
import { KIT, Kit } from './kit';

/** A timber bridge across the river at a crossing: planked deck (arched a little), stringers, posts and rails. */
function bridge(c: Crossing, width: number, opts: { stone: boolean; rails: number }) {
  const k = new Kit();
  const nx = -c.tz, nz = c.tx; // across the flow
  const half = c.hw + (opts.stone ? 2.2 : 1.5);
  // Deck height at each end follows the bank; the middle rises over the water.
  const y0 = groundHeight(c.x - nx * half, c.z - nz * half) - c.level, y1 = groundHeight(c.x + nx * half, c.z + nz * half) - c.level;
  const top = Math.max(y0, y1) + 0.55;
  const deckY = (u: number) => { const t = u / half; return (y0 + (y1 - y0) * (t + 1) / 2) * (1 - (1 - t * t)) + (top + 0.1) * (1 - t * t) + 0.12; };
  // Planks across the deck, each a slightly different shade.
  const PL = 0.32;
  for (let u = -half + PL / 2; u < half; u += PL + 0.03) {
    const y = deckY(u), dy = (deckY(u + 0.05) - deckY(u - 0.05)) / 0.1;
    k.box(KIT.timberLight, PL, 0.08, width, u, y, 0, 0, 0, Math.atan(dy));
  }
  // Stringers under the deck, in short straight pieces.
  for (const z of [-width / 2 + 0.25, width / 2 - 0.25]) for (let u = -half; u < half - 0.01; u += half / 3) {
    const u1 = Math.min(half, u + half / 3);
    k.beam(KIT.timber, [u, deckY(u) - 0.13, z], [u1, deckY(u1) - 0.13, z], 0.18);
  }
  // Posts down into the river bed, braced.
  const bents = opts.stone ? [-c.hw * 0.45, c.hw * 0.45] : [-c.hw * 0.5, c.hw * 0.5];
  for (const u of bents) {
    const y = deckY(u) - 0.2;
    for (const z of [-width / 2 + 0.2, width / 2 - 0.2]) k.beam(KIT.timber, [u, -1.0, z], [u, y, z], 0.2);
    k.beam(KIT.timber, [u, y - 0.05, -width / 2], [u, y - 0.05, width / 2], 0.16);
    k.beam(KIT.timber, [u, -0.4, -width / 2 + 0.2], [u, y - 0.1, width / 2 - 0.2], 0.1);
  }
  // Handrails: posts and a rail on each side.
  for (const z of [-width / 2 + 0.06, width / 2 - 0.06]) {
    const n = Math.round((half * 2) / 1.3);
    for (let i = 0; i <= n; i++) { const u = -half + 0.15 + ((half * 2 - 0.3) * i) / n; k.beam(KIT.timber, [u, deckY(u), z], [u, deckY(u) + opts.rails, z], 0.11); }
    for (let i = 0; i < n; i++) {
      const ua = -half + 0.15 + ((half * 2 - 0.3) * i) / n, ub = -half + 0.15 + ((half * 2 - 0.3) * (i + 1)) / n;
      k.beam(KIT.timberLight, [ua, deckY(ua) + opts.rails, z], [ub, deckY(ub) + opts.rails, z], 0.09);
    }
  }
  if (opts.stone) for (const s of [-1, 1]) {
    // Stone abutments where the deck meets each bank, coursed in two steps.
    const u = s * (half - 0.9), y = deckY(u);
    k.box(KIT.stone, 1.9, y + 1.1, width + 0.6, u, (y - 1.1) / 2, 0);
    k.box(KIT.stoneDark, 0.5, y + 0.9, width + 0.9, u + s * 1.05, (y - 0.9) / 2 - 0.05, 0);
  }
  const g = new THREE.Group();
  k.build(g);
  g.position.set(c.x, c.level, c.z);
  g.rotation.y = Math.atan2(-nz, nx);
  return g;
}

/** Flat stones across the ford, just above the water. */
function fordStones(c: Crossing) {
  const k = new Kit();
  const n = Math.round((c.hw * 2) / 0.75);
  for (let i = 0; i <= n; i++) {
    const u = -c.hw + 0.2 + ((c.hw * 2 - 0.4) * i) / n, w = (i % 2 ? 0.3 : -0.3) + Math.sin(i * 2.3) * 0.15;
    const r = 0.26 + ((i * 37) % 7) * 0.02;
    const g = new THREE.DodecahedronGeometry(r).scale(1.25, 0.45, 1).rotateY(i * 1.7).translate(u, 0.03, w);
    k.add(i % 3 ? KIT.stone : KIT.stoneDark, g);
  }
  const g = new THREE.Group();
  k.build(g);
  const nx = -c.tz, nz = c.tx;
  g.position.set(c.x, c.level, c.z);
  g.rotation.y = Math.atan2(-nz, nx);
  return g;
}

/** The signpost at the end of the town's road: a capped post with a finger pointing east to Eastmere. */
function signpost() {
  const k = new Kit();
  k.box(KIT.stone, 0.7, 0.3, 0.7, 0, 0.15, 0);
  k.beam(KIT.timber, [0, 0, 0], [0, 3.1, 0], 0.2);
  k.gable(KIT.timber, 0.5, 0.3, 0.5, 0, 3.1, 0); // a little cap against the rain
  // The finger to Eastmere: a board with a pointed end, and a shorter one back to the town.
  k.box(KIT.timberLight, 1.9, 0.42, 0.08, 1.0, 2.55, 0);
  const tip = new THREE.Shape(); tip.moveTo(0, -0.21); tip.lineTo(0.3, 0); tip.lineTo(0, 0.21); tip.closePath();
  k.add(KIT.timberLight, new THREE.ExtrudeGeometry(tip, { depth: 0.08, bevelEnabled: false }).translate(1.95, 2.55, -0.04));
  k.box(KIT.timber, 1.7, 0.06, 0.1, 1.0, 2.55, 0.0); // a dark painted line, as if lettered
  k.box(KIT.timberLight, 1.2, 0.34, 0.08, -0.6, 2.05, 0.02, 0.5);
  const g = new THREE.Group();
  k.build(g);
  g.position.set(77, 0, -5.5);
  g.rotation.y = 0.3;
  return g;
}

export function buildCrossings() {
  const g = new THREE.Group();
  for (const c of CROSSINGS) {
    if (c.kind === 'ford') g.add(fordStones(c));
    else if (c.kind === 'bridge') g.add(bridge(c, 1.5, { stone: false, rails: 0.85 }));
    else g.add(bridge(c, 3.4, { stone: true, rails: 0.6 }));
  }
  g.add(signpost());
  return g;
}
