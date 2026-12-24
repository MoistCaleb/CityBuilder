// Market day (GAME_DESIGN 11.10, "Market day and stalls"). Once the town has a market, families sell to each other
// at their own stalls on the last day of each season, instead of the treasury buying their garden produce:
//  - garden vegetables: families buy their vegetables from the families who grew them;
//  - fine and masterwork bread, and good and masterwork tools: what a buyer pays above the plain price goes to the
//    families of the bakers and smiths who made them (a master's skill becomes the family's wealth);
//  - home wares (cakes and ale, baskets, salves, nails…): made at home by the family's spare hands in their trade,
//    sold to families with silver to spare, at a price set by how many stalls offer them against how much is spent.
// The town takes a toll on every stall sale (Market toll law). Goods stay in the shared store, carried on foot as
// ever: the market only decides who pays whom. Without a market, the old market day stands: the treasury buys the
// garden vegetables.
import type { Sim } from './sim';
import type { Family, Ledger, MarketReport, Trade, Villager } from './types';
import { DAYS_PER_SEASON, DAY_SECS, SEASON_SECS } from './data';
import { spread } from './trade';

/** Share of every stall sale the town takes, by the Market toll law. */
export const TOLL: Record<'none' | 'low' | 'high', number> = { none: 0, low: 0.1, high: 0.25 };
/** Home wares made per garden job, × (0.5 + the gardener's best craft skill / 100). */
export const WARES_PER_JOB = 0.09;
/** Base price of a ware; the market price moves between ½× and 2½× with what's spent against what's offered. */
const WARE_BASE = 1, WARE_MIN = 0.5, WARE_MAX = 2.5;
/** Unsold wares keep this share to the next market (the rest is eaten, worn or given away). */
const WARES_KEEP = 0.5;
/** Makers' share of what a buyer pays above the plain price: the oven, forge, flour and iron are the town's. */
export const MAKER_SHARE = 0.4;
/** Silver each Eastmere trader brings to spend at the market. */
export const TRADER_PURSE = 10;
/** Unsold garden vegetables: the store buys them at this share of the going price, from silver it can spare. */
const LEFTOVER_PRICE = 0.5;

/** What each trade's family makes at home and sells as wares. */
export const WARES_OF: Record<Trade | 'none', string> = {
  baking: 'cakes and ale', milling: 'malt and meal', farming: 'eggs and cheese', woodcutting: 'baskets and kindling', building: 'stools and pails',
  smithing: 'nails and knives', healing: 'salves and simples', mining: 'whetstones', none: 'spun wool',
} as Record<Trade | 'none', string>;

const r1 = (x: number) => Math.round(x * 10) / 10;
type Made = 'bread1' | 'bread2' | 'tool1' | 'tool2';

export function marketBuilt(sim: Sim) { return sim.s.buildings.some((b) => b.kind === 'market' && b.built >= 1); }
export function toll(sim: Sim) { return TOLL[sim.s.policies.toll ?? 'low']; }
function state(sim: Sim) {
  return (sim.s.market ??= { made: {}, wares: {}, sold: {} });
}

/** Market day: the last day of each season, in working hours, once there is a market. */
export function isMarketDay(sim: Sim) {
  const t = sim.s.t % SEASON_SECS;
  return marketBuilt(sim) && t >= (DAYS_PER_SEASON - 1) * DAY_SECS && sim.isWorkHours();
}

/** Someone made a fine thing: their family will sell it at their stall. */
export function noteMade(sim: Sim, v: Villager, what: Made, n: number) {
  const m = state(sim).made;
  (m[what] ??= {})[v.familyId] = (m[what]![v.familyId] ?? 0) + n;
}

/** A garden job: vegetables (as ever) and, from the gardener's craft, home wares. */
export function noteGarden(sim: Sim, v: Villager, mult = 1) {
  const best = Math.max(0, ...Object.values(v.skills));
  const w = state(sim).wares;
  w[v.familyId] = Math.min(12, (w[v.familyId] ?? 0) + WARES_PER_JOB * mult * (0.5 + best / 100)); // a family can store only so much
}

/** The ware a family's stall sells: from its best maker's trade. */
export function wareOf(sim: Sim, f: Family) {
  const vs = sim.present().filter((v) => v.familyId === f.id);
  let best: Trade | 'none' = 'none', at = 15;
  for (const v of vs) for (const [t, x] of Object.entries(v.skills) as [Trade, number][]) if (x > at && WARES_OF[t]) { at = x; best = t; }
  return WARES_OF[best];
}

/**
 * Silver from the treasury to the families who sold a thing: `paid` is what the buyer paid the store for it (already
 * booked as the store's), `units` how many. Sellers are paid in turn from the pool, less the toll; returns what went out.
 */
function payMakers(sim: Sim, pool: Record<number, number> | undefined, units: number, paid: number, line: keyof Ledger, kind: string) {
  if (!pool || units <= 0 || paid <= 0) return 0;
  const s = sim.s, keep = 1 - toll(sim), unit = paid / units;
  const sold = state(sim).sold;
  let left = units, out = 0;
  const total = Object.values(pool).reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  for (const [id, have] of Object.entries(pool)) {
    if (left <= 0) break;
    const n = Math.min(have, units * (have / total), left);
    if (n <= 0) continue;
    const f = s.families.find((x) => x.id === Number(id));
    if (!f) continue;
    const a = r1(Math.min(n * unit * keep, s.treasury));
    pool[Number(id)] = have - n; left -= n;
    state(sim).tollFood = r1((state(sim).tollFood ?? 0) + n * unit * (1 - keep));
    if (a <= 0) continue;
    f.purse = r1(f.purse + a); f.earned = r1(f.earned + a);
    s.treasury = r1(s.treasury - a);
    s.ledger[line] = r1((s.ledger[line] ?? 0) - a);
    out += a;
    const rec = (sold[f.id] ??= { take: 0, goods: {} });
    rec.take = r1(rec.take + a); rec.goods[kind] = r1((rec.goods[kind] ?? 0) + n);
  }
  return out;
}

/** In eatSeason: a family bought vegetables (paying the store); with a market, the growers are paid instead. */
export function soldVeg(sim: Sim, units: number, paid: number) {
  if (!marketBuilt(sim)) return;
  const pool: Record<number, number> = (state(sim).veg ??= Object.fromEntries(sim.s.families.filter((f) => f.garden > 0).map((f) => [f.id, f.garden])));
  payMakers(sim, pool, units, paid, 'market', 'vegetables');
}

/** In eatSeason / onToolTaken: a fine thing was bought; what the buyer paid above the plain price goes to its makers. */
export function soldFine(sim: Sim, what: Made, units: number, paid: number, plainShare: number) {
  if (!marketBuilt(sim)) return;
  const premium = paid * Math.max(0, 1 - plainShare) * MAKER_SHARE;
  payMakers(sim, state(sim).made[what], units, premium, what.startsWith('tool') ? 'tools' : 'market', what.startsWith('bread') ? 'fine bread' : 'good tools');
}

/**
 * Market day, in economySeason (after eating): the garden vegetables nobody bought go to the store cheaply; families
 * with silver to spare buy home wares at the stalls (the rest of what they'd spend buys goods from away). Returns the
 * silver still to be spent on goods from away per family (the caller books it as before), and the day's report.
 */
export function marketDay(sim: Sim, spend: Map<number, number>, budget: number, notes: string[]): Map<number, number> {
  const s = sim.s, m = state(sim), keep = 1 - toll(sim);
  const pool = m.veg ?? Object.fromEntries(s.families.filter((f) => f.garden > 0).map((f) => [f.id, f.garden]));
  // Traders from Eastmere, if they came today: they buy what's left on the stalls with silver from outside.
  const mk = s.buildings.find((b) => b.kind === 'market' && b.built >= 1);
  const traders = mk?.traders ?? 0, sellM = spread(s.east.opinion)[1];
  let tPurse = traders * TRADER_PURSE, tBought = 0, tTolled = 0;
  const outside = (pl: Record<number, number>, n: number, unit: number, kind: string) => {
    const total = Object.values(pl).reduce((a, b) => a + Math.max(0, b), 0);
    if (total <= 0 || n <= 0) return;
    for (const [id, have] of Object.entries(pl)) {
      const f = s.families.find((x) => x.id === Number(id));
      const k = n * (Math.max(0, have) / total);
      pl[Number(id)] = Math.max(0, have - k);
      if (!f || k <= 0) continue;
      const gross = k * unit, net = r1(gross * keep);
      tTolled += gross - net; tBought += gross;
      f.purse = r1(f.purse + net); f.earned = r1(f.earned + net);
      const rec = (m.sold[f.id] ??= { take: 0, goods: {} });
      rec.take = r1(rec.take + net); rec.goods[kind] = r1((rec.goods[kind] ?? 0) + k);
    }
  };
  if (traders > 0) { // vegetables first: they carry them home (out of the store)
    const left = Object.values(pool).reduce((a, b) => a + b, 0), unit = s.prices.veg * sellM;
    const keepVeg = sim.present().length * (s.season % 4 === 2 ? 5 : 2); // the town eats first, more so with winter coming
    const n = Math.min(left, Math.max(0, s.stock.veg - keepVeg), tPurse * 0.4 / Math.max(unit, 0.01));
    if (n >= 1) { outside(pool, n, unit, 'vegetables'); s.stock.veg = Math.max(0, s.stock.veg - n); tPurse -= n * unit; }
  }
  // Leftover vegetables: the store buys them at half the going price, if it can spare the silver.
  const leftover = Object.values(pool).reduce((a, b) => a + b, 0);
  let storeBought = 0;
  const vp = s.prices.veg * LEFTOVER_PRICE, part = leftover > 0 ? Math.min(1, budget / (leftover * vp)) : 0;
  for (const [id, n] of Object.entries(pool)) {
    const f = s.families.find((x) => x.id === Number(id));
    if (!f || n <= 0) continue;
    const a = r1(Math.min(n * vp * part, s.treasury));
    if (a <= 0) continue;
    f.purse = r1(f.purse + a); f.earned = r1(f.earned + a); s.treasury = r1(s.treasury - a); s.ledger.market = r1(s.ledger.market - a);
    storeBought += a;
  }
  // Home wares: what's on the stalls against what families want to spend.
  const wares = m.wares;
  const offered = Object.values(wares).reduce((a, b) => a + b, 0);
  const want = [...spend.values()].reduce((a, b) => a + b, 0);
  const tWant = traders > 0 && offered > 0.5 ? tPurse : 0; // the traders bid for wares alongside the town
  const price = offered > 0.5 ? Math.max(WARE_MIN, Math.min(WARE_MAX, (WARE_BASE * (want + tWant)) / offered)) : WARE_BASE;
  const units = Math.min(offered, (want + tWant) / price), localShare = want + tWant > 0 ? (units * price) / (want + tWant) : 0;
  const away = new Map<number, number>();
  let turnover = 0, tolled = 0;
  for (const [id, sp] of spend) {
    const f = s.families.find((x) => x.id === id);
    if (!f) continue;
    const local = r1(Math.min(sp * localShare, Math.max(0, f.purse)));
    if (local > 0) { f.purse = r1(f.purse - local); f.spent = r1(f.spent + local); turnover += local; }
    away.set(id, sp - local);
  }
  // What the traders paid for wares is silver from outside.
  const tWares = r1(tWant * localShare);
  if (tWares > 0) { turnover += tWares; tBought += tWares; tPurse -= tWares; }
  // The silver paid at the stalls goes to the families who made the wares, less the toll (to the treasury).
  if (turnover > 0 && offered > 0) {
    const sellers = Object.entries(wares).filter(([, n]) => n > 0);
    for (const [id, n] of sellers) {
      const f = s.families.find((x) => x.id === Number(id));
      const gross = turnover * (n / offered);
      const net = r1(gross * keep);
      tolled += gross - net;
      if (f) {
        f.purse = r1(f.purse + net); f.earned = r1(f.earned + net);
        const rec = (m.sold[f.id] ??= { take: 0, goods: {} });
        rec.take = r1(rec.take + net); rec.goods.wares = r1((rec.goods.wares ?? 0) + (n * units) / offered);
      } else tolled += net;
    }
  }
  tolled = r1(tolled + tTolled);
  if (tBought >= 0.5) {
    s.flags.outsideSilver = r1(((s.flags.outsideSilver as number) ?? 0) + tBought); // new silver for the town
    s.east.opinion = Math.min(Math.max(s.east.opinion, 60), s.east.opinion + 0.5); // a good market warms them (not past 60 by trade alone)
  }
  tolled = r1(tolled);
  if (tolled > 0) { s.treasury = r1(s.treasury + tolled); s.ledger.market = r1(s.ledger.market + tolled); }
  for (const id of Object.keys(wares)) wares[Number(id)] = Math.max(0, wares[Number(id)] - (wares[Number(id)] * units) / Math.max(offered, 1e-6)) * WARES_KEEP;

  // The day's report: who did best at their stall, and how the wares went.
  const stalls = Object.entries(m.sold).map(([id, r]) => {
    const f = s.families.find((x) => x.id === Number(id));
    const g = Object.entries(r.goods).filter(([, n]) => n >= 0.5).sort((a, b) => b[1] - a[1]).map(([k]) => (k === 'wares' && f ? wareOf(sim, f) : k));
    return { fam: Number(id), name: f?.name ?? '?', goods: g.slice(0, 2).join(', '), take: r1(r.take) };
  }).filter((x) => x.take >= 0.5).sort((a, b) => b.take - a.take);
  const sales = stalls.reduce((a, x) => a + x.take, 0);
  const report: MarketReport = {
    season: s.season, stalls: stalls.slice(0, 8), sales: r1(sales), toll: r1(tolled + (m.tollFood ?? 0)), waresPrice: Math.round(price * 100) / 100,
    waresOffered: r1(offered), waresSold: r1(units), traders, tradersBought: r1(tBought), leftoverVeg: r1(leftover), storeBought: r1(storeBought),
  };
  s.marketLast = report;
  if (stalls.length) {
    const top = stalls[0];
    notes.push(`Market day: ${Math.round(sales)} ◎ taken at ${stalls.length} stall${stalls.length > 1 ? 's' : ''}${traders ? `, ${Math.round(tBought)} ◎ of it from Eastmere traders` : ''}; the ${top.name}s did best (${top.goods}, ${Math.round(top.take)} ◎).${price >= 1.6 ? ' Wares sold dear: too few stalls.' : price <= 0.6 ? ' Wares went cheap: too many on offer.' : ''}`);
  }
  // A new season's selling starts from nothing (unsold wares keep, in part).
  m.made = {}; m.sold = {}; delete m.veg; m.tollFood = 0;
  if (mk) mk.traders = 0;
  return away;
}

/** The share of a stall sale the town keeps (booked by payMakers as the store's), for the report. */
export function noteToll(sim: Sim, gross: number) { const m = state(sim); m.tollFood = r1((m.tollFood ?? 0) + gross * toll(sim)); }


/** Where the six stalls stand on the market square (local x, z, facing), drawn by render/kit/services.ts. */
export const MARKET_STALLS: [number, number, number][] = [[-3.2, -2.6, 0], [0, -2.9, 0], [3.2, -2.6, 0], [-3.9, 0.9, Math.PI / 2], [3.9, 0.9, -Math.PI / 2], [-2.0, 3.0, Math.PI]];
/** A point in a stall's frame (front is +z) on the square, in world coordinates. */
function stallPoint(b: { x: number; z: number; rot: number }, i: number, lx: number, lz: number): [number, number] {
  const [sx, sz, ry] = MARKET_STALLS[i];
  const c = Math.cos(ry), s = Math.sin(ry);
  const mx = sx + lx * c + lz * s, mz = sz - lx * s + lz * c;
  const a = (b.rot * Math.PI) / 2, ca = Math.cos(a), sa = Math.sin(a);
  return [b.x + mx * ca + mz * sa, b.z - mx * sa + mz * ca];
}

/** Who keeps each family's stall today: [family id → villager id], worked out once a day. */
let keepers: { day: number; by: Map<number, number>; stall: Map<number, number> } | null = null;
function stallKeepers(sim: Sim) {
  const day = Math.floor(sim.s.t / DAY_SECS);
  if (keepers?.day === day) return keepers;
  const by = new Map<number, number>(), stall = new Map<number, number>();
  const m = state(sim);
  const sells = (id: number) => (sim.s.families.find((f) => f.id === id)?.garden ?? 0) > 0.3 || (m.wares[id] ?? 0) > 0.3 || Object.values(m.made).some((p) => (p?.[id] ?? 0) > 0);
  // Richest stalls first: the six places on the square go to the families with the most to sell.
  const worth = (id: number) => (m.wares[id] ?? 0) + (sim.s.families.find((f) => f.id === id)?.garden ?? 0) + Object.values(m.made).reduce((a, p) => a + (p?.[id] ?? 0) * 0.3, 0);
  const fams = sim.s.families.filter((f) => sells(f.id)).sort((a, b) => worth(b.id) - worth(a.id)).slice(0, MARKET_STALLS.length);
  for (const f of fams) {
    const adults = sim.present().filter((v) => v.familyId === f.id && v.age >= 16 && v.job !== 'trader' && v.job !== 'envoy');
    const k = adults.find((v) => v.job === 'gardener') ?? adults.find((v) => v.id === f.headId) ?? adults[0];
    if (k) { by.set(k.id, f.id); stall.set(f.id, stall.size); }
  }
  keepers = { day, by, stall };
  return keepers;
}

/** Market day plans: stallholders keep their stall; gardeners, children and some workers come to look and buy. */
export function planMarket(sim: Sim, v: Villager): boolean {
  if (!isMarketDay(sim) || v.job === 'trader' || v.job === 'envoy') return false;
  const b = sim.s.buildings.find((x) => x.kind === 'market' && x.built >= 1);
  if (!b) return false;
  const k = stallKeepers(sim);
  const fam = k.by.get(v.id);
  if (fam != null) {
    const i = k.stall.get(fam)!;
    const [x, z] = stallPoint(b, i, (sim.rand() - 0.5) * 0.8, -0.2);
    v.plan = [{ t: 'walk', x, z }, { t: 'wait', secs: 6 + sim.rand() * 6 }];
    return true;
  }
  const comes = v.job === 'gardener' ? 0.8 : v.job === 'child' ? 0.5 : 0.2;
  if (sim.rand() > comes || !k.stall.size) return false;
  const i = Math.floor(sim.rand() * k.stall.size);
  const [x, z] = stallPoint(b, i, (sim.rand() - 0.5) * 1.6, 1.2 + sim.rand() * 1.0);
  v.plan = [{ t: 'walk', x, z }, { t: 'wait', secs: 3 + sim.rand() * 5 }];
  return true;
}

/** The morning of market day: a moment over the square, and a line in the chronicle the first time. */
export function marketMorning(sim: Sim) {
  const s = sim.s, b = s.buildings.find((x) => x.kind === 'market' && x.built >= 1);
  if (!b || Math.floor((s.t % SEASON_SECS) / DAY_SECS) !== DAYS_PER_SEASON - 1) return;
  keepers = null;
  const n = stallKeepers(sim).stall.size;
  if (!n) return;
  // Eastmere's traders come when they think well enough of the town: more of them the warmer they are and the more stalls.
  const op = s.east.opinion;
  const pact = !!sim.s.region?.towns.find((t) => t.id === 'eastmere')?.pacts.trade;
  b.traders = op < 15 ? 0 : Math.min(pact ? 4 : 3, Math.floor(op / 30) + (n >= 4 ? 1 : 0) + (pact ? 1 : 0));
  sim.moment({ b: b.id }, `Market day: ${n} stall${n > 1 ? 's' : ''} up${b.traders ? `, ${b.traders} trader${b.traders > 1 ? 's' : ''} from Eastmere` : ''}`, 'coins', 'joy');
  if (b.traders && !s.flags.firstTraders) { s.flags.firstTraders = true; sim.log('Traders from Eastmere come to market day, with silver to spend on what the town makes.', true); }
  if (!s.flags.firstMarket) { s.flags.firstMarket = true; sim.log('The first market day: families set out their stalls round the market cross.', true); }
}

/** For the UI: last market day, the toll, when the next one is and who has goods ready to sell. */
export function marketView(sim: Sim) {
  const s = sim.s, built = marketBuilt(sim);
  const st = s.t % SEASON_SECS, mday = (DAYS_PER_SEASON - 1) * DAY_SECS;
  const m = state(sim);
  const ready = built ? s.families.map((f) => {
    const g: string[] = [];
    if (f.garden >= 0.5) g.push('vegetables');
    if (Object.entries(m.made).some(([k, p]) => k.startsWith('bread') && (p?.[f.id] ?? 0) >= 1)) g.push('fine bread');
    if (Object.entries(m.made).some(([k, p]) => k.startsWith('tool') && (p?.[f.id] ?? 0) >= 1)) g.push('good tools');
    if ((m.wares[f.id] ?? 0) >= 0.5) g.push(wareOf(sim, f));
    return { name: f.name, goods: g.join(', '), n: g.length + (m.wares[f.id] ?? 0) / 4 };
  }).filter((x) => x.goods).sort((a, b) => b.n - a.n).slice(0, 6).map(({ name, goods }) => ({ name, goods })) : [];
  return { last: s.marketLast ?? null, toll: toll(sim), built, nextIn: st >= mday ? 0 : Math.ceil((mday - st) / DAY_SECS), today: built && st >= mday, ready };
}
