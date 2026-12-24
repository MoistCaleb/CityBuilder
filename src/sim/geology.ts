// What lies under the ground: bog iron in the wet ground along the river and in two marshy hollows, and three silver
// veins in the rock at the edges of the town's land. Fixed for the map, like the river (terrain.ts), and pure: the sim
// uses it to refuse a mine where there is nothing to dig and to set how fast a mine works; the renderer uses it for the
// ore layer and the signs on the ground (rust-red seeps, grey rock with white quartz).
import { DEFS, toWorldAt } from './data';
import { noise2, riverAt } from './terrain';
import type { Building, Kind } from './types';

export type Ore = 'iron' | 'silver';
export const MINE_ORE: Partial<Record<Kind, Ore>> = { diggings: 'iron', silvermine: 'silver' };

/** Marshy hollows away from the river where bog iron collects. */
const HOLLOWS: [number, number, number][] = [[52, 42, 15], [-62, 18, 13]];
/** Silver veins: a line through the rock, with how rich it is at best. */
export const VEINS: { a: [number, number]; b: [number, number]; rich: number }[] = [
  { a: [-72, 50], b: [-48, 71], rich: 0.95 }, // south-west, the best
  { a: [50, -44], b: [71, -26], rich: 0.75 }, // north-east, short of the river
  { a: [14, 64], b: [40, 74], rich: 0.55 }, // south, thin
];
const VEIN_CORE = 3.2, VEIN_EDGE = 7.5;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
function segDist(x: number, z: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = clamp01(((x - a[0]) * dx + (z - a[1]) * dz) / l2);
  return { d: Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z), t };
}

/** How rich the ground is in this ore at (x, z), 0 (none) .. 1. */
export function oreAt(ore: Ore, x: number, z: number): number {
  if (ore === 'iron') {
    const r = riverAt(x, z);
    // Bog iron settles in the wet ground just back from the bank, richest 4-12 m from the water.
    let v = r.bank < 1 ? 0 : clamp01(1 - Math.abs(r.bank - 8) / 11);
    for (const [hx, hz, hr] of HOLLOWS) v = Math.max(v, clamp01(1.15 - Math.hypot(x - hx, z - hz) / hr));
    return clamp01(v * (0.45 + 0.75 * noise2(x / 9, z / 9, 311)));
  }
  let v = 0;
  for (const vein of VEINS) {
    const { d, t } = segDist(x, z, vein.a, vein.b);
    const across = d <= VEIN_CORE ? 1 : clamp01(1 - (d - VEIN_CORE) / (VEIN_EDGE - VEIN_CORE));
    const along = Math.min(1, Math.min(t, 1 - t) * 6 + 0.25); // thins out at the ends
    v = Math.max(v, vein.rich * across * along * (0.7 + 0.45 * noise2(x / 6, z / 6, 733)));
  }
  return clamp01(v);
}

/** The ore under a building's footprint (the mean of a 5 × 5 sample), 0..1. */
export function siteOre(kind: Kind, x: number, z: number, rot: number): number {
  const ore = MINE_ORE[kind];
  if (!ore) return 0;
  const { w, d } = DEFS[kind];
  let sum = 0;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
    const [wx, wz] = toWorldAt(x, z, rot, ((i + 0.5) / 5 - 0.5) * w, ((j + 0.5) / 5 - 0.5) * d);
    sum += oreAt(ore, wx, wz);
  }
  return sum / 25;
}

/** Below this a mine can't be sunk at all. */
export const ORE_MIN = 0.1;
export function oreWord(v: number) { return v < ORE_MIN ? 'none' : v < 0.35 ? 'poor' : v < 0.65 ? 'fair' : 'rich'; }
/** A mine's richness; old saves (from before the veins) count as fair ground. */
export const richOf = (b: Building) => b.rich ?? 0.7;
/** Work speed from the ground: fair ground (0.7) is the old pace; rich up to ×1.3, poor down to ×0.4. */
export const orePace = (b: Building) => 0.3 + richOf(b);
