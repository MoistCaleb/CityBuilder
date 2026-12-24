// The woodcutter's stand: a small managed wood around each woodcutter's hut. Woodcutters fell the biggest tree,
// come back to cut the trunk into lengths over the next trips, then grub the stump and plant a sapling in its place.
// Saplings grow back over about two years (not in winter). Wood output is the same as before (CHOP): the stand is
// what you see them doing.
import type { Sim } from './sim';
import type { Building, StandTree } from './types';
import { MAP_HALF, SEASON_SECS } from './data';
import { N } from './grid';

/** Trips to clear one felled tree: the first fells it (and takes the first load), the rest cut up the trunk. */
export const TREE_LOADS = 4;
/** Growing seasons from sapling to a full tree. */
const GROW_SEASONS = 5;
/** Trees per worker place at the hut: sized so the stand keeps up with two woodcutters working all year. */
const PER_SLOT = 14;
const R0 = 5, R1 = 15;

function free(sim: Sim, x: number, z: number) {
  if (Math.abs(x) > MAP_HALF - 2 || Math.abs(z) > MAP_HALF - 2) return false;
  const g = sim.grid;
  for (const [ox, oz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const k = g.cell(z + oz * 0.9) * N + g.cell(x + ox * 0.9);
    if (g.block[k] || g.field[k] || g.road[k] || g.fixed[k] || g.water[k]) return false;
  }
  return true;
}

function spot(sim: Sim, b: Building, stand: StandTree[]) {
  for (let tries = 0; tries < 30; tries++) {
    const a = sim.rand() * Math.PI * 2, r = R0 + Math.sqrt(sim.rand()) * (R1 - R0);
    const x = Math.round((b.x + Math.cos(a) * r) * 10) / 10, z = Math.round((b.z + Math.sin(a) * r) * 10) / 10;
    if (!free(sim, x, z)) continue;
    if (stand.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 2.6 * 2.6)) continue;
    return [x, z] as const;
  }
  return null;
}

/** A new hut stands at the edge of a young wood: trees of every age, a few ready to fell. */
export function plantStand(sim: Sim, b: Building) {
  const stand: StandTree[] = [];
  const want = PER_SLOT * 2;
  for (let i = 0; i < want; i++) {
    const p = spot(sim, b, stand);
    if (!p) continue;
    stand.push({ x: p[0], z: p[1], g: Math.round((0.3 + sim.rand() * 0.7) * 100) / 100, cut: 0, sp: Math.floor(sim.rand() * 3) });
  }
  b.stand = stand;
}

let since = 0;
/** Grow the stands; drop trees that something has since been built on and plant new ones elsewhere. */
export function growStands(sim: Sim, dt: number) {
  const winter = sim.s.season % 4 === 3, step = winter ? 0 : dt / (GROW_SEASONS * SEASON_SECS);
  since += dt;
  const check = since > 5;
  if (check) since = 0;
  for (const b of sim.s.buildings) {
    if (b.kind !== 'woodcutter') continue;
    if (!b.stand) { plantStand(sim, b); continue; }
    for (const t of b.stand) if (t.cut === 0 && t.g < 1) t.g = Math.min(1, t.g + step);
    if (!check) continue;
    const kept = b.stand.filter((t) => free(sim, t.x, t.z));
    if (kept.length !== b.stand.length) b.stand = kept;
    if (b.stand.length < PER_SLOT * 2) { const p = spot(sim, b, b.stand); if (p) b.stand.push({ x: p[0], z: p[1], g: 0, cut: 0, sp: Math.floor(sim.rand() * 3) }); }
  }
}

/** Which tree to work: a felled trunk first (finish what's started), else the biggest standing tree. */
export function pickTree(sim: Sim, b: Building): number {
  const st = b.stand;
  if (!st?.length) return -1;
  let best = -1, score = -1;
  st.forEach((t, i) => {
    const s = t.cut > 0 ? 10 : t.g >= 0.35 ? t.g + sim.rand() * 0.15 : -1;
    if (s > score) { score = s; best = i; }
  });
  return best;
}

/** Where to stand to work a tree: on the hut's side of it (a felled tree lies away from the hut). */
export function treeWorkSpot(b: Building, t: StandTree): [number, number] {
  const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz) || 1;
  const off = t.cut > 0 ? -0.2 : -0.9; // at a felled trunk: beside the stump end
  return [t.x + (dx / d) * off + (t.cut > 0 ? (-dz / d) * 0.8 : 0), t.z + (dz / d) * off + (t.cut > 0 ? (dx / d) * 0.8 : 0)];
}

/** A chopping trip done at tree i. */
export function chopTree(sim: Sim, b: Building, i: number) {
  const t = b.stand?.[i];
  if (!t) return;
  t.cut++;
  if (t.cut >= TREE_LOADS) { t.cut = 0; t.g = 0; t.sp = Math.floor(sim.rand() * 3); } // grub the stump, plant a sapling
}
