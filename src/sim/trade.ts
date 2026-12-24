// Trade with Eastmere: standing orders, prices by opinion, trader trips on foot (GAME_DESIGN 11.10.3).
// Owned by the trade workstream. sim.ts calls only the exported hooks below.
import { wagesDue } from './economy';
import type { Sim } from './sim';
import type { BreadQ, Carry, PriceGood, TradeGood, TradeOrder, TradeRow, TradeState, TradeView, Villager } from './types';
import { DAY_SECS, EAST_EDGE, LIFE } from './data';
import { BASE_PRICE } from './economy';
import { keyInfo } from './people';

// ------------------------------------------------------------------ tuning
/** Orders change in steps of this, up to ±ORDER_MAX per good. */
export const ORDER_STEP = 10;
export const ORDER_MAX = 60;
/** Most goods a trader carries each way on one trip. */
export const TRIP_MAX = 40;
/** Seconds the trader spends in Eastmere (out of sight). */
export const AWAY_SECS = 25;
/** Wait after a trader comes home before the next trip. */
export const TRIP_GAP = DAY_SECS;
/** If nobody can go, look again after this many seconds. */
export const NOBODY_RETRY = 5;
/** Each completed trip warms Eastmere's opinion by this much, but trade alone won't push it past the cap. */
export const OPINION_PER_TRIP = 1;
export const OPINION_CAP = 75;
/**
 * Spread vs. the town's market price, by Eastmere's opinion of us. `buy` = what we pay (× price),
 * `sell` = what they pay us. Interpolated between these points (opinion 0, 25, 80).
 */
export const SPREAD = {
  hostile: { buy: 1.5, sell: 0.6 }, // opinion 0
  cool: { buy: 1.3, sell: 0.75 }, // opinion 25 (and the usual case)
  warm: { buy: 1.15, sell: 0.85 }, // opinion 80+
};

interface Market {
  label: string;
  /** Price key when Eastmere sells to us, or null if they don't. */
  sells: PriceGood | null;
  /** Eastmere buys from us; multiplier on what they pay (1.1 = gladly), or 0 if they don't want it. */
  wants: number;
  /** Multiplier on what we pay (0.9 = they have plenty of it). */
  plenty: number;
}

/** What Eastmere trades. Bread and tools are sold to us crude only; they never sell fine bread. */
export const MARKET: Record<TradeGood, Market> = {
  wheat: { label: 'Wheat', sells: 'wheat', wants: 0.9, plenty: 0.9 },
  flour: { label: 'Flour', sells: 'flour', wants: 1, plenty: 1 },
  bread: { label: 'Bread', sells: 'bread0', wants: 1.1, plenty: 1.1 },
  veg: { label: 'Veg', sells: 'veg', wants: 1, plenty: 1 },
  wood: { label: 'Wood', sells: null, wants: 0.9, plenty: 1 },
  ore: { label: 'Ore', sells: 'ore', wants: 0, plenty: 1 },
  iron: { label: 'Iron', sells: 'iron', wants: 0.9, plenty: 0.9 },
  tools: { label: 'Tools', sells: 'tool0', wants: 1.1, plenty: 1 },
};
export const TRADE_GOODS = Object.keys(MARKET) as TradeGood[];

// ------------------------------------------------------------------ state
/** The goods on the road with the trader. Kept on s.trade (plain JSON, saved with it). */
interface Trip {
  traderId: number;
  /** Goods carried to Eastmere, already taken from the store. Bread and tools by quality. */
  sold: { good: TradeGood; qty: number; q?: BreadQ }[];
  /** What we mean to buy (paid on return, if the treasury can afford it). */
  buy: TradeOrder[];
  phase: 'out' | 'away' | 'back';
  /** What the trader visibly carries right now (die() returns a dead trader's carry to the store). */
  vis: Carry | null;
}
type TS = TradeState & { trip?: Trip | null; lastTraderId?: number | null };
const st = (sim: Sim) => sim.s.trade as TS;

export function tradeNewGame(sim: Sim) {
  sim.s.trade = { orders: [], traderId: null, nextTrip: 0, log: [] };
}

// ------------------------------------------------------------------ prices
/**
 * Eastmere has its own market: its prices are the base price × a factor per good that drifts each season
 * (a bad harvest there, a glut of iron), not the town's own prices. Selling a surplus is worth what Eastmere pays.
 */
const MKT_MIN = 0.6, MKT_MAX = 1.6, MKT_SWING = 0.3, MKT_PULL = 0.25;
function mkt(sim: Sim): Record<TradeGood, number> {
  const t = st(sim) as TS & { mkt?: Record<TradeGood, number>; mktSeason?: number };
  if (!t.mkt) t.mkt = Object.fromEntries(TRADE_GOODS.map((g) => [g, 1])) as Record<TradeGood, number>;
  if (t.mktSeason !== sim.s.season) {
    t.mktSeason = sim.s.season;
    for (const g of TRADE_GOODS) {
      const f = t.mkt[g] + (1 - t.mkt[g]) * MKT_PULL + (sim.rand() - 0.5) * MKT_SWING;
      t.mkt[g] = Math.round(Math.max(MKT_MIN, Math.min(MKT_MAX, f)) * 100) / 100;
    }
  }
  return t.mkt;
}
const price = (sim: Sim, k: PriceGood, g: TradeGood) => BASE_PRICE[k] * mkt(sim)[g];
const lerp = (a: number, b: number, f: number) => a + (b - a) * Math.max(0, Math.min(1, f));

/** [what we pay, what they pay us] as multipliers of the market price, by opinion. */
export function spread(opinion: number): [number, number] {
  const { hostile: h, cool: c, warm: w } = SPREAD;
  if (opinion < 25) return [lerp(h.buy, c.buy, opinion / 25), lerp(h.sell, c.sell, opinion / 25)];
  return [lerp(c.buy, w.buy, (opinion - 25) / 55), lerp(c.sell, w.sell, (opinion - 25) / 55)];
}

/** Bread or tools in store we'd sell first: crude first (fine bread is kept for eating and Eastmere's requests). */
function sellOrder(sim: Sim, good: TradeGood): BreadQ {
  const s = sim.s;
  const q: BreadQ = good === 'bread' ? [...s.stock.bread] : [...s.stock.tools];
  const r = s.east.request;
  if (good === 'bread' && r?.accepted) { // keep the promised fine bread
    let keep = r.need;
    for (const i of [2, 1] as const) { const n = Math.min(keep, q[i]); q[i] -= n; keep -= n; }
  }
  return q.map((n) => Math.max(0, Math.floor(n))) as BreadQ;
}

function priceKey(good: TradeGood, q: 0 | 1 | 2): PriceGood {
  if (good === 'bread') return (['bread0', 'bread1', 'bread2'] as const)[q];
  if (good === 'tools') return (['tool0', 'tool1', 'tool2'] as const)[q];
  return good;
}

/** Price per unit Eastmere asks of us, or 0 if they don't sell it. */
export function buyPrice(sim: Sim, good: TradeGood) {
  const m = MARKET[good];
  if (!m.sells) return 0;
  return price(sim, m.sells, good) * m.plenty * spread(sim.s.east.opinion + (sim.s.gov?.type === 'oligarchy' ? 25 : 0))[0];
}

/** Price per unit Eastmere pays us for quality q, or 0 if they don't want it. */
export function sellPrice(sim: Sim, good: TradeGood, q: 0 | 1 | 2 = 0) {
  const m = MARKET[good];
  if (!m.wants) return 0;
  return price(sim, priceKey(good, q), good) * m.wants * spread(sim.s.east.opinion + (sim.s.gov?.type === 'oligarchy' ? 25 : 0))[1];
}

/** How much of a good the store holds that could be sold. */
function have(sim: Sim, good: TradeGood) {
  const s = sim.s.stock;
  if (good === 'bread' || good === 'tools') { const q = sellOrder(sim, good); return q[0] + q[1] + q[2]; }
  return Math.floor(s[good]);
}

// ------------------------------------------------------------------ orders
/** Player changes a standing order (qty added; 0 clears it). */
export function tradeOrder(sim: Sim, good: TradeGood, qty: number) {
  const m = MARKET[good];
  if (!m || !Number.isFinite(qty)) return;
  const t = st(sim);
  const o = t.orders.find((x) => x.good === good);
  let next = 0;
  if (qty !== 0) {
    next = (o?.qty ?? 0) + Math.round(qty / ORDER_STEP) * ORDER_STEP;
    next = Math.max(-ORDER_MAX, Math.min(ORDER_MAX, next));
    if (next > 0 && !m.sells) next = 0;
    if (next < 0 && !m.wants) next = 0;
  }
  if (next === 0) t.orders = t.orders.filter((x) => x.good !== good);
  else if (o) o.qty = next;
  else t.orders.push({ good, qty: next });
}

// ------------------------------------------------------------------ trips
/** Every tick: send a trader when there are orders and nobody is on the road. */
export function tradeTick(sim: Sim) {
  const t = st(sim);
  if (t.traderId != null) { watchTrader(sim, t); return; }
  if (!t.orders.length || sim.s.t < t.nextTrip || !sim.isWorkHours()) return;
  if (!t.orders.some((o) => (o.qty < 0 ? have(sim, o.good) > 0 : sim.s.treasury >= buyPrice(sim, o.good)))) return;
  const v = pickTrader(sim);
  if (v) depart(sim, t, v);
  else t.nextTrip = sim.s.t + NOBODY_RETRY; // nobody free: look again a little later

}

function pickTrader(sim: Sim): Villager | undefined {
  const t = st(sim);
  const key = new Set(keyInfo(sim).key);
  const teachers = new Set(sim.present().map((v) => v.masterId).filter((id) => id != null));
  const cands = sim.present().filter((v) => v.age >= LIFE.adult + 2 && v.age < LIFE.oldAge && v.sick <= 0 && !v.away && !v.carry
    && v.masterId == null && !teachers.has(v.id)
    && !['baker', 'healer', 'priest', 'envoy', 'trader', 'child'].includes(v.job ?? ''));
  const score = (v: Villager) => (key.has(v.id) ? 4 : 0) + (v.job === 'gardener' ? 0 : 2)
    - (v.id === t.lastTraderId ? 1 : 0) + Math.abs(v.age - 28) / 100;
  return cands.sort((a, b) => score(a) - score(b))[0];
}

function depart(sim: Sim, t: TS, v: Villager) {
  const s = sim.s;
  const sold: Trip['sold'] = [];
  const buy: TradeOrder[] = [];
  let outRoom = TRIP_MAX, backRoom = TRIP_MAX;
  for (const o of t.orders) {
    if (o.qty < 0 && outRoom > 0) {
      let n = Math.min(-o.qty, outRoom, have(sim, o.good));
      if (n <= 0) continue;
      outRoom -= n;
      if (o.good === 'bread' || o.good === 'tools') {
        const avail = sellOrder(sim, o.good), q: BreadQ = [0, 0, 0];
        for (const i of [0, 1, 2] as const) { const k = Math.min(n, avail[i]); q[i] = k; n -= k; s.stock[o.good][i] -= k; }
        sold.push({ good: o.good, qty: q[0] + q[1] + q[2], q });
      } else {
        s.stock[o.good] -= n;
        sold.push({ good: o.good, qty: n });
      }
    } else if (o.qty > 0 && backRoom > 0) {
      const n = Math.min(o.qty, backRoom);
      backRoom -= n;
      buy.push({ good: o.good, qty: n });
    }
  }
  const home = sim.bById(v.homeId);
  if (v.inside && home) { const [x, z] = sim.door(home); v.x = x; v.z = z; }
  v.inside = false;
  v.away = false;
  v.job = 'trader';
  v.jobB = null;
  v.carry = sold.length ? toCarry(sold.map((x) => ({ good: x.good, qty: x.qty, q: x.q }))) : null;
  v.plan = tripPlan(sim, v);
  v.path = []; v.pathI = 0; v.stepT = 0;
  t.traderId = v.id;
  t.lastTraderId = v.id;
  t.trip = { traderId: v.id, sold, buy, phase: 'out', vis: v.carry ? structuredClone(v.carry) : null };
}

function tripPlan(sim: Sim, v: Villager) {
  const home = sim.bById(v.homeId);
  const [hx, hz] = home ? sim.door(home) : [0, 0];
  return [sim.walkTo(EAST_EDGE.x, EAST_EDGE.z), { t: 'away' as const, secs: AWAY_SECS }, sim.walkTo(hx, hz)];
}

/** One visible load for the walk (the renderer shows one good; amounts are only for the store on death). */
function toCarry(goods: { good: TradeGood; qty: number; q?: BreadQ }[]): Carry {
  const c: Carry = {};
  for (const g of goods) {
    if (g.good === 'bread' || g.good === 'tools') {
      const q = g.q ?? [g.qty, 0, 0];
      const cur = c[g.good] ?? [0, 0, 0];
      c[g.good] = [cur[0] + q[0], cur[1] + q[1], cur[2] + q[2]];
    } else c[g.good] = (c[g.good] ?? 0) + g.qty;
  }
  return c;
}

/** Keeps the trip on track: notices death, leaving, and plans interrupted by moves. */
function watchTrader(sim: Sim, t: TS) {
  const v = sim.vById(t.traderId);
  const trip = t.trip;
  if (!v || !trip || !v.alive || v.gone || v.job !== 'trader') { lost(sim, t, v); return; }
  const step = v.plan[0];
  if (step?.t === 'away') trip.phase = 'away';
  else if (trip.phase === 'away') {
    trip.phase = 'back';
    const got = trip.buy.filter((b) => b.qty > 0);
    // Show what they bring home; amounts are settled on arrival.
    if (got.length && !v.carry) { v.carry = toCarry(got); trip.vis = structuredClone(v.carry); }
  }
  // A move (new house, etc.) can wipe the plan mid-road: pick the trip up again.
  if (trip.phase === 'out' && !v.plan.some((x) => x.t === 'away')) {
    v.plan = tripPlan(sim, v); v.path = []; v.pathI = 0; v.stepT = 0;
  } else if (trip.phase === 'back' && !v.plan.length) {
    tradeArrived(sim, v); v.job = null; sim.assignJobs();
  }
}

/** The trader died or left on the road: the goods are lost. */
function lost(sim: Sim, t: TS, v: Villager | undefined) {
  const s = sim.s;
  const trip = t.trip;
  // die() puts a dead villager's load back in the store; take it out again (it's lost on the road).
  if (v && !v.alive && trip?.vis) {
    const c = trip.vis;
    for (const k of ['wheat', 'flour', 'wood', 'veg', 'ore', 'charcoal', 'iron'] as const) if (c[k]) s.stock[k] = Math.max(0, s.stock[k] - c[k]!);
    for (const k of ['bread', 'tools'] as const) if (c[k]) for (let i = 0; i < 3; i++) s.stock[k][i] = Math.max(0, s.stock[k][i] - c[k]![i]);
  }
  if (v && trip && trip.sold.length) {
    const what = trip.sold.map((x) => `${x.qty} ${noun(x.good)}`).join(', ');
    sim.log(`${sim.fullName(v)} never came back from the road to Eastmere. ${what[0].toUpperCase() + what.slice(1)} lost.`);
    addLog(t, `${v.name} lost on the road`);
  }
  t.traderId = null;
  t.trip = null;
  t.nextTrip = s.t + TRIP_GAP;
}

const noun = (g: TradeGood) => (g === 'veg' ? 'vegetables' : MARKET[g].label.toLowerCase());
const fmtList = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
function addLog(t: TS, line: string) { t.log.push(line); if (t.log.length > 4) t.log.splice(0, t.log.length - 4); }

/** A trader's plan has finished (they're home): settle goods and silver, free them. */
export function tradeArrived(sim: Sim, v: Villager) {
  const s = sim.s;
  const t = st(sim);
  const trip = t.trip;
  t.traderId = null;
  t.trip = null;
  t.nextTrip = s.t + TRIP_GAP;
  v.carry = null; // the goods go straight into the store (settled below)
  if (!trip || trip.traderId !== v.id) return;
  // Sales
  let earned = 0;
  const soldText: string[] = [];
  for (const x of trip.sold) {
    let gain = 0;
    if (x.q) for (const i of [0, 1, 2] as const) gain += x.q[i] * sellPrice(sim, x.good, i);
    else gain = x.qty * sellPrice(sim, x.good);
    earned += gain;
    soldText.push(`${x.qty} ${noun(x.good)}`);
    reduceOrder(t, x.good, -x.qty);
  }
  earned = Math.round(earned);
  s.treasury += earned;
  // Purchases: only what the treasury can afford now
  let spent = 0;
  const budget = Math.max(0, s.treasury - wagesDue(sim)); // keep next season's wages back
  const boughtText: string[] = [];
  let short = false;
  for (const b of trip.buy) {
    const p = buyPrice(sim, b.good);
    if (p <= 0) continue;
    let n = Math.min(b.qty, Math.floor((budget - spent) / p));
    while (n > 0 && Math.round(spent + n * p) > budget) n--;
    if (n < b.qty) short = true;
    if (n <= 0) continue;
    spent += n * p;
    if (b.good === 'bread' || b.good === 'tools') s.stock[b.good][0] += n;
    else s.stock[b.good] += n;
    boughtText.push(`${n} ${noun(b.good)}`);
    reduceOrder(t, b.good, n);
  }
  spent = Math.round(spent);
  s.treasury -= spent;
  s.ledger.trade += earned - spent;
  s.east.opinion = Math.max(s.east.opinion, Math.min(OPINION_CAP, s.east.opinion + OPINION_PER_TRIP));
  // Chronicle
  const parts: string[] = [];
  if (soldText.length) parts.push(`sold ${fmtList(soldText)} for ${earned} ◎`);
  if (boughtText.length) parts.push(`bought ${fmtList(boughtText)} for ${spent} ◎`);
  if (short) parts.push(boughtText.length ? 'the treasury could not pay for the rest' : 'the treasury could not pay for what we wanted');
  const line = parts.length ? parts.join(', ') : 'nothing changed hands';
  sim.log(`${sim.fullName(v)} comes back from Eastmere: ${line}.`);
  sim.moment({ v: v.id }, `Back from Eastmere${boughtText.length || soldText.length ? '' : ', empty-handed'}`, 'east', 'news');
  const short1 = [soldText.length ? `+${earned}` : '', boughtText.length ? `−${spent}` : ''].filter(Boolean).join(' ');
  const deal = [soldText.length ? `sold ${fmtList(soldText)}` : '', boughtText.length ? `bought ${fmtList(boughtText)}` : ''].filter(Boolean).join(', ');
  addLog(t, `${v.name}: ${deal || 'no deal'}${short1 ? ` (${short1} ◎)` : ''}`);
}

/** Takes carried-out amounts off the standing order (qty signed like the order). */
function reduceOrder(t: TS, good: TradeGood, qty: number) {
  const o = t.orders.find((x) => x.good === good);
  if (!o || Math.sign(o.qty) !== Math.sign(qty)) return;
  o.qty = Math.sign(o.qty) * Math.max(0, Math.abs(o.qty) - Math.abs(qty));
  if (o.qty === 0) t.orders = t.orders.filter((x) => x !== o);
}

// ------------------------------------------------------------------ view
/** For the Eastmere panel. */
export function tradeView(sim: Sim): TradeView {
  const t = st(sim);
  const rows: TradeRow[] = TRADE_GOODS.map((good) => {
    let sellQ: 0 | 1 | 2 = 0;
    if (good === 'bread' || good === 'tools') { const q = sellOrder(sim, good); sellQ = q[0] > 0 ? 0 : q[1] > 0 ? 1 : q[2] > 0 ? 2 : 0; }
    return {
      good, label: MARKET[good].label,
      buy: round2(buyPrice(sim, good)), sell: round2(sellPrice(sim, good, sellQ)),
      have: have(sim, good), order: t.orders.find((o) => o.good === good)?.qty ?? 0,
      mkt: mkt(sim)[good] >= 1.25 ? 'high' : mkt(sim)[good] <= 0.8 ? 'low' : null,
    };
  });
  const v = sim.vById(t.traderId);
  const trader = v ? `${v.name} ${t.trip?.phase === 'back' ? 'is coming home' : t.trip?.phase === 'away' ? 'is in Eastmere' : 'is on the road east'}` : null;
  const op = sim.s.east.opinion;
  const note = op >= 80 ? 'Eastmere gives us its best prices.'
    : op < 25 ? 'Eastmere drives a hard bargain while it dislikes us.'
      : "Eastmere's prices are better when they like us.";
  return { rows, trader, note: t.log.length ? `${t.log[t.log.length - 1]}. ${note}` : note };
}
const round2 = (n: number) => Math.round(n * 100) / 100;
