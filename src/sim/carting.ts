// Carters: unskilled workers with a handcart who move goods between the stores and the workshops, so the craftspeople
// stay at their benches. A carter brings a workshop its inputs before it runs short and takes its finished goods back
// on the same trip. Workshops work the same without carters (their workers fetch for themselves), and a workshop kept
// waiting too long for a delivery fetches for itself, so carters only ever speed things up.
//
// Also here: the time book for the Goods page (how a workshop's workers spent their time: working, fetching, waiting).
import { BREW } from './tavern';
import { BAKE, CARRY_MAX, MILL } from './data';
import { BURN, FORGE, REFINE, SMELT, woodKeep } from './industry';
import type { Sim } from './sim';
import type { Building, Carry, Kind, Step, Villager } from './types';

/** A handcart holds three loads. */
export const CART_MAX = CARRY_MAX * 3;
/** A workshop waits this long (game seconds) for a carter before its own workers go and fetch. */
export const CART_PATIENCE = 40;
/** Workshops a carter can keep up with. */
export const PER_CARTER = 3;
/** Finished goods a workshop keeps on its shelf before its own workers carry them (with carters about). */
export const SHELF = CARRY_MAX * 3;

const INSIDE: Step = { t: 'wait', secs: 1.5, hide: true };
type InGood = 'wheat' | 'flour' | 'wood' | 'ore' | 'charcoal' | 'iron';
/** What each workshop takes in, as [good, per batch]. */
const inputs = (): Partial<Record<Kind, [InGood, number][]>> => ({ // a function: industry.ts imports this file too
  mill: [['wheat', MILL.in]],
  bakehouse: [['flour', BAKE.flour], ['wood', BAKE.wood]],
  charcoal: [['wood', BURN.wood]],
  bloomery: [['ore', SMELT.ore], ['charcoal', SMELT.charcoal]],
  smithy: [['iron', FORGE.iron], ['wood', FORGE.wood]],
  silvermine: [['charcoal', REFINE.charcoal]],
  brewhouse: [['wheat', BREW.wheat]],
});
export const CARTED: Kind[] = ['mill', 'bakehouse', 'charcoal', 'bloomery', 'smithy', 'silvermine', 'diggings', 'quarry', 'brewhouse'];
const BATCHES = 8; // a carter tops a workshop up to eight batches of each input (a cart's worth)

const sum3 = (a?: number[]) => (a ? a[0] + a[1] + a[2] : 0);
/** Finished goods waiting at a workshop for the store. */
export function shelf(b: Building): Carry {
  const g = b.out.goods ?? {};
  switch (b.kind) {
    case 'mill': return b.out.flour ? { flour: b.out.flour } : {};
    case 'bakehouse': return sum3(b.out.bread) ? { bread: [...b.out.bread] as [number, number, number] } : {};
    case 'charcoal': return g.charcoal ? { charcoal: g.charcoal } : {};
    case 'bloomery': return g.iron ? { iron: g.iron } : {};
    case 'smithy': return sum3(b.out.tools) ? { tools: [...b.out.tools!] as [number, number, number] } : {};
    case 'diggings': return g.ore ? { ore: g.ore } : {};
    case 'quarry': return g.stone ? { stone: g.stone } : {};
  }
  return {};
}
const shelfN = (c: Carry) => Object.entries(c).reduce((n, [, v]) => n + (Array.isArray(v) ? sum3(v) : (v as number) ?? 0), 0);

/** Are there carters at work in town? (Workshops then leave the hauling to them.) */
export function carting(sim: Sim) {
  return sim.present().some((v) => v.job === 'carter');
}
/** Places for carters: one for every few working workshops. */
export function carterPlaces(sim: Sim) {
  const n = sim.s.buildings.filter((b) => CARTED.includes(b.kind) && b.built >= 1 && !sim.idleReason(b)).length;
  return n ? Math.ceil(n / PER_CARTER) : 0;
}
export function hasWorkshops(sim: Sim) { return sim.s.buildings.some((b) => CARTED.includes(b.kind) && b.built >= 1); }

/**
 * A workshop worker is about to fetch inputs or carry goods out. With carters about, wait for one instead, until the
 * workshop has waited CART_PATIENCE. Returns the plan to wait with, or null to go and fetch.
 */
export function waitForCarter(sim: Sim, v: Villager, b: Building, what: string): Step[] | null {
  const c = claims.get(b.id);
  // Wait only when a carter is already on the way here; otherwise go and get it (carters only ever save walking).
  if (!carting(sim) || !c || c.until <= sim.s.t || !sim.vById(c.v)?.plan.some((st) => st.t === 'put' && st.to === b.id)) { b.cartWait = undefined; return null; }
  const t = sim.s.t;
  b.cartWait ??= t;
  if (t - b.cartWait > CART_PATIENCE) { b.cartWait = undefined; return null; } // nobody came: fetch it ourselves
  b.status = `Waiting for a delivery of ${what}`;
  return [sim.walkB(b), { t: 'wait', secs: 4 }];
}
/** A delivery arrived (or the workshop got what it needed): stop the clock. */
export function delivered(b: Building) { b.cartWait = undefined; }

// ------------------------------------------------------------------ the carter's round
/** Jobs claimed by a carter, so two don't go for the same thing (not saved: claims are re-made after a load). */
const claims = new Map<number, { v: number; until: number }>();

export function planCarter(sim: Sim, v: Villager): boolean {
  const s = sim.s;
  let best: { b: Building; score: number; bring: Carry; take: Carry } | null = null;
  for (const b of s.buildings) {
    if (!CARTED.includes(b.kind) || b.built < 1) continue;
    const c = claims.get(b.id);
    if (c && c.v !== v.id && c.until > s.t) continue;
    const idle = sim.idleReason(b);
    // What to bring: each input below two batches, topped up to BATCHES, as far as the store (and the cart) allow.
    const bring: Carry = {};
    let urgent = 0;
    const list = idle ? [] : inputs()[b.kind] ?? [];
    // The cart is shared between the inputs in the recipe's proportions (a bakehouse gets 5 flour to each wood).
    const perAll = list.reduce((a, [, per]) => a + per, 0);
    for (const [g, per] of list) {
      const have = b.inp[g] ?? 0;
      if (have >= per * 3) continue;
      const keep = g === 'wood' ? woodKeep(sim) : 0; // firewood for the winter stays in store
      const n = Math.min(per * BATCHES - have, Math.max(0, s.stock[g] - keep), Math.floor((CART_MAX * per) / perAll));
      if (n < per - have || n <= 0) continue; // not even one batch's worth: no use going
      bring[g] = Math.floor(n);
      if (have < per) urgent++;
    }
    const take = shelf(b), out = shelfN(take);
    const nBring = Object.keys(bring).length;
    if (!nBring && out < CARRY_MAX / 2) continue;
    const d = Math.hypot(b.x - v.x, b.z - v.z);
    const score = urgent * 40 + nBring * 15 + Math.min(out, CART_MAX) * 1.2 + (b.cartWait != null ? 30 : 0) - d * 0.3;
    if (!best || score > best.score) best = { b, score, bring, take };
  }
  const store = sim.nearestStore(v.x, v.z);
  if (!best) {
    v.plan = [sim.walkB(store), { t: 'wait', secs: 6 }];
    return true;
  }
  const b = best.b;
  claims.set(b.id, { v: v.id, until: s.t + 90 });
  const plan: Step[] = [];
  const near = sim.nearestStore(b.x, b.z);
  if (Object.keys(best.bring).length) plan.push(sim.walkB(near), INSIDE, { t: 'take', from: 'stock', want: best.bring });
  plan.push(sim.walkB(b), INSIDE, { t: 'put', to: b.id });
  if (shelfN(best.take) > 0) {
    const want: Carry = { ...best.take };
    if (want.bread) want.bread = [CART_MAX, CART_MAX, CART_MAX];
    if (want.tools) want.tools = [CART_MAX, CART_MAX, CART_MAX];
    plan.push({ t: 'take', from: b.id, want }, sim.walkB(near), INSIDE, { t: 'put', to: 'stock' });
  }
  v.plan = plan;
  return true;
}
/** A carter put goods into a workshop: its clock stops, and its claim goes once the goods are back in store. */
export function carterPut(v: Villager, b: Building | undefined) {
  if (b) delivered(b);
  for (const [id, c] of claims) if (c.v === v.id && (!b || id === b.id)) claims.delete(id);
}

// ------------------------------------------------------------------ the time book (Goods page)
export type TimeUse = { work: number; fetch: number; wait: number };
/** Add dt to the time book of the workshop v works at, by what v is doing for it. */
export function timeUse(sim: Sim, v: Villager, dt: number) {
  if (v.jobB == null || v.away) return;
  const b = sim.bById(v.jobB);
  if (!b || !CARTED.includes(b.kind) || b.built < 1) return;
  const plan = v.plan;
  // Only count what is done for this workshop (not the walk home at night or a trip to the well).
  if (!plan.length || !plan.some((st) => (st.t === 'work' && st.b === b.id) || (st.t === 'put' && st.to === b.id) || (st.t === 'take' && st.from === b.id) || st.t === 'wait')) return;
  const st = plan[0], fetching = plan.some((x) => x.t === 'take' || x.t === 'put');
  // Carrying trips count as fetching; walking over to start work (the morning walk in) isn't counted at all.
  const k: keyof TimeUse | null = fetching ? 'fetch' : st.t === 'work' ? 'work' : st.t === 'wait' && !st.hide ? 'wait' : null;
  if (!k) return;
  const u = (b.timeNow ??= { work: 0, fetch: 0, wait: 0 });
  u[k] += dt;
}
