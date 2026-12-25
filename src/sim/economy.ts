// Money: wages, prices, what families buy, taxes, poor relief, market day, wealth (GAME_DESIGN 11.10.3).
// Owned by the economy workstream. sim.ts calls only the exported hooks below.
//
// Silver (◎) is conserved: it only moves between the treasury and family purses (and Eastmere, via trade.ts).
// Every payment goes through pay(), rounded to 0.1 ◎, and is booked in s.ledger from the treasury's side,
// so the ledger always adds up to the change in the treasury.
import { isBonded } from './captives';
import { propertySeason } from './property';
import { payYards } from './yards';
import { marketBuilt, marketDay, soldFine, soldVeg } from './market';
import { financeSeason } from './finance';
import { careSeason } from './care';
import type { Sim } from './sim';
import type { Family, Job, Ledger, PriceGood, Trade, Villager } from './types';
import { EAT, JOB_TRADE, LIFE, TRADE_NOUN, WINTER_WOOD_PER_HOUSE } from './data';

// ------------------------------------------------------------------ tuning (starting values; see GAME_DESIGN 11.10.3)
/** Base prices in silver. */
export const BASE_PRICE: Record<PriceGood, number> = {
  wheat: 0.2, flour: 0.3, veg: 1, wood: 0.5, ore: 0.5, charcoal: 0.5, iron: 3,
  bread0: 1, bread1: 2, bread2: 4, tool0: 8, tool1: 16, tool2: 30,
};
export const START_TREASURY = 200;
/** Starting purses by family id (Ashfords, master bakers, richest). Others / newcomers: START_PURSE_DEFAULT. */
const START_PURSE: Record<number, number> = { 1: 64, 2: 30, 3: 35, 4: 30, 5: 22 };
const START_PURSE_DEFAULT = 25;
/** Wage for a full season's work at skill 40 (a master at 80+ earns ~1.5×, a novice ~0.6×). */
/** Base wage a season, before skill and time worked. A skilled worker (skill 40) working a usual season takes home about 85% of this: low ≈ 11 (one adult), fair ≈ 16 (an adult and a child), generous ≈ 21 (an adult and two children). */
export const WAGE: Record<'low' | 'fair' | 'generous', number> = { low: 13, fair: 19, generous: 25 };
/** Seconds of work steps (v.workT) that count as a full season's work (a busy worker logs ~this much). */
export const FULL_WORK_SECS = 100;
/** Wage share of a full worker for an apprentice. */
export const APPRENTICE_SHARE = 1 / 3;
/** Skill used for jobs without a trade (diggers, burners, gravediggers). */
const PLAIN_SKILL = 40;
/** Jobs the treasury pays for (gardeners, children, envoys and traders earn nothing here). */
const PAID_JOBS: Job[] = ['baker', 'miller', 'farmer', 'woodcutter', 'builder', 'digger', 'burner', 'smelter', 'smith', 'gravedigger', 'healer', 'miner', 'brewer', 'taverner', 'soldier', 'quarrier']; // the priest lives on offerings (faith.ts)
const JOB_PLURAL: Partial<Record<Job, string>> = {
  baker: 'bakers', miller: 'millers', farmer: 'farmers', woodcutter: 'woodcutters', builder: 'builders', digger: 'ore diggers',
  burner: 'charcoal burners', smelter: 'smelters', smith: 'smiths', gravedigger: 'gravediggers', healer: 'healers', miner: 'silver miners', brewer: 'brewers', taverner: 'taverners', soldier: 'soldiers', quarrier: 'quarriers',
};
/** Poor relief: silver alms per member of a poor family, each season (the law's real cost). */
const ALMS_PER_HEAD = 1.5;
/** How hard paid workers work, by the wage law: underpaid workers go slow, well-paid ones work with a will. */
export const WAGE_PACE: Record<'low' | 'fair' | 'generous', number> = { low: 0.85, fair: 1, generous: 1.1 };
/** What the town store charges families, × the going price, by the prices law. */
export const PRICE_LAW: Record<'cheap' | 'fair' | 'dear', number> = { cheap: 0.75, fair: 1, dear: 1.35 };
/** Tithe on wealth: share of a family's silver above WEALTH_FREE a head, paid once a year. */
const WEALTH_SHARE = 0.1, WEALTH_FREE = 20;
/** Low wages: chance a year that a skilled worker (best trade 50+) leaves for Eastmere, where they'd be paid properly. */
const SKILLED_LEAVE = 0.15, SKILLED_AT = 50;
/** Without relief, a family may owe the store this much per member before it goes hungry. */
const DEBT_PER_HEAD = 6;
/** Hearth tax per household, once a year (end of spring). */
export const TAX: Record<'none' | 'low' | 'high' | 'wealth', number> = { none: 0, low: 5, high: 12, wealth: 0 };
/** Prices: how many seasons of eating the town wants in store; price = base × clamp(need ÷ stock, ½, 3), smoothed. */
const FOOD_NEED_SEASONS = 2, VEG_NEED_SEASONS = 1; // vegetables come in every season but spoil
const PRICE_MIN = 0.5, PRICE_MAX = 3, PRICE_SMOOTH = 0.5; // share of last season's price kept
/** Families keep this much silver per member before buying fine / masterwork bread instead of crude. */
const BREAD_RESERVE = [0, 4, 14];
/** Market day: families spend this share of their silver above COMFORT_ABOVE per member on comforts. */
const COMFORT_ABOVE = 15, COMFORT_SHARE = 0.1;
/** With a market: household goods a family buys each market day, per member, if it holds more than HOUSEHOLD_ABOVE a head. */
const HOUSEHOLD_PER_HEAD = 0.4, HOUSEHOLD_ABOVE = 3;
/** Wealth tiers: silver per member. */
export const TIER = { poor: 5, rich: 30 };
const MOOD = { rich: 4, poor: -6, unpaid: -10, noFood: -5 };
const BIRTH = { poor: 0.6, rich: 1.1 };
/** Seasons in a row of unpaid wages before strikes and emigration. */
const UNPAID_STRIKE = 2;
/** Share of a trade's unpaid workers who strike. */
const STRIKE_SHARE = 0.5;
/** Wages paid at less than this share count as an unpaid season. */
const UNPAID_BELOW = 0.9;
/** Share of families' comfort spending that buys goods from away (the silver leaves town). */
const IMPORT_SHARE = 0.5;
/** Market day keeps this share of next season's wage bill in the treasury. */
const MARKET_RESERVE = 1;

// ------------------------------------------------------------------ helpers
const r1 = (x: number) => Math.round(x * 10) / 10;
const emptyLedger = (): Ledger => ({ wages: 0, food: 0, firewood: 0, tools: 0, tax: 0, relief: 0, market: 0, trade: 0, mined: 0 });
const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const num = (s: Sim['s'], k: string) => (typeof s.flags[k] === 'number' ? (s.flags[k] as number) : 0);
const ids = (s: Sim['s'], k: string) => new Set(String(s.flags[k] ?? '').split(',').filter(Boolean).map(Number));
const setIds = (s: Sim['s'], k: string, set: Iterable<number>) => { s.flags[k] = [...set].join(','); };

/**
 * Moves silver between a family and the treasury. amount > 0: the family pays the treasury; < 0: the treasury pays the family.
 * Never more than the payer has. Returns what actually moved (signed like amount).
 */
export function pay(sim: Sim, f: Family, amount: number, line: keyof Ledger): number {
  const s = sim.s;
  let a = r1(amount);
  if (a > 0) a = Math.min(a, Math.max(0, r1(f.purse)));
  else a = -Math.min(-a, r1(s.treasury));
  if (!a) return 0;
  f.purse = r1(f.purse - a);
  s.treasury = r1(s.treasury + a);
  s.ledger[line] = r1((s.ledger[line] ?? 0) + a);
  if (a > 0) f.spent = r1(f.spent + a); else f.earned = r1(f.earned - a);
  return a;
}

/** The treasury gives food or firewood it sells to a family that can't pay (poor relief): booked both ways, cash-neutral. */
function relieve(sim: Sim, amount: number, line: keyof Ledger) {
  const a = r1(amount);
  if (!a) return;
  sim.s.ledger[line] = r1((sim.s.ledger[line] ?? 0) + a);
  sim.s.ledger.relief = r1(sim.s.ledger.relief - a);
}

/** A family gives silver to the town (feasts and gifts, power.ts). */
export function giveToTreasury(sim: Sim, f: Family, amount: number) {
  const a = Math.min(amount, Math.max(0, f.purse));
  f.purse = r1(f.purse - a); f.spent = r1(f.spent + a);
  sim.s.treasury = r1(sim.s.treasury + a);
  sim.s.ledger.gifts = r1((sim.s.ledger.gifts ?? 0) + a);
}

function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
function skillFor(v: Villager, job: Job) { const t: Trade | undefined = JOB_TRADE[job]; return t ? v.skills[t] : PLAIN_SKILL; }
const isPaid = (v: Villager) => !!v.job && PAID_JOBS.includes(v.job);
const apprentice = (sim: Sim, v: Villager) => v.masterId != null && !!sim.vById(v.masterId)?.alive;
/** Full-season wage for this worker at today's law. */
function fullWage(sim: Sim, v: Villager) {
  return WAGE[sim.s.policies.wages] * (0.8 + skillFor(v, v.job!) / 180) * (apprentice(sim, v) ? APPRENTICE_SHARE : 1); // novice 80%, skilled ~100%, master ~135%
}

// ------------------------------------------------------------------ new game
/** New game: treasury, family purses, prices. */
export function economyNewGame(sim: Sim) {
  const s = sim.s;
  s.treasury = START_TREASURY;
  s.prices = { ...BASE_PRICE };
  s.ledger = emptyLedger();
  s.unpaid = 0;
  for (const f of s.families) { f.purse = START_PURSE[f.id] ?? START_PURSE_DEFAULT; f.garden = 0; f.earned = 0; f.spent = 0; }
}

// ------------------------------------------------------------------ prices
/** Market prices from what's in store vs what the town needs. Called just before families buy food. */
function updatePrices(sim: Sim) {
  const s = sim.s, st = s.stock;
  const people = sim.present();
  const eat = people.reduce((n, v) => n + (v.age < LIFE.adult ? EAT.child : EAT.adult), 0);
  const houses = new Set(people.map((v) => v.homeId)).size;
  const workers = people.filter(isPaid).length;
  const need: Record<string, [number, number]> = { // [need, have]
    bread: [eat * (1 - EAT.vegShare) * FOOD_NEED_SEASONS, st.bread[0] + st.bread[1] + st.bread[2]],
    veg: [eat * EAT.vegShare * VEG_NEED_SEASONS, st.veg],
    wood: [houses * WINTER_WOOD_PER_HOUSE + 30, st.wood],
    wheat: [eat * 3, st.wheat],
    flour: [eat, st.flour],
    ore: [20, st.ore], charcoal: [20, st.charcoal], iron: [10, st.iron],
    tool: [Math.max(2, workers * 0.3), st.tools[0] + st.tools[1] + st.tools[2]],
  };
  const factor = (k: string) => { const [n, h] = need[k]; return Math.max(PRICE_MIN, Math.min(PRICE_MAX, n / Math.max(h, 0.1))); };
  for (const g of Object.keys(BASE_PRICE) as PriceGood[]) {
    const k = g.startsWith('bread') ? 'bread' : g.startsWith('tool') ? 'tool' : g;
    const target = BASE_PRICE[g] * factor(k);
    const p = (s.prices[g] ?? BASE_PRICE[g]) * PRICE_SMOOTH + target * (1 - PRICE_SMOOTH);
    s.prices[g] = Math.round(p * 100) / 100;
  }
}

// ------------------------------------------------------------------ eating
export interface EatResult { hungry: Set<number>; qualityPts: number; breadEaten: number; vegEaten: number; notes: string[] }

/** Start of the season's accounting (first hook at the end of a season): last season's ledger is cleared. */
function openBooks(sim: Sim) {
  const s = sim.s;
  // Trade and tools are booked during the season; keep what came in since the last close.
  const trade = r1(s.ledger.trade - num(s, 'ledgerTrade0'));
  const tools = r1(s.ledger.tools - num(s, 'ledgerTools0'));
  const mined = r1((s.ledger.mined ?? 0) - num(s, 'ledgerMined0'));
  const festival = r1((s.ledger.festival ?? 0) - num(s, 'ledgerFestival0'));
  s.ledger = { ...emptyLedger(), trade, tools, mined, festival };
  for (const f of s.families) {
    f.earned = 0;
    f.spent = num(s, `toolSpent${f.id}`);
    delete s.flags[`toolSpent${f.id}`];
  }
  s.flags.treasury0 = r1(s.treasury - trade - tools - festival); // treasury at the last close
}

/**
 * End of season: everyone eats. Families buy food from the store at market prices, paying the treasury.
 * The richest families (silver per member) buy first and choose finer bread; children eat before adults.
 * A family that can't pay is fed by poor relief (law) or goes hungry. Food is always limited by what's in store.
 * qualityPts: 0 per crude, 8 per fine, 15 per masterwork bread eaten (mood).
 */
export function eatSeason(sim: Sim, people: Villager[]): EatResult {
  const s = sim.s, st = s.stock;
  openBooks(sim);
  updatePrices(sim);
  const relief = s.policies.relief === 'yes';
  const mul = storePrice(sim);
  const price = [s.prices.bread0 * mul, s.prices.bread1 * mul, s.prices.bread2 * mul];
  const vegPrice = s.prices.veg * mul;
  let qualityPts = 0, breadEaten = 0, vegEaten = 0;
  const hungry = new Set<number>();
  const noFood = new Set<number>(), helped = new Map<number, number>(), credit = new Set<number>();

  const byFam = new Map<number, Villager[]>();
  for (const v of people) (byFam.get(v.familyId) ?? byFam.set(v.familyId, []).get(v.familyId)!).push(v);
  const fams = [...byFam.entries()].map(([id, vs]) => ({ f: s.families.find((x) => x.id === id), vs }))
    .sort((a, b) => (b.f ? b.f.purse / b.vs.length : 0) - (a.f ? a.f.purse / a.vs.length : 0));

  for (const { f, vs } of fams) {
    const n = vs.length;
    /** Buy up to qty of a good at a unit price; returns how much the family gets. */
    let lastPaid = 0;
    const buy = (qty: number, unit: number): number => {
      lastPaid = 0;
      if (qty <= 0) return 0;
      if (!f) return qty; // nobody to bill (shouldn't happen)
      const cost = qty * unit;
      if (f.purse >= cost - 0.05) { lastPaid = pay(sim, f, cost, 'food'); return qty; }
      const paid = pay(sim, f, Math.max(0, f.purse), 'food');
      lastPaid = paid;
      if (relief) { relieve(sim, cost - paid, 'food'); helped.set(f.id, (helped.get(f.id) ?? 0) + cost - paid); return qty; }
      // No relief: the store sells on credit, down to a limit; the debt is repaid from wages (the purse goes negative).
      const room = Math.max(0, f.purse + DEBT_PER_HEAD * n);
      if (room > 0.05) {
        const owe = r1(Math.min(cost - paid, room));
        f.purse = r1(f.purse - owe); s.treasury = r1(s.treasury + owe); s.ledger.food = r1(s.ledger.food + owe); f.spent = r1(f.spent + owe);
        credit.add(f.id);
        if (owe >= cost - paid - 0.05) return qty;
        noFood.add(f.id);
        return unit > 0 ? Math.min(qty, (paid + owe) / unit) : qty;
      }
      noFood.add(f.id);
      return unit > 0 ? Math.min(qty, paid / unit) : qty;
    };
    // Children first, then adults by age.
    for (const v of [...vs].sort((a, b) => a.age - b.age)) {
      let need = v.age < LIFE.adult ? EAT.child : EAT.adult;
      // Vegetables for variety, then bread (finest the family can afford while keeping a reserve), then more vegetables.
      const vg = buy(Math.min(need * EAT.vegShare, st.veg), vegPrice);
      soldVeg(sim, vg, lastPaid); // with a market, the growers are paid
      st.veg -= vg; need -= vg; vegEaten += vg;
      const order: number[] = [];
      for (let q = 2; q >= 0; q--) if (f && st.bread[q] >= 1 && f.purse - need * price[q] >= BREAD_RESERVE[q] * n) order.push(q);
      for (const q of [0, 1, 2]) if (!order.includes(q)) order.push(q); // fallback: cheapest first
      for (const q of order) {
        if (need <= 0.01) break;
        const want = Math.min(need, st.bread[q]);
        const got = buy(want, price[q]);
        if (q > 0) soldFine(sim, q === 1 ? 'bread1' : 'bread2', got, lastPaid, price[0] / price[q]); // the bakers' families take the premium
        st.bread[q] -= got; need -= got; breadEaten += got; qualityPts += got * [0, 8, 15][q];
        if (got < want - 0.01) break; // out of silver
      }
      if (need > 0.01) { const got = buy(Math.min(need, st.veg), vegPrice); soldVeg(sim, got, lastPaid); st.veg -= got; need -= got; vegEaten += got; }
      if (need > 0.01) hungry.add(v.id);
    }
  }
  setIds(s, 'noFood', noFood);
  const notes: string[] = [];
  const name = (id: number) => plural(s.families.find((x) => x.id === id)?.name ?? 'family');
  const poor = [...noFood].map(name);
  if (poor.length) notes.push(`The ${poor.slice(0, 2).join(' and the ')}${poor.length > 2 ? ` and ${poor.length - 2} more` : ''} couldn't afford enough food.`);
  const fed = [...helped.entries()].filter(([, x]) => x >= 0.5).sort((a, b) => b[1] - a[1]);
  if (credit.size) notes.push(`The ${[...credit].slice(0, 2).map(name).join(' and the ')}${credit.size > 2 ? ` and ${credit.size - 2} more` : ''} bought food on credit.`);
  if (fed.length) notes.push(`Poor relief fed the ${fed.slice(0, 2).map(([id]) => name(id)).join(' and the ')}${fed.length > 2 ? ` and ${fed.length - 2} more` : ''} (${Math.round(fed.reduce((a, [, x]) => a + x, 0))} ◎).`);
  return { hungry, qualityPts, breadEaten, vegEaten, notes };
}

// ------------------------------------------------------------------ the season's accounts
/**
 * End of season, after eating and before moods (and before seasonLearning resets workT): wages, firewood (winter),
 * hearth tax (winter), market day (families sell f.garden), unpaid wages, strikes, emigration, the summary line.
 */
export function economySeason(sim: Sim, winterWood: number) {
  const s = sim.s;
  const season = s.season % 4;
  const people = sim.present();
  const fam = (v: Villager) => s.families.find((f) => f.id === v.familyId);
  const notes: string[] = [];

  // Wages: by skill and by how much of the season they actually worked.
  const due: { v: Villager; w: number }[] = [];
  for (const v of people) {
    if (!isPaid(v) || v.workT <= 0 || isBonded(sim, v)) { v.wage = 0; continue; } // bonded captives work unpaid
    due.push({ v, w: fullWage(sim, v) * Math.min(1, v.workT / FULL_WORK_SECS) });
  }
  const bill = due.reduce((a, d) => a + d.w, 0);
  const share = bill > 0 ? Math.min(1, s.treasury / bill) : 1;
  const unpaidIds = new Set<number>();
  for (const { v, w } of due) {
    const f = fam(v);
    v.wage = f ? -pay(sim, f, -w * share, 'wages') : 0;
    if (share < UNPAID_BELOW) unpaidIds.add(v.id);
  }
  if (share < 0.99 && bill > 1) notes.push(`The treasury could pay only ${Math.round(share * 100)}% of the wages.`);
  if (share < UNPAID_BELOW && bill > 1) {
    s.unpaid++;
    s.stats.alert = true;
    if (s.unpaid === 1) sim.log('The treasury ran short: workers were paid only part of their wages.');
  } else {
    if (s.flags.strikeSeason === s.season && s.flags.strikeJob) sim.log(`The ${JOB_PLURAL[s.flags.strikeJob as Job] ?? 'workers'} are paid again and go back to work.`);
    s.unpaid = 0;
    delete s.flags.strikeJob;
  }
  setIds(s, 'unpaidIds', unpaidIds);

  // Firewood: every household pays for the wood its hearth burned this winter.
  if (season === 3 && winterWood > 0) {
    const houses = new Map<number, Family>();
    for (const v of people) { const f = fam(v); if (f && !houses.has(v.homeId)) houses.set(v.homeId, f); }
    const each = (winterWood / Math.max(1, houses.size)) * s.prices.wood * storePrice(sim);
    for (const f of houses.values()) {
      const paid = pay(sim, f, each, 'firewood');
      if (paid < each - 0.05 && s.policies.relief === 'yes') relieve(sim, each - paid, 'firewood');
    }
  }
  // Hearth tax, once a year at the end of spring (when the treasury starts paying farmers again): each household pays what it can.
  // Tithe on wealth instead: a tenth of what each family holds above the free amount.
  if (season === 0 && s.policies.tax === 'wealth') {
    const paidBy: string[] = [];
    let total = 0;
    for (const f of s.families) {
      const n = members(sim, f).length;
      const due = r1((f.purse - WEALTH_FREE * n) * WEALTH_SHARE);
      if (!n || due < 0.5) continue;
      total += pay(sim, f, due, 'tax');
      paidBy.push(plural(f.name));
    }
    if (total >= 0.5) notes.push(`The tithe on wealth brought in ${Math.round(total)} ◎ from the ${paidBy.slice(0, 2).join(' and the ')}${paidBy.length > 2 ? ` and ${paidBy.length - 2} more` : ''}.`);
  }
  const tax = TAX[s.policies.tax];
  if (season === 0 && tax > 0) {
    const short = new Set<string>();
    const homes = new Set<number>();
    for (const v of people) {
      const f = fam(v);
      if (!f || homes.has(v.homeId)) continue;
      homes.add(v.homeId);
      if (pay(sim, f, tax, 'tax') < tax - 0.05) short.add(plural(f.name));
    }
    if (short.size) notes.push(`The ${[...short].slice(0, 2).join(' and the ')} couldn't pay the hearth tax in full.`);
  }
  // Market day: the treasury buys each family's garden vegetables at the going price (piece rates),
  // but only with silver it can spare after next season's wages.
  const offered = s.families.reduce((a, f) => a + Math.max(0, f.garden) * s.prices.veg, 0);
  const budget = Math.max(0, s.treasury - wagesDue(sim) * MARKET_RESERVE);
  const part = offered > 0 ? Math.min(1, budget / offered) : 1;
  const market = marketBuilt(sim);
  if (!market) for (const f of s.families) if (f.garden > 0) pay(sim, f, -f.garden * s.prices.veg * part, 'market');
  // ...and families with silver to spare buy comforts at the stalls (ale, cloth, candles, a new pot): a share of what
  // they hold above COMFORT_ABOVE per member. The town's own stalls take part of it (to the treasury); the rest buys
  // goods brought in from away (salt, cloth, spice), and that silver leaves town. Only trade and the mine bring it back.
  const spendBy = new Map<number, number>();
  for (const f of s.families) {
    const n = members(sim, f).length;
    const spare = f.purse - COMFORT_ABOVE * n;
    // With a market, every family also buys a few household goods (pots, cloth, candles) when it can afford them.
    const household = market ? Math.min(HOUSEHOLD_PER_HEAD * n, Math.max(0, f.purse - HOUSEHOLD_ABOVE * n)) : 0;
    const comfort = spare > 1 ? spare * COMFORT_SHARE : 0;
    if (!n || household + comfort <= 0.05) continue;
    spendBy.set(f.id, household + comfort);
  }
  // With a market, families buy home wares at each other's stalls first; what's left buys goods from away as before.
  const yardPaid = payYards(sim, budget, notes);
  const rest = market ? marketDay(sim, spendBy, Math.max(0, budget - yardPaid), notes) : spendBy;
  for (const f of s.families) f.garden = 0;
  for (const [id, spend] of rest) {
    const f = s.families.find((x) => x.id === id);
    if (!f || spend <= 0.05) continue;
    pay(sim, f, spend * (1 - IMPORT_SHARE), 'market');
    const away = r1(Math.min(spend * IMPORT_SHARE, Math.max(0, f.purse)));
    f.purse = r1(f.purse - away); f.spent = r1(f.spent + away);
    s.flags.importsSeason = r1(num(s, 'importsSeason') + away);
  }
  if (!market && part < 0.95 && offered > 5) notes.push(part < 0.05 ? 'The treasury had no silver to spare on market day.' : `The treasury could buy only ${Math.round(part * 100)}% of the garden vegetables on market day.`);

  // A family line that has ended (nobody left in town, nobody who left with the silver): its silver passes to the town.
  for (const f of s.families) {
    if (f.purse <= 0 || people.some((v) => v.familyId === f.id)) continue;
    if (s.villagers.some((v) => v.familyId === f.id && v.alive && v.gone)) continue; // someone left town: it went with them
    const a = r1(f.purse);
    f.purse = 0;
    s.treasury = r1(s.treasury + a);
    s.ledger.tax = r1(s.ledger.tax + a);
    sim.log(`The last of the ${plural(f.name)} is gone. Their ${Math.round(a)} ◎ pass to the town.`);
  }

  // Low wages: once a year a skilled worker may leave for Eastmere, where their trade is paid properly.
  if (season === 2 && s.policies.wages === 'low') skilledLeave(sim, notes);

  // Two seasons unpaid: one trade downs tools, and maybe a poor family leaves with its silver.
  if (s.unpaid >= UNPAID_STRIKE) {
    // A strike lasts one season; the next can only come after a season back at work.
    if (num(s, 'strikeSeason') < s.season) {
      const count = new Map<Job, number>();
      for (const v of people) if (unpaidIds.has(v.id) && v.job && v.job !== 'healer' && !apprentice(sim, v)) count.set(v.job, (count.get(v.job) ?? 0) + 1);
      const job = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      if (job) {
        s.flags.strikeJob = job;
        s.flags.strikeSeason = s.season + 1; // the coming season
        // About half of them walk out (the angriest: the least paid), so work slows but doesn't stop.
        const angry = people.filter((v) => v.job === job && unpaidIds.has(v.id) && !apprentice(sim, v)).sort((a, b) => a.wage - b.wage);
        setIds(s, 'strikers', angry.slice(0, Math.ceil(angry.length * STRIKE_SHARE)).map((v) => v.id));
        sim.log(`The ${JOB_PLURAL[job]} refuse to work until they are paid.`, true);
        notes.push(`The ${JOB_PLURAL[job]} are on strike.`);
      }
    }
    maybeLeave(sim);
  }

  // Poor relief costs silver: alms to every poor family, on top of the food it was given.
  if (s.policies.relief === 'yes') {
    const given: string[] = [];
    let total = 0;
    for (const f of s.families) {
      const n = members(sim, f).length;
      if (!n || familyTier(sim, f) !== 'poor') continue;
      const a = -pay(sim, f, -ALMS_PER_HEAD * n, 'relief');
      if (a > 0) { total += a; given.push(plural(f.name)); }
    }
    if (total >= 0.5) notes.push(`Poor relief: ${Math.round(total)} ◎ in alms to the ${given.slice(0, 2).join(' and the ')}${given.length > 2 ? ` and ${given.length - 2} more` : ''}.`);
  }

  propertySeason(sim, notes); // rent; in autumn, house sales
  careSeason(sim, notes); // kin help families with no earner (before anyone borrows)
  financeSeason(sim, notes); // apprentice fees, loans

  // Close the books: the summary line, and where trade/tools stand so next season starts from zero.
  const L = s.ledger;
  const delta = r1(s.treasury - num(s, 'treasury0'));
  s.flags.lastDelta = delta;
  s.flags.lastLedger = JSON.stringify(L);
  // Keep the last year of closed seasons: the forecast reads each season of the year from its last showing, because
  // the treasury swings with the farming year (spring and summer pay everyone; autumn and winter sell the harvest).
  const hist = ledgerHist(s);
  hist.push({ q: season, d: delta, L });
  s.flags.ledgerHist = JSON.stringify(hist.slice(-4));
  s.flags.lastImports = num(s, 'importsSeason');
  s.flags.importsSeason = 0;
  const parts: string[] = [];
  const add = (label: string, x: number) => { if (Math.abs(x) >= 0.5) parts.push(`${label} ${x > 0 ? '+' : '−'}${Math.round(Math.abs(x))}`); };
  add('wages', L.wages);
  add('food & firewood', L.food + L.firewood);
  add('poor relief', L.relief);
  add('market day', L.market);
  add('taxes', L.tax);
  add('tools', L.tools);
  add('trade', L.trade);
  add('silver mined', L.mined);
  add('gifts', L.gifts ?? 0);
  add('rent', L.rent ?? 0);
  add('houses sold', L.houses ?? 0);
  add('festival', L.festival ?? 0);
  const change = Math.round(delta) === 0 ? 'unchanged' : `${delta > 0 ? '+' : '−'}${Math.round(Math.abs(delta))}`;
  s.stats.notes.push(`Treasury ${change}${parts.length ? ` (${parts.join(', ')})` : ''}.`);
  s.stats.notes.push(...notes.slice(0, 2));
  s.flags.ledgerTrade0 = L.trade;
  s.flags.ledgerTools0 = L.tools;
  s.flags.ledgerMined0 = L.mined;
  s.flags.ledgerFestival0 = L.festival ?? 0;
  if ((globalThis as { DEBUG_ECON?: boolean }).DEBUG_ECON) debugWork(sim, due);
}

/** Multiplier on what the town store charges families (prices law). */
export function storePrice(sim: Sim) { return PRICE_LAW[sim.s.policies.prices ?? 'fair']; }

/** How hard a worker works for their pay (wage law); only paid jobs. */
export function wagePace(sim: Sim, v: Villager) { return isPaid(v) ? WAGE_PACE[sim.s.policies.wages] : 1; }

/** Under low wages, at most one skilled worker a year leaves for Eastmere (with their spouse and young children). */
function skilledLeave(sim: Sim, notes: string[]) {
  const s = sim.s;
  const bren = sim.bren(), app = sim.apprentice();
  const inCard = new Set(s.cards.flatMap((c) => c.people ?? []));
  const best = (v: Villager) => Math.max(...(Object.keys(v.skills) as Trade[]).map((t) => v.skills[t]));
  const cands = sim.present().filter((v) => v.age >= 18 && v.age <= 50 && best(v) >= SKILLED_AT && v !== bren && v !== app && !inCard.has(v.id)
    && v.job !== 'envoy' && v.job !== 'trader' && v.familyId !== s.power?.rulerId && v.familyId !== 1 && (!bren || v.masterId !== bren.id));
  if (!cands.length || sim.rand() > SKILLED_LEAVE * Math.min(3, cands.length)) return;
  const v = cands[Math.floor(sim.rand() * cands.length)];
  const t = (Object.keys(v.skills) as Trade[]).sort((a, b) => v.skills[b] - v.skills[a])[0];
  const spouse = sim.vById(v.spouseId ?? null);
  const going = [v, ...(spouse && !spouse.gone && spouse.alive ? [spouse] : []),
    ...sim.present().filter((c) => c.age < 16 && c.parents?.includes(v.id))];
  for (const a of sim.present()) if (going.some((g) => a.masterId === g.id)) a.masterId = null;
  for (const g of going) sim.sendAway(g);
  const text = `${sim.fullName(v)} leaves for Eastmere, where a ${TRADE_NOUN[t]} is paid properly${going.length > 1 ? `, taking ${going.length - 1} of the family along` : ''}.`;
  sim.log(text, true); notes.push(text);
  sim.assignJobs();
}

/** At most one poor family a year leaves town with its silver after wages go unpaid. Never anyone Bren's story needs. */
function maybeLeave(sim: Sim) {
  const s = sim.s;
  if (num(s, 'leftYear') === sim.year || sim.rand() > 0.5) return;
  const bren = sim.bren(), app = sim.apprentice();
  const inCard = new Set(s.cards.flatMap((c) => c.people ?? []));
  const cands = s.families.filter((f) => {
    const vs = members(sim, f);
    if (!vs.length || f.id === 1 || familyTier(sim, f) !== 'poor') return false;
    return !vs.some((v) => v === bren || v === app || inCard.has(v.id) || v.job === 'envoy' || v.job === 'trader' || (bren && v.masterId === bren.id));
  });
  const f = cands.sort((a, b) => members(sim, a).length - members(sim, b).length)[0];
  if (!f) return;
  s.flags.leftYear = sim.year;
  const vs = members(sim, f);
  if (vs[0]) sim.moment({ x: vs[0].x, z: vs[0].z }, `The ${plural(f.name)} leave town`, 'sad', 'sad');
  for (const v of vs) sim.sendAway(v);
  sim.log(`Tired of unpaid wages, the ${plural(f.name)} pack up and leave town, taking their ${Math.round(f.purse)} ◎ with them.`, true);
  s.stats.notes.push(`The ${plural(f.name)} left town.`);
  s.flags.leftSilver = r1(num(s, 'leftSilver') + f.purse);
  f.purse = 0; // the silver leaves with them
}

function debugWork(sim: Sim, due: { v: Villager; w: number }[]) {
  const by: Record<string, number[]> = {};
  for (const { v } of due) (by[v.job!] ??= []).push(Math.round(v.workT));
  // eslint-disable-next-line no-console
  console.log('  workT', sim.s.season % 4, JSON.stringify(by));
}

// ------------------------------------------------------------------ effects of wealth
/** Wealth tier: silver per member. */
export function familyTier(sim: Sim, f: Family): 'poor' | 'comfortable' | 'rich' {
  const n = members(sim, f).length;
  if (!n) return 'comfortable';
  const per = f.purse / n;
  return per < TIER.poor ? 'poor' : per > TIER.rich ? 'rich' : 'comfortable';
}

/** Mood from money for one villager this season (hunger itself is counted by sim.ts). */
export function economyMood(sim: Sim, v: Villager): number {
  const s = sim.s;
  const f = s.families.find((x) => x.id === v.familyId);
  let m = 0;
  if (f) { const t = familyTier(sim, f); m += t === 'rich' ? MOOD.rich : t === 'poor' ? MOOD.poor : 0; }
  if (ids(s, 'unpaidIds').has(v.id)) m += MOOD.unpaid;
  if (ids(s, 'noFood').has(v.familyId)) m += MOOD.noFood;
  return m;
}

/** Birth chance multiplier (poor families have fewer children). */
export function birthFactor(sim: Sim, mother: Villager): number {
  const f = sim.s.families.find((x) => x.id === mother.familyId);
  if (!f) return 1;
  const t = familyTier(sim, f);
  return t === 'poor' ? BIRTH.poor : t === 'rich' ? BIRTH.rich : 1;
}

/** True if this worker refuses to work: their trade is on strike after two seasons of unpaid wages. They stay home. */
export function striking(sim: Sim, v: Villager): boolean {
  const s = sim.s;
  return s.flags.strikeSeason === s.season && v.job === s.flags.strikeJob && ids(s, 'strikers').has(v.id);
}

/** A worker took a spare tool from the store (q = quality): their family pays; the treasury covers what they can't. */
export function onToolTaken(sim: Sim, v: Villager, q: 0 | 1 | 2) {
  const s = sim.s;
  const f = s.families.find((x) => x.id === v.familyId);
  if (!f) return;
  const price = s.prices[(['tool0', 'tool1', 'tool2'] as const)[q]] * storePrice(sim);
  const before = f.spent;
  const paid = pay(sim, f, price, 'tools');
  if (q > 0) soldFine(sim, q === 1 ? 'tool1' : 'tool2', 1, paid, s.prices.tool0 / s.prices[(['tool0', 'tool1', 'tool2'] as const)[q]]);
  // f.spent is reset when the season's books open; carry this season's tool spending over to then.
  f.spent = before;
  s.flags[`toolSpent${f.id}`] = r1(num(s, `toolSpent${f.id}`) + paid);
  if (paid < price - 0.05 && s.flags.toolHelpSeason !== s.season) {
    s.flags.toolHelpSeason = s.season;
    s.stats.notes.push(`The ${plural(f.name)} couldn't pay for a tool; the town covered it.`);
  }
}

/** Next season's wage bill at today's staffing and wage law (top bar turns red when the treasury can't cover it). */
/** The Money tab: the treasury's last season, where the town's silver is, and what left town. */
export function moneyView(sim: Sim) {
  const s = sim.s;
  const held = { poor: [0, 0], comfortable: [0, 0], rich: [0, 0] } as Record<'poor' | 'comfortable' | 'rich', [number, number]>;
  for (const f of s.families) {
    if (!members(sim, f).length) continue;
    const t = familyTier(sim, f);
    held[t][0]++; held[t][1] = r1(held[t][1] + Math.max(0, f.purse));
  }
  let last: Partial<Ledger> = {};
  try { last = JSON.parse(String(s.flags.lastLedger ?? '{}')); } catch { /* none yet */ }
  const delta = num(s, 'lastDelta');
  return {
    delta, lasts: delta < -0.5 ? Math.floor(s.treasury / -delta) : null, last,
    held, imports: num(s, 'lastImports'), leftSilver: num(s, 'leftSilver'),
  };
}

type Closed = { q: number; d: number; L: Ledger };
function ledgerHist(s: Sim['s']): Closed[] {
  try { const h = JSON.parse(String(s.flags.ledgerHist ?? '[]')); return Array.isArray(h) ? h : []; } catch { return []; }
}
export interface YearForecast {
  /** The next four seasons, from the one now running: season of the year (0 spring), change, balance after it. */
  seasons: { q: number; d: number; bal: number }[];
  low: number; lowQ: number; net: number;
  /** How many of the four come from a real season last year (the rest repeat the latest). */
  known: number;
  /** ◎ a year each law option would add (+) or cost (−) against the law in force, from last year's books. */
  whatIf: Partial<Record<'wages' | 'prices' | 'tax', Record<string, number>>>;
}
/** The year ahead, from last year's books: where the treasury will stand at each season's end, and its low point. */
export function forecastYear(sim: Sim): YearForecast | null {
  const s = sim.s, hist = ledgerHist(s);
  if (!hist.length) return null;
  const q0 = s.season % 4;
  const latest = hist[hist.length - 1];
  let bal = s.treasury, low = Infinity, lowQ = q0, net = 0, known = 0;
  const seasons: YearForecast['seasons'] = [];
  for (let i = 0; i < 4; i++) {
    const q = (q0 + i) % 4;
    const h = [...hist].reverse().find((x) => x.q === q);
    if (h) known++;
    const d = Math.round((h ?? latest).d);
    bal += d; net += d;
    seasons.push({ q, d, bal: Math.round(bal) });
    if (bal < low) { low = bal; lowQ = q; }
  }
  // Law what-ifs, from the last up-to-four seasons' books (scaled to a year).
  const yr = 4 / hist.length;
  const sum = (f: (L: Ledger) => number) => hist.reduce((a, h) => a + f(h.L), 0) * yr;
  const wages = sum((L) => L.wages), sales = sum((L) => L.food + L.firewood);
  const p = s.policies;
  const households = new Set(sim.present().filter((v) => v.familyId != null).map((v) => v.homeId)).size;
  const whatIf: YearForecast['whatIf'] = {
    wages: Object.fromEntries(Object.keys(WAGE).map((k) => [k, Math.round(wages * (WAGE[k as keyof typeof WAGE] / WAGE[p.wages] - 1))])),
    prices: Object.fromEntries(Object.keys(PRICE_LAW).map((k) => [k, Math.round(sales * (PRICE_LAW[k as keyof typeof PRICE_LAW] / PRICE_LAW[p.prices ?? 'fair'] - 1))])),
  };
  if (p.tax !== 'wealth') whatIf.tax = Object.fromEntries((['none', 'low', 'high'] as const).map((k) => [k, Math.round(households * (TAX[k] - TAX[p.tax]))]));
  return { seasons, low: Math.round(low), lowQ, net: Math.round(net), known, whatIf };
}

export function wagesDue(sim: Sim): number {
  let n = 0;
  for (const v of sim.present()) if (isPaid(v) && !isBonded(sim, v)) n += fullWage(sim, v);
  return Math.round(n * EXPECTED_SHARE);
}
/** Typical share of a full season a worker logs (walking and carrying take the rest). */
const EXPECTED_SHARE = 0.85;
