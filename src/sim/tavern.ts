// Ale and the tavern (GAME_DESIGN 11.11.6). A brewhouse brews the town's wheat into ale (casks go straight to the
// store); families' brewing sheds brew a little at home. The taverner keeps the tavern; in the evening townsfolk drop
// in on the way home, each drinking a cup the family pays for. A tavern with ale lifts spirits and lets a contented
// town blow off steam, but it is also where grumbling spreads: in an angry town, tavern talk feeds unrest.
import type { Sim } from './sim';
import type { Building, Family, Villager } from './types';
import { DAY_SECS, LIFE, WORK_END, front } from './data';
import { waitForCarter } from './carting';
import { tally } from './production';
import { pay } from './economy';

export const BREW = { wheat: 4, out: 6, secs: 16 }; // brewhouse: 4 wheat → 6 ale
/** Stop brewing at this much ale in store. */
const ENOUGH_ALE = 40;
/** Wheat that stays in store for bread: this much a head (as the festival rule). */
const WHEAT_KEEP_HEAD = 4;
/** A cup of ale, in silver, before the prices law. */
export const ALE_PRICE = 0.4;
/** Share of adults who drop in on a given evening when there's ale. */
const VISIT_CHANCE = 0.45;
/** A brewing shed in a yard: wheat → ale per chore. */
export const YARD_BREW = { wheat: 1, out: 1.5 };

const INSIDE = { t: 'wait' as const, secs: 1.5, hide: true };
const r1 = (x: number) => Math.round(x * 10) / 10;

function book(sim: Sim) { return (sim.s.tavern ??= { served: 0, takings: 0, visits: {} }); }
export function wheatKeep(sim: Sim) { return sim.present().length * WHEAT_KEEP_HEAD; }
const taverns = (sim: Sim) => sim.s.buildings.filter((b) => b.kind === 'tavern' && b.built >= 1);
/** A tavern is open when a taverner keeps it. */
export function tavernOpen(sim: Sim, b: Building) { return sim.present().some((v) => v.job === 'taverner' && v.jobB === b.id); }

export function brewhouseIdle(sim: Sim, b: Building): string | null {
  if (b.kind !== 'brewhouse') return null;
  if ((sim.s.stock.ale ?? 0) >= ENOUGH_ALE && b.inp.wheat < BREW.wheat) return 'Enough ale in store';
  return null;
}

/** Brewer and taverner plans. */
export function planTavern(sim: Sim, v: Villager, b: Building | undefined): boolean {
  if (!b || b.built < 1) return false;
  const s = sim.s;
  if (v.job === 'brewer' && b.kind === 'brewhouse') {
    if (b.inp.wheat >= BREW.wheat) {
      const [fx, fz] = front(b.rot);
      v.plan = [sim.walkTo(b.x + fx * 2.2, b.z + fz * 2.2), { t: 'enter' }, { t: 'work', b: b.id, secs: BREW.secs / sim.speedFactor(v), op: 'brew' }, { t: 'exit' }];
      b.status = 'Brewing';
      return true;
    }
    if ((s.stock.ale ?? 0) >= ENOUGH_ALE) { b.status = 'Enough ale in store'; return false; }
    if (s.stock.wheat - BREW.wheat * 2 >= wheatKeep(sim)) {
      const w = waitForCarter(sim, v, b, 'wheat');
      if (w) { v.plan = w; return true; }
      const st = sim.nearestStore(b.x, b.z);
      v.plan = [sim.walkB(st), INSIDE, { t: 'take', from: 'stock', want: { wheat: BREW.wheat * 2 } }, sim.walkB(b), { t: 'put', to: b.id }];
      b.status = 'Fetching wheat';
      return true;
    }
    b.status = 'Waiting for wheat (bread comes first)';
    return false;
  }
  if (v.job === 'taverner' && b.kind === 'tavern') {
    v.plan = [sim.walkB(b), { t: 'enter' }, { t: 'work', b: b.id, secs: 12, op: 'serve' }, { t: 'exit' }];
    b.status = (s.stock.ale ?? 0) >= 1 ? 'Open' : 'Open, but the casks are dry';
    return true;
  }
  return false;
}

export function tavernWork(sim: Sim, v: Villager, op: string, b: Building | undefined): boolean {
  if (!b) return false;
  if (op === 'brew') {
    if (b.inp.wheat < BREW.wheat) return true;
    b.inp.wheat -= BREW.wheat;
    sim.s.stock.ale = (sim.s.stock.ale ?? 0) + BREW.out;
    b.made += BREW.out; tally(sim.s, b, 'ale', BREW.out);
    if (!sim.s.flags.firstAle) { sim.s.flags.firstAle = true; sim.log(`${sim.fullName(v)} brews the town's first ale.`, true); }
    return true;
  }
  if (op === 'serve') return true; // keeping the tavern: the lights are on (lastWork)
  return false;
}

/** A brewing shed in the family's yard: a little wheat into ale. Returns the silver the store owes the family. */
export function yardBrew(sim: Sim): number {
  const s = sim.s;
  if (s.stock.wheat - YARD_BREW.wheat < wheatKeep(sim)) return 0;
  s.stock.wheat -= YARD_BREW.wheat;
  s.stock.ale = (s.stock.ale ?? 0) + YARD_BREW.out;
  tally(s, null, 'ale', YARD_BREW.out);
  return YARD_BREW.out * ALE_PRICE - YARD_BREW.wheat * (s.prices.wheat ?? 0.3);
}

const visited = new Map<number, number>();
/** At dusk, some adults drop in at the tavern on the way home for a cup of ale. */
export function eveningAle(sim: Sim, v: Villager, home: Building): boolean {
  const s = sim.s;
  if (v.age < LIFE.adult || (s.stock.ale ?? 0) < 1) return false;
  const dayT = (s.t % DAY_SECS) / DAY_SECS, day = Math.floor(s.t / DAY_SECS);
  if (dayT < WORK_END || dayT > WORK_END + 0.12 || visited.get(v.id) === day) return false;
  visited.set(v.id, day);
  if (sim.rand() > VISIT_CHANCE) return false;
  const open = taverns(sim).filter((b) => tavernOpen(sim, b));
  if (!open.length) return false;
  const b = open.reduce((a, x) => (Math.hypot(x.x - v.x, x.z - v.z) < Math.hypot(a.x - v.x, a.z - v.z) ? x : a));
  if (Math.hypot(b.x - v.x, b.z - v.z) > 90) return false;
  v.plan = [sim.walkB(b), { t: 'enter' }, { t: 'work', b: b.id, secs: 5 + sim.rand() * 4, op: 'drink' }, { t: 'exit' }, sim.walkB(home), { t: 'enter' }];
  return true;
}

/** A cup drunk: one ale from the store; the family pays (to the treasury, which keeps the tavern). */
export function drink(sim: Sim, v: Villager) {
  const s = sim.s;
  if ((s.stock.ale ?? 0) < 1) return;
  s.stock.ale! -= 1;
  const t = book(sim);
  t.served++; t.visits[v.id] = (t.visits[v.id] ?? 0) + 1;
  const f = s.families.find((x) => x.id === v.familyId);
  if (f && f.purse >= 0.5) {
    const price = ALE_PRICE * storeMult(sim);
    const paid = pay(sim, f, price, 'food');
    s.ledger.food = r1(s.ledger.food - paid); s.ledger.tavern = r1((s.ledger.tavern ?? 0) + paid);
    t.takings = r1(t.takings + paid);
  }
}
function storeMult(sim: Sim) { const p = sim.s.policies.prices; return p === 'cheap' ? 0.75 : p === 'dear' ? 1.33 : 1; }

/** Mood: a tavern with ale is somewhere to go; a regular gets more out of it. */
export function tavernMood(sim: Sim, v: Villager): number {
  const t = sim.s.tavern;
  if (!t || !taverns(sim).some((b) => tavernOpen(sim, b))) return 0;
  return (t.visits[v.id] ?? 0) >= 2 ? 5 : 2;
}

/** Unrest: in a calm town the tavern lets off steam; once the commons grumble, tavern talk spreads it. */
export function tavernUnrest(sim: Sim): [number, string] | null {
  const s = sim.s, t = s.tavern;
  if (!t || t.served < 3) return null;
  const level = s.unrest?.level ?? 0;
  return level >= 25 ? [3 + t.served / 40, 'tavern talk'] : [-3, ''];
}

/** End of season: the tavern's book closes (kept for the panel). */
export function tavernSeason(sim: Sim, notes: string[]) {
  const t = sim.s.tavern;
  if (!t) return;
  if (t.served >= 1) notes.push(`The tavern poured ${t.served} cups of ale (${Math.round(t.takings)} ◎).`);
  sim.s.tavernLast = { served: t.served, takings: t.takings, regulars: Object.values(t.visits).filter((n) => n >= 2).length };
  sim.s.tavern = { served: 0, takings: 0, visits: {} };
}

/** For the tavern's panel: what people grumble about (the commons' grievances), or what they talk of when content. */
export function tavernTalk(sim: Sim): string {
  const u = sim.s.unrest;
  if (u && u.level >= 25 && u.why.length) return `Grumbling over ${u.why.join(', ')}`;
  const fams: Family[] = sim.s.families;
  const rich = [...fams].sort((a, b) => b.purse - a.purse)[0];
  return rich ? `Talk of the harvest, the weather, and how the ${rich.name}s came by their silver` : 'Talk of the harvest and the weather';
}

/** For the UI: ale in store, the tavern's season so far and last, and the talk. */
export function tavernView(sim: Sim) {
  const s = sim.s;
  return { ale: Math.floor(s.stock.ale ?? 0), now: s.tavern?.served ?? 0, last: s.tavernLast ?? null, talk: tavernTalk(sim), keep: wheatKeep(sim), price: Math.round(ALE_PRICE * storeMult(sim) * 100) / 100 };
}

/** The taverner keeps the tavern through the evening, when the town comes in. */
export function eveningTavern(sim: Sim, v: Villager): boolean {
  if (v.job !== 'taverner' || v.sick > 0) return false;
  const dayT = (sim.s.t % DAY_SECS) / DAY_SECS;
  if (dayT < WORK_END - 0.02 || dayT > WORK_END + 0.14) return false;
  const b = sim.s.buildings.find((x) => x.id === v.jobB && x.kind === 'tavern' && x.built >= 1);
  if (!b) return false;
  // A long stint behind the bar, then out (and back in if the evening isn't over): never left inside at closing.
  v.plan = v.inside ? [{ t: 'exit' }] : [sim.walkB(b), { t: 'enter' }, { t: 'work', b: b.id, secs: 14, op: 'serve' }, { t: 'exit' }];
  return true;
}
