// Backyards (GAME_DESIGN 11.9.1). Every house keeps its kitchen garden; beside it the family keeps one backyard of
// its own, chosen by its trade: a hen-and-pig pen, a home oven, a cottage forge, a brewing shed, an herb plot, a
// joiner's bench, a woodpile. The family's gardeners (the old, and adults without a job) work it. Small output, about
// a third of a player building, at the family's own skill: a master smith's cottage forge makes masterwork tools.
// Real goods go into the town store (and the store pays the family about a third of the plain price at the season's end); fine
// goods are sold by the family at its market stall like any other (market.ts); every yard also makes home wares.
import type { Sim } from './sim';
import type { Building, Family, Trade, Villager } from './types';
import { BAKE, DAY_SECS, WORK_END, front } from './data';
import { FORGE } from './industry';
import { noteMade } from './market';
import { tally } from './production';
import { yardBrew } from './tavern';

export type Yard = 'garden' | 'pen' | 'oven' | 'forge' | 'brew' | 'herbs' | 'joinery' | 'woodpile';
export const YARD_LABEL: Record<Yard, string> = {
  garden: 'a bigger vegetable garden', pen: 'a pen of hens and a pig', oven: 'a home oven', forge: 'a cottage forge',
  brew: 'a brewing shed', herbs: 'an herb plot', joinery: "a joiner's bench", woodpile: 'a chopping block and woodpile',
};
const BY_TRADE: Partial<Record<Trade, Yard>> = {
  farming: 'pen', baking: 'oven', smithing: 'forge', milling: 'brew', healing: 'herbs', building: 'joinery', woodcutting: 'woodpile',
};
/** What a yard makes per garden job (6 s of work). */
export const YARD = {
  gardenVeg: 0.12, // extra vegetables on top of the kitchen garden's
  penVeg: 0.3, // eggs, milk and cheese (eaten like vegetables)
  ovenFlour: 1, // a home oven bakes a small batch: flour → bread at BAKE's rate, no firewood of its own (the hearth)
  forgeStep: 0.25, // a cottage forge makes a tool every four jobs, from FORGE.iron iron
  woodpile: 0.4,
  waresBonus: 0.6, // brewing shed, herb plot and joiner's bench: home wares × (1 + this)
};
/** Share of the plain price the store pays a family for the real goods its yard puts into the store. */
export const HOME_PAY = 0.35;

const r1 = (x: number) => Math.round(x * 10) / 10;

/** The yard a family keeps: by the trade most of its adults are skilled in (the family's trade if none). */
export function yardFor(sim: Sim, f: Family): Yard {
  const vs = sim.s.villagers.filter((v) => v.alive && !v.gone && v.familyId === f.id && v.age >= 14);
  const sum: Partial<Record<Trade, number>> = {};
  for (const v of vs) for (const [t, x] of Object.entries(v.skills) as [Trade, number][]) sum[t] = (sum[t] ?? 0) + x;
  const best = (Object.entries(sum) as [Trade, number][]).sort((a, b) => b[1] - a[1])[0];
  const t = best && best[1] >= 30 ? best[0] : (f.trade as unknown as Trade);
  return BY_TRADE[t] ?? 'garden';
}

/** Each season (and when a family moves in), houses take up the yard of the family who live there. */
export function updateYards(sim: Sim) {
  for (const b of sim.s.buildings) {
    if (b.kind !== 'house') continue;
    const f = b.familyId != null ? sim.s.families.find((x) => x.id === b.familyId) : undefined;
    const y = f ? yardFor(sim, f) : undefined;
    if (b.yard !== y) b.yard = y;
  }
}

function owe(sim: Sim, f: Family, silver: number) {
  const h = (sim.s.homeOwed ??= {});
  h[f.id] = r1((h[f.id] ?? 0) + silver);
}

/** A garden job at home: the kitchen garden (sim.ts) and then the family's yard. Returns the home-wares multiplier. */
export function workYard(sim: Sim, v: Villager, home: Building): number {
  const s = sim.s, f = s.families.find((x) => x.id === v.familyId);
  if (!f) return 1;
  const y = (home.yard ?? 'garden') as Yard;
  switch (y) {
    case 'garden': case 'pen': {
      const n = y === 'garden' ? YARD.gardenVeg : YARD.penVeg;
      s.stock.veg += n; f.garden += n; tally(s, null, 'veg', n);
      return 1;
    }
    case 'oven': {
      if (s.stock.flour < YARD.ovenFlour) return 1;
      s.stock.flour -= YARD.ovenFlour;
      const out = (YARD.ovenFlour * BAKE.out) / BAKE.flour, q = sim.qualityOf(v.skills.baking);
      s.stock.bread[q] += out; s.stats.baked[q] += out; s.totals.baked[q] += out; tally(s, null, 'bread', out);
      if (q > 0) noteMade(sim, v, q === 1 ? 'bread1' : 'bread2', out);
      owe(sim, f, out * (s.prices.bread0 ?? 1) * HOME_PAY - YARD.ovenFlour * (s.prices.flour ?? 0.5) * HOME_PAY);
      return 1;
    }
    case 'forge': {
      const hf = (s.forgeWork ??= {});
      if (s.stock.iron < FORGE.iron) return 1;
      hf[f.id] = (hf[f.id] ?? 0) + YARD.forgeStep;
      if (hf[f.id] < 1) return 1;
      hf[f.id] -= 1; s.stock.iron -= FORGE.iron;
      const q = sim.qualityOf(v.skills.smithing);
      s.stock.tools[q] += 1; tally(s, null, 'tools', 1);
      if (q > 0) noteMade(sim, v, q === 1 ? 'tool1' : 'tool2', 1);
      owe(sim, f, ((s.prices.tool0 ?? 4) - FORGE.iron * (s.prices.iron ?? 1)) * HOME_PAY);
      if (!s.flags[`yardForge${f.id}`]) { s.flags[`yardForge${f.id}`] = true; sim.log(`${sim.fullName(v)} makes a tool at the ${f.name} cottage forge.`); }
      return 1;
    }
    case 'woodpile':
      s.stock.wood += YARD.woodpile; tally(s, null, 'wood', YARD.woodpile);
      owe(sim, f, YARD.woodpile * (s.prices.wood ?? 0.5) * HOME_PAY);
      return 1;
    case 'brew': {
      const owed = yardBrew(sim); // a little of the town's wheat into ale, if bread can spare it
      if (owed > 0) owe(sim, f, owed * HOME_PAY);
      return 1 + YARD.waresBonus;
    }
    default:
      return 1 + YARD.waresBonus; // herbs, joinery: more and better home wares
  }
}

/** The season's end: the store pays families for what their yards put into it (from silver it can spare). */
export function payYards(sim: Sim, budget: number, notes: string[]) {
  const s = sim.s, h = s.homeOwed ?? {};
  const total = Object.values(h).reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0.05) { s.homeOwed = {}; return 0; }
  const part = Math.min(1, budget / total);
  let paid = 0;
  for (const [id, owed] of Object.entries(h)) {
    const f = s.families.find((x) => x.id === Number(id));
    const a = r1(Math.min(Math.max(0, owed) * part, s.treasury));
    if (!f || a <= 0) continue;
    f.purse = r1(f.purse + a); f.earned = r1(f.earned + a); s.treasury = r1(s.treasury - a);
    s.ledger.market = r1(s.ledger.market - a); paid += a;
  }
  if (paid >= 1) notes.push(`The store paid families ${Math.round(paid)} ◎ for bread, tools and firewood from their yards.`);
  s.homeOwed = {};
  return paid;
}

/** Who has done their evening chore today (not saved: at worst someone does a second one after loading). */
const choreDay = new Map<number, number>();
/** At dusk, an adult coming home does one job in the family's yard before going in (the yard's daily work). */
export function eveningChore(sim: Sim, v: Villager, home: Building): boolean {
  if (home.kind !== 'house' || !home.yard || v.age < 14 || v.job === 'child') return false;
  const dayT = (sim.s.t % DAY_SECS) / DAY_SECS, day = Math.floor(sim.s.t / DAY_SECS);
  if (dayT < WORK_END || dayT > WORK_END + 0.07 || choreDay.get(v.id) === day) return false;
  choreDay.set(v.id, day);
  const [fx, fz] = front(home.rot), bx = -fx, bz = -fz; // behind the house
  const gx = home.x + bx * 2.3 + (sim.rand() - 0.5) * 2.5, gz = home.z + bz * 2.3 + (sim.rand() - 0.5) * 2.5;
  v.plan = [sim.walkTo(gx, gz), { t: 'work', b: home.id, secs: 6, op: 'garden' }, sim.walkB(home), { t: 'enter' }];
  return true;
}
