// Production book-keeping for the Goods page: what each building made this season and last, and for the town, how
// much of each good was made, how much was held at the start and end of a season (in stores and at the buildings),
// and so how much was used, sold or lost.
import type { Sim } from './sim';
import type { Building, SimState } from './types';

export const PROD_GOODS = ['wheat', 'flour', 'bread', 'veg', 'wood', 'charcoal', 'ore', 'iron', 'tools', 'silver', 'ale', 'stone'] as const;
export type ProdGood = (typeof PROD_GOODS)[number];
export type GoodCount = Partial<Record<ProdGood, number>>;
export interface ProdSeason { q: number; made: GoodCount; start: GoodCount; end: GoodCount }

const n3 = (a?: number[]) => (a ? a[0] + a[1] + a[2] : 0);

/** Count n of a good made by b (b may be a house's quern or a field). */
export function tally(s: SimState, b: Building | null, good: ProdGood, n: number) {
  if (!(n > 0)) return;
  if (b) { const t = (b.tally ??= {}); t[good] = (t[good] ?? 0) + n; }
  const m = (s.prodNow ??= {});
  m[good] = (m[good] ?? 0) + n;
}

/** Everything the town holds of each good: the stores plus what waits at the buildings. */
export function held(s: SimState): GoodCount {
  const st = s.stock;
  const h: GoodCount = { wheat: st.wheat, flour: st.flour, bread: n3(st.bread), veg: st.veg, wood: st.wood, charcoal: st.charcoal, ore: st.ore, iron: st.iron, tools: n3(st.tools), ale: st.ale ?? 0, stone: st.stone ?? 0 };
  const add = (g: ProdGood, v?: number) => { if (v) h[g] = (h[g] ?? 0) + v; };
  for (const b of s.buildings) {
    if (b.kind === 'house') continue; // a house's own flour and bread are the family's
    add('wheat', b.inp.wheat); add('flour', b.inp.flour); add('wood', b.inp.wood); add('ore', b.inp.ore); add('charcoal', b.inp.charcoal); add('iron', b.inp.iron);
    add('flour', b.out.flour); add('bread', n3(b.out.bread)); add('tools', n3(b.out.tools));
    for (const [g, v] of Object.entries(b.out.goods ?? {})) if ((PROD_GOODS as readonly string[]).includes(g)) add(g as ProdGood, v);
  }
  for (const k of Object.keys(h) as ProdGood[]) h[k] = Math.floor(h[k]!);
  return h;
}

/** At the end of a season: close each building's count and the town's, keep the last four seasons. */
export function closeProd(sim: Sim) {
  const s = sim.s;
  const end = held(s);
  for (const b of s.buildings) { b.lastTally = b.tally ?? {}; b.tally = {}; if (b.timeNow) { b.timeLast = b.timeNow; b.timeNow = { work: 0, fetch: 0, wait: 0 }; } }
  const hist = (s.prodHist ??= []);
  hist.push({ q: s.season, made: s.prodNow ?? {}, start: s.prodStart ?? end, end });
  if (hist.length > 4) hist.splice(0, hist.length - 4);
  s.prodNow = {};
  s.prodStart = end;
}
