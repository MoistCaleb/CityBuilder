// The palisade (GAME_DESIGN 11.11.2, 12.6.6): a ring of sharpened stakes round the town, not drawn by hand. The
// town plans it round its houses and the workshops among them (fields and far-off mines stay outside), with a
// gate wherever a path or the road crosses and gaps where the river runs. It costs wood by its length and the
// builders raise it (the stakes rise all round as the work goes on). As the town grows, houses end up outside;
// the palisade can be extended to a new ring round them.
// In war: a walled town (the ring finished, and most houses inside) is fought over at its walls (the lanes are
// left wall, gate, right wall), and an enemy may besiege it instead of attacking (war.ts).
import type { Sim } from './sim';
import type { Building } from './types';
import { DEFS, MAP_HALF, toWorldAt } from './data';
import { N } from './grid';

const MARGIN = 3.5; // metres between the outermost walls and the stakes
const NEAR_HOUSE = 28; // workshops within this of a house come inside
export const WOOD_PER_M = 0.5;
export const WORK_PER_M = 1.3;
export const WALLED = 0.75;
export const STONE_PER_M = 0.5; // cut stone per metre of stone wall
export const STONE_WORK_PER_M = 2.4; // stone is slower to lay than stakes are to raise // share of houses inside for the town to count as walled

export const palisade = (sim: Sim) => sim.s.buildings.find((b) => b.kind === 'palisade');

type P = [number, number];
function hull(pts: P[]): P[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P[] = [], hi: P[] = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

/** Ring length (closed polygon, flat x,z). */
export function ringLength(r: number[]) {
  let L = 0;
  for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; L += Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); }
  return L;
}
/** A point a distance d along the ring. */
export function ringAt(r: number[], d: number): P {
  const L = ringLength(r);
  d = ((d % L) + L) % L;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length, seg = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]);
    if (d <= seg) { const f = seg ? d / seg : 0; return [r[i] + (r[j] - r[i]) * f, r[i + 1] + (r[j + 1] - r[i + 1]) * f]; }
    d -= seg;
  }
  return [r[0], r[1]];
}
export function inside(r: number[], x: number, z: number) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

const houses = (sim: Sim) => sim.s.buildings.filter((b) => b.kind === 'house');

/** The ring the town would build now, or null (too few houses). */
export function planRing(sim: Sim): number[] | null {
  const hs = houses(sim);
  if (hs.length < 3) return null;
  const core = sim.s.buildings.filter((b) => b.kind !== 'field' && b.kind !== 'palisade' && (b.kind === 'house' || hs.some((h) => Math.hypot(h.x - b.x, h.z - b.z) <= NEAR_HOUSE)));
  const pts: P[] = [];
  for (const b of core) {
    const { w, d } = DEFS[b.kind];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(toWorldAt(b.x, b.z, b.rot, sx * (w / 2 + MARGIN), sz * (d / 2 + MARGIN)));
  }
  const lim = MAP_HALF - 2;
  return hull(pts).flatMap(([x, z]) => [Math.max(-lim, Math.min(lim, x)), Math.max(-lim, Math.min(lim, z))]);
}

/** Gates (where paths and roads cross) and gaps (the river), as [from, to] distances along the ring. */
export function ringOpenings(sim: Sim, r: number[]) {
  const g = sim.grid, L = ringLength(r), STEP = 0.5;
  const gates: number[] = [], wet: number[] = [];
  let gate0 = -1, wet0 = -1;
  const close = (arr: number[], a: number, b: number, pad: number) => { arr.push(a - pad, b + pad); };
  for (let d = 0; d <= L + STEP; d += STEP) {
    const [x, z] = ringAt(r, Math.min(d, L));
    const k = g.cell(z) * N + g.cell(x);
    const water = g.water[k] === 1 || g.water[k] === 2 || g.block[k] === 1; // the river, or a building on the line: no stakes
    const traffic = !water && (g.road[k] === 1 || g.trail[k] >= 1);
    if (traffic && gate0 < 0) gate0 = d;
    if (!traffic && gate0 >= 0) { close(gates, gate0, d, 1.2); gate0 = -1; }
    if (water && wet0 < 0) wet0 = d;
    if (!water && wet0 >= 0) { close(wet, wet0, d, 0.3); wet0 = -1; }
  }
  // Merge gates that run into each other.
  const m: number[] = [];
  for (let i = 0; i < gates.length; i += 2) {
    if (m.length && gates[i] <= m[m.length - 1] + 2) m[m.length - 1] = Math.max(m[m.length - 1], gates[i + 1]);
    else m.push(gates[i], gates[i + 1]);
  }
  return { gates: m.map((v) => Math.round(v * 10) / 10), wet: wet.map((v) => Math.round(v * 10) / 10) };
}

/** Raise a palisade, or extend the one there is to a new ring round the town. */
export function raisePalisade(sim: Sim) {
  const s = sim.s;
  const ring = planRing(sim);
  if (!ring) { sim.toast('Too few houses to be worth walling in yet.'); return; }
  const old = palisade(sim);
  const L = ringLength(ring), oldL = old?.ring ? ringLength(old.ring) : 0;
  const wood = Math.ceil(Math.max(0, L - oldL * (old ? old.built : 0)) * WOOD_PER_M);
  if (old && old.built < 1) { sim.toast('The palisade is still going up.'); return; }
  if (old && L - oldL < 8 && houses(sim).every((h) => inside(old.ring!, h.x, h.z))) { sim.toast('Every house is already inside the palisade.'); return; }
  if (s.stock.wood < wood) { sim.toast(`A palisade this long (${Math.round(L)} m) needs ${wood} wood; the town has ${Math.floor(s.stock.wood)}.`); return; }
  // Stone walls go round the new ring too: the stretch that is new needs stone as well.
  const stoneOld = old?.stone != null ? old.stone : null;
  const stone = stoneOld != null ? Math.ceil(Math.max(0, L - oldL * stoneOld) * STONE_PER_M) : 0;
  if (stone && s.stock.stone < stone) { sim.toast(`Extending the stone walls (${Math.round(L)} m) needs ${stone} stone; the town has ${Math.floor(s.stock.stone)}.`); return; }
  s.stock.wood -= wood; s.stock.stone -= stone;
  if (old && stoneOld != null) old.stone = Math.max(0, Math.min(0.95, (oldL * stoneOld) / L));
  const { gates, wet } = ringOpenings(sim, ring);
  // The palisade's own spot: the gate on the road east if there is one (tap it to see the palisade).
  const main = mainGate(sim, ring, gates);
  const b: Building = old ?? {
    id: s.nextId++, kind: 'palisade', x: 0, z: 0, rot: 0, built: 0, quota: 0, name: 'Palisade', history: '', familyId: null,
    inp: { wheat: 0, flour: 0, wood: 0 }, out: { flour: 0, bread: [0, 0, 0] }, field: null, lastWork: 0, made: 0, status: '',
  };
  b.x = main[0]; b.z = main[1];
  b.ring = ring; b.gates = gates; b.wet = wet;
  b.work = Math.round(L * WORK_PER_M);
  b.built = old ? Math.max(0.5, Math.min(0.95, oldL / L)) : 0;
  if (!old) s.buildings.push(b);
  sim.log(old ? `The town begins extending its palisade to take in the new houses (${Math.round(L)} m, ${wood} wood).` : `The town begins a palisade round its houses: ${Math.round(L)} m of stakes, ${gates.length / 2} gate${gates.length === 2 ? '' : 's'} (${wood} wood).`, true);
  sim.assignJobs();
}

function mainGate(sim: Sim, r: number[], gates: number[]): P {
  const road = sim.s.roads[0]?.pts;
  let best: P = [r[0], r[1]], bd = 1e9;
  for (let i = 0; i < gates.length; i += 2) {
    const p = ringAt(r, (gates[i] + gates[i + 1]) / 2);
    let d = 1e9;
    if (road) for (let k = 0; k < road.length; k += 2) d = Math.min(d, Math.hypot(road[k] - p[0], road[k + 1] - p[1]));
    if (d < bd) { bd = d; best = p; }
  }
  return best;
}

/** Each season: gates follow the paths (people wear new ones), so nobody walks through the stakes. */
export function wallsSeason(sim: Sim) {
  const b = palisade(sim);
  if (!b?.ring) return;
  const { gates, wet } = ringOpenings(sim, b.ring);
  b.gates = gates; b.wet = wet;
}

/** Where a builder works on the palisade: a spot along the ring. */
export function wallSpot(sim: Sim, b: Building, near?: { x: number; z: number }): P {
  const r = b.ring!, L = ringLength(r);
  // Near where the builder is (they work along a stretch rather than criss-crossing the town), now and then elsewhere.
  let d = sim.rand() * L;
  if (near && sim.rand() < 0.85) {
    let best = 0, bd = 1e9;
    for (let s = 0; s < L; s += 2) { const [x, z] = ringAt(r, s); const dd = Math.hypot(x - near.x, z - near.z); if (dd < bd) { bd = dd; best = s; } }
    d = best + (sim.rand() - 0.3) * 8;
  }
  const [x, z] = ringAt(r, d);
  // just inside the line
  const cx = r.filter((_, i) => i % 2 === 0).reduce((a, v) => a + v, 0) / (r.length / 2), cz = r.filter((_, i) => i % 2 === 1).reduce((a, v) => a + v, 0) / (r.length / 2);
  const dl = Math.hypot(cx - x, cz - z) || 1;
  return [x + ((cx - x) / dl) * 1.2, z + ((cz - z) / dl) * 1.2];
}

/** How well the palisade covers the town: share of houses inside, and whether the town counts as walled. */
export function wallCover(sim: Sim): { built: number; share: number; walled: boolean; outside: number; length: number; gates: number; stone: number | null; stoneNeed: number } {
  const b = palisade(sim), hs = houses(sim);
  if (!b?.ring || !hs.length) return { built: b?.built ?? 0, share: 0, walled: false, outside: hs.length, length: b?.ring ? Math.round(ringLength(b.ring)) : 0, gates: (b?.gates?.length ?? 0) / 2, stone: null as number | null, stoneNeed: 0 };
  const inn = hs.filter((h) => inside(b.ring!, h.x, h.z)).length;
  const share = inn / hs.length;
  return { built: b.built, share, walled: b.built >= 1 && share >= WALLED, outside: hs.length - inn, length: Math.round(ringLength(b.ring)), gates: (b.gates?.length ?? 0) / 2, stone: b.stone ?? null, stoneNeed: b.stone == null && b.built >= 1 ? stoneCost(b).stone : 0 };
}

// ------------------------------------------------------------------ stone walls
/** The palisade is being rebuilt in stone (builders work on it; the stakes still stand meanwhile). */
export const stoneWork = (b: Building) => b.kind === 'palisade' && b.built >= 1 && b.stone != null && b.stone < 1;
/** What rebuilding the palisade in stone takes. */
export function stoneCost(b: Building) { const L = b.ring ? ringLength(b.ring) : 0; return { stone: Math.ceil(L * (1 - (b.stone ?? 0)) * STONE_PER_M), length: Math.round(L) }; }

/** Begin rebuilding the palisade in stone: the stone is set aside at once (as wood is for the stakes). */
export function stoneWalls(sim: Sim) {
  const b = palisade(sim), s = sim.s;
  if (!b?.ring || b.built < 1) { sim.toast('Finish the palisade first: the stone walls follow its line.'); return; }
  if (b.stone != null) { sim.toast(b.stone >= 1 ? 'The walls are already stone.' : 'The stone walls are already going up.'); return; }
  const { stone, length } = stoneCost(b);
  if (s.stock.stone < stone) { sim.toast(`Stone walls round the town (${length} m) need ${stone} cut stone; the town has ${Math.floor(s.stock.stone)}. A quarry cuts it.`); return; }
  s.stock.stone -= stone;
  b.stone = 0;
  sim.log(`The town begins rebuilding its palisade in stone: ${length} m of wall (${stone} stone). The stakes stand until the stone is up.`, true);
  sim.assignJobs();
}

/** A builder lays a stretch of stone. */
export function buildStone(sim: Sim, b: Building, work: number) {
  const L = b.ring ? ringLength(b.ring) : 1;
  b.stone = Math.min(1, (b.stone ?? 0) + work / (L * STONE_WORK_PER_M));
  if (b.stone >= 1) { b.name = 'Town walls'; sim.log('The stone walls are finished. The town stands behind stone.', true); sim.assignJobs(); }
}
