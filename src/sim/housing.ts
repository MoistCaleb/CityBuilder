// Housing zones. The player marks zones; families decide where their houses go inside them, then build, buy or
// rent their homes. Powerful families can push weaker ones out (buy-outs, debts, seizure). GAME_DESIGN 11.2, 11.8.
//
// Who needs a home (seekers): families in tents at the camp, families turned out of their house (lodging with kin),
// and a young couple moving out of a crowded or shared house. Rich families choose first and take the best plots.
// A plot is scored by the family's trade (near its workplace), kin, water, smoke, and the price of land, which is
// dearer near the centre. The family pays the town for timber and land and owns what it builds; the poorest are
// housed by the town instead (a town house they rent). The house goes up as an ordinary construction site: town
// builders help, and the family works on it itself.
import type { Sim } from './sim';
import type { Building, Family, HousePlot, HousingState, HousingView, Kind, Villager, Zone } from './types';
import { DEFS, HOUSE_CAP, feetOverlap, front, insideFoot, snapRot, toLocalAt, toWorldAt } from './data';
import { N } from './grid';
import { WELL_RADIUS } from './services';
import { emptyHouse, claimHouse, moveTo, movingOut, occupants } from './people';
import { HOUSE_PRICE, RENT, canSpare, takeHouse } from './property';
import { kinFamilies } from './care';
import { BASE_PRICE, PRICE_LAW, familyTier } from './economy';
import { ALLY, addTie, tie } from './kinship';
import { standing } from './power';
import { ambitionOf } from './ambitions';

// ------------------------------------------------------------------ tuning
/** Timber a house takes from the town store (DEFS.house.cost). */
const TIMBER = DEFS.house.cost;
/** Families only start a house while the store keeps at least this much wood besides (ovens, other buildings). */
const TIMBER_RESERVE = 20;
/** At most this many family houses go up at once. */
const MAX_SITES = 2;
/** Plot lattice inside a zone (m): a 5 m house and a walkway side by side; front to back, room for the door and a yard. */
const PITCH_W = 6.5, PITCH_D = 8.5;
/** Clear space kept between a new house and anything else (m). */
const GAP = 1.2;
/** Land price (◎) at the centre of town, falling to nothing this far out (m). */
const LAND_MAX = 8, LAND_RADIUS = 50;
/** Family members build too: builder-seconds per second per working adult (two at most), during working hours. */
const SELF_BUILD = 0.12;
/** How often families look for homes (game seconds). */
const STEP_SECS = 20;
/** Overtakes: chance a season (once one is possible), and seasons of quiet after one. */
const OUST_CHANCE = 0.35, OUST_QUIET = [8, 14] as const, OUST_FIRST = 8;
/** A family pushes only one this much weaker (standing); rich families stop expanding at this many houses. */
const WEAKER = 0.6, EXPAND_MAX = 3;
/** Influence the player spends to forbid an overtake. */
const FORBID_COST = { buy: 10, seize: 25, town: 0 } as const;
/** Buildings whose smoke and noise families avoid, and the trades that don't mind. */
const SMOKY: Kind[] = ['charcoal', 'bloomery', 'smithy'];
const SMOKE_RADIUS = 16;
const SMOKE_TRADES = ['smith', 'smelter', 'burner'];
/** Buildings a family's trade wants to be near. */
const TRADE_KINDS: Record<string, Kind[]> = {
  baker: ['bakehouse', 'mill'], miller: ['mill', 'field'], farmer: ['field'], woodcutter: ['woodcutter'], builder: [],
  smith: ['smithy', 'bloomery'], smelter: ['bloomery', 'charcoal'], burner: ['charcoal'], digger: ['diggings'], quarrier: ['quarry'], brewer: ['brewhouse'], soldier: ['barracks'], taverner: ['tavern'],
  miner: ['silvermine'], healer: ['healer'], priest: ['chapel'], gravedigger: ['cemetery'],
};
const KIND_WORDS: Partial<Record<Kind, string>> = {
  bakehouse: 'the bakehouse', mill: 'the mill', field: 'the fields', woodcutter: "the woodcutter's camp", smithy: 'the smithy',
  bloomery: 'the bloomery', charcoal: 'the charcoal piles', diggings: 'the iron diggings', quarry: 'the quarry', silvermine: 'the silver mine',
  healer: "the healer's hut", chapel: 'the chapel', cemetery: 'the churchyard',
};

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;
const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
const working = (v: Villager) => v.age >= 16 && v.age < 64;

// ------------------------------------------------------------------ state
function H(sim: Sim): HousingState {
  return (sim.s.housing ??= { plots: [], displaced: [], nextOust: OUST_FIRST, built: 0, ousted: 0 });
}

/** Transient (not saved): plot candidates and who is looking, recomputed every step. */
interface Cand { zone: Zone; x: number; z: number; rot: number; price: number; road: boolean }
export interface Seeker { key: string; fam: Family; lead: Villager; movers: Villager[] | null; why: string; need: boolean }
interface Cache { t: number; cands: Cand[]; seekers: Seeker[]; noTimber: boolean }
const caches = new WeakMap<Sim, Cache>();
function cache(sim: Sim): Cache {
  let c = caches.get(sim);
  if (!c) { c = { t: -1e9, cands: [], seekers: [], noTimber: false }; caches.set(sim, c); refresh(sim, c); }
  return c;
}
function refresh(sim: Sim, c: Cache) {
  c.cands = candidates(sim);
  c.seekers = seekers(sim);
  c.noTimber = sim.s.stock.wood < TIMBER + TIMBER_RESERVE;
}

// ------------------------------------------------------------------ contract hooks
export function housingNewGame(sim: Sim) {
  sim.s.zones = [];
  sim.s.housing = { plots: [], displaced: [], nextOust: OUST_FIRST, built: 0, ousted: 0 };
  caches.delete(sim);
}
export function housingLoad(sim: Sim) {
  sim.s.zones ??= [];
  H(sim);
  caches.delete(sim);
}

/** Player marked a zone (world centre, size, rotation in quarter turns). */
export function placeZone(sim: Sim, x: number, z: number, w: number, d: number, rot: number) {
  const s = sim.s;
  s.zones ??= [];
  if (![x, z, w, d, rot].every(Number.isFinite)) return;
  w = Math.max(6, Math.min(80, w)); d = Math.max(6, Math.min(80, d));
  const zone: Zone = { id: s.nextId++, x, z, w, d, rot: snapRot(rot) };
  s.zones.push(zone);
  const c = cache(sim);
  refresh(sim, c);
  const free = c.cands.filter((k) => k.zone.id === zone.id).length;
  sim.toast(free ? `Housing zone marked: room for about ${free} house${free > 1 ? 's' : ''}. Families will choose plots and build.` : 'Housing zone marked, but there is no room for a house in it (roads, fields or buildings).');
  if (free && s.flags.settled !== false) step(sim, c);
}
export function removeZone(sim: Sim, id: number) {
  sim.s.zones = (sim.s.zones ?? []).filter((z) => z.id !== id);
  const c = caches.get(sim);
  if (c) refresh(sim, c);
}

/** Called every sim tick (dt game seconds): families work on their houses; every few seconds they look for homes. */
export function housingTick(sim: Sim, dt: number) {
  const s = sim.s;
  if (s.flags.settled === false) return;
  const h = H(sim);
  if (sim.isWorkHours()) {
    for (const p of [...h.plots]) {
      const b = sim.bById(p.bId);
      if (!b || b.built >= 1) continue;
      const fam = s.families.find((f) => f.id === p.familyId);
      const hands = fam ? Math.min(2, members(sim, fam).filter((v) => working(v) && v.sick <= 0 && !v.away && v.job !== 'envoy' && v.job !== 'trader').length) : 0;
      if (!hands) continue;
      b.built = Math.min(1, b.built + (dt * SELF_BUILD * hands) / DEFS.house.work);
      b.lastWork = s.t;
      if (b.built >= 1) sim.completeBuilding(b);
    }
  }
  const c = cache(sim);
  if (s.t - c.t >= STEP_SECS || s.t < c.t) { c.t = s.t; step(sim, c); }
}

/** Called once at the end of each season, before property and moods. */
export function housingSeason(sim: Sim) {
  const s = sim.s;
  const h = H(sim);
  // A winter in a half-built house is as cold as a tent.
  if (s.season % 4 === 3) {
    for (const v of sim.present()) {
      const home = sim.bById(v.homeId);
      if (home?.kind === 'house' && home.built < 1 && sim.rand() < 0.25) v.sick = Math.max(v.sick, 1);
    }
  }
  h.displaced = h.displaced.filter((id) => { const f = s.families.find((x) => x.id === id); return f && members(sim, f).length && !housed(sim, f); });
  const c = cache(sim);
  refresh(sim, c);
  overtakes(sim, c);
}

/** Mood from home: tents grow wearing after the first months, lodging after losing a house hurts, a home of one's own pleases. */
export function housingMood(sim: Sim, v: Villager): number {
  const home = sim.bById(v.homeId);
  if (!home) return 0;
  if (home.kind === 'camp') return sim.s.season >= 2 ? -10 : -3;
  if (home.kind !== 'house') return 0;
  if (home.built < 1) return -4; // a shelter on the plot while the house goes up
  if (home.familyId !== v.familyId) return H(sim).displaced.includes(v.familyId) ? -6 : 0;
  return home.ownerId === v.familyId ? 2 : 0;
}

/** A house construction site was finished. Returns false if it wasn't a family's plot (sim.ts then fills it from the camp). */
export function housingBuilt(sim: Sim, b: Building): boolean {
  const s = sim.s;
  const h = H(sim);
  const p = h.plots.find((x) => x.bId === b.id);
  if (!p) return false;
  h.plots.splice(h.plots.indexOf(p), 1);
  h.built++;
  const fam = s.families.find((f) => f.id === p.familyId);
  if (!fam || !members(sim, fam).length) { b.familyId = null; b.name = 'Empty house'; if (b.ownerId === p.familyId) b.ownerId = null; return true; }
  const movers = whoMoves(sim, p, fam);
  const camp = s.buildings.find((o) => o.kind === 'camp');
  const fromCamp = !!camp && movers.some((v) => v.homeId === camp.id);
  b.history = p.paid > 0
    ? `Built in ${sim.dateLabel()} by the ${plural(fam.name)} on a plot they chose ${p.where}.`
    : `Built in ${sim.dateLabel()} by the town for the ${plural(fam.name)}, ${p.where}.`;
  if (!movers.length) {
    b.familyId = null; b.name = 'Empty house';
    sim.log(`The ${plural(fam.name)} finish a house ${p.where}, but nobody needs it now: it stands empty${b.ownerId === fam.id ? ' for them to let' : ''}.`);
    return true;
  }
  const lead = sim.vById(p.movers?.[0] ?? null) ?? sim.vById(fam.headId) ?? movers[0];
  moveTo(sim, movers, b);
  claimHouse(sim, b, fam, lead);
  const own = b.ownerId === fam.id;
  const who = p.key.startsWith('v') && movers.length >= 2 ? `${movers[0].name} and ${movers[1].name} ${fam.name}` : `The ${plural(fam.name)}`;
  sim.log(`${who} move into ${own ? 'the house they built' : 'a house the town raised for them'} ${p.where}${own ? '' : ` (they rent it, ${RENT} ◎ a season)`}.`);
  s.stats.notes.push(`${who} have a new house ${p.where}.`);
  sim.moment({ b: b.id }, `${who} move in`, 'house', 'joy');
  h.displaced = h.displaced.filter((id) => id !== fam.id || !housed(sim, fam));
  if (fromCamp && camp && !sim.present().some((v) => v.homeId === camp.id)) sim.log('The last tents come down: every family has a roof.', true);
  return true;
}

// ------------------------------------------------------------------ who needs a home
/** Is this family under its own roof (not at the camp, not lodging in someone else's house)? */
function housed(sim: Sim, f: Family) {
  return members(sim, f).every((v) => { const b = sim.bById(v.homeId); return b?.kind === 'house' && (b.familyId === f.id || b.built < 1); });
}
function lodging(sim: Sim, f: Family) {
  return members(sim, f).filter((v) => { const b = sim.bById(v.homeId); return !b || b.kind === 'camp' || (b.kind === 'house' && b.familyId !== f.id); });
}

function seekers(sim: Sim): Seeker[] {
  const s = sim.s;
  const h = H(sim);
  const keys = new Set(h.plots.map((p) => p.key));
  const out: Seeker[] = [];
  const inCard = new Set(s.cards.flatMap((c) => c.people ?? []));
  const camp = s.buildings.find((b) => b.kind === 'camp');
  const present = sim.present().filter((v) => v.job !== 'envoy' && v.job !== 'trader');
  // Families in tents.
  if (camp) {
    const byFam = new Map<number, Villager[]>();
    for (const v of present) if (v.homeId === camp.id) byFam.set(v.familyId, [...(byFam.get(v.familyId) ?? []), v]);
    for (const [fid, vs] of byFam) {
      const fam = s.families.find((f) => f.id === fid);
      if (!fam || keys.has(`f${fid}`)) continue;
      out.push({ key: `f${fid}`, fam, lead: sim.vById(fam.headId) ?? vs[0], movers: null, why: h.displaced.includes(fid) ? 'turned out of their house, in tents at the camp' : 'living in tents at the camp', need: true });
    }
  }
  // Families turned out of their house, lodging with kin.
  for (const fid of h.displaced) {
    const fam = s.families.find((f) => f.id === fid);
    if (!fam || keys.has(`f${fid}`) || out.some((o) => o.key === `f${fid}`)) continue;
    const vs = lodging(sim, fam);
    if (!vs.some(working)) continue;
    out.push({ key: `f${fid}`, fam, lead: sim.vById(fam.headId) ?? vs[0], movers: null, why: 'turned out of their house, lodging with kin', need: true });
  }
  // Young couples in crowded or shared houses.
  for (const b of s.buildings) {
    if (b.kind !== 'house' || b.built < 1) continue;
    const mo = movingOut(sim, b);
    if (!mo || keys.has(`v${mo.young.id}`) || mo.movers.some((v) => inCard.has(v.id))) continue;
    const fam = s.families.find((f) => f.id === mo.young.familyId);
    if (!fam) continue;
    out.push({ key: `v${mo.young.id}`, fam, lead: mo.young, movers: mo.movers, need: mo.crowded,
      why: `${mo.young.name} and ${mo.wife.name}: ${mo.crowded ? 'their house is crowded' : 'two couples share one house'}` });
  }
  // The rich choose first; families in real need before couples who would merely like a place of their own.
  const per = (f: Family) => f.purse / Math.max(1, members(sim, f).length);
  return out.sort((a, b) => (b.need ? 1 : 0) - (a.need ? 1 : 0) || per(b.fam) - per(a.fam));
}

/** Who moves into a finished plot. */
function whoMoves(sim: Sim, p: HousePlot, fam: Family): Villager[] {
  if (p.movers) return p.movers.map((id) => sim.vById(id)).filter((v): v is Villager => !!v && v.alive && !v.gone && v.familyId === fam.id && v.job !== 'envoy' && v.job !== 'trader');
  return members(sim, fam).filter((v) => {
    if (v.homeId === p.bId) return true;
    const b = sim.bById(v.homeId);
    return !b || b.kind === 'camp' || (b.kind === 'house' && b.familyId !== fam.id);
  });
}

// ------------------------------------------------------------------ plots
/** Town centre: the camp, else the first storehouse, else the middle of everything built. */
function centre(sim: Sim): [number, number] {
  const s = sim.s;
  const c = s.buildings.find((b) => b.kind === 'camp') ?? s.buildings.find((b) => b.kind === 'storehouse' && b.built >= 1);
  if (c) return [c.x, c.z];
  if (!s.buildings.length) return [0, 0];
  return [s.buildings.reduce((a, b) => a + b.x, 0) / s.buildings.length, s.buildings.reduce((a, b) => a + b.z, 0) / s.buildings.length];
}

function doorOf(x: number, z: number, rot: number): [number, number] { const [fx, fz] = front(rot); return [x + fx * 3.5, z + fz * 3.5]; }

/** Can a house stand here (inside the zone, clear of roads, fields and buildings, with a walkway and a free door)? */
function fits(sim: Sim, zone: Zone, x: number, z: number, rot: number) {
  const g = sim.grid;
  const { w, d } = DEFS.house;
  if (!g.footFree(x, z, w, d, rot)) return false;
  for (const [lx, lz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]) {
    const [cx, cz] = toWorldAt(x, z, rot, lx, lz);
    const [zx, zz] = toLocalAt(zone.x, zone.z, zone.rot, cx, cz);
    if (Math.abs(zx) > zone.w / 2 + 0.3 || Math.abs(zz) > zone.d / 2 + 0.3) return false;
  }
  const [dx, dz] = doorOf(x, z, rot);
  if (g.block[g.cell(dz) * N + g.cell(dx)]) return false;
  for (const b of sim.s.buildings) {
    if (Math.abs(b.x - x) > 16 || Math.abs(b.z - z) > 16) continue;
    if (feetOverlap('house', x, z, rot, b.kind, b.x, b.z, b.rot, GAP)) return false;
    const [bx, bz] = sim.door(b);
    if (insideFoot('house', x, z, rot, bx, bz, 0.6)) return false; // don't wall up someone's door
    if (insideFoot(b.kind, b.x, b.z, b.rot, dx, dz, 0.3)) return false;
  }
  return true;
}

/** Nearest road cell within 14 m, or null. */
function nearestRoad(sim: Sim, x: number, z: number): [number, number] | null {
  const g = sim.grid;
  let best: [number, number] | null = null, bd = 14 * 14;
  const i0 = g.cell(x - 14), i1 = g.cell(x + 14), j0 = g.cell(z - 14), j1 = g.cell(z + 14);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (!g.road[j * N + i]) continue;
    const cx = g.center(i), cz = g.center(j), dd = (cx - x) ** 2 + (cz - z) ** 2;
    if (dd < bd) { bd = dd; best = [cx, cz]; }
  }
  return best;
}

/** Land price (◎): dearer near the centre of town. */
function landPrice(sim: Sim, x: number, z: number, cx?: number, cz?: number) {
  if (cx == null || cz == null) [cx, cz] = centre(sim);
  return Math.round(LAND_MAX * Math.max(0, 1 - Math.hypot(x - cx, z - cz) / LAND_RADIUS));
}

/** Every plot a house could go on in the zones, squared to the zone and facing the nearest road (else the town centre). */
function candidates(sim: Sim): Cand[] {
  const s = sim.s;
  const out: Cand[] = [];
  const [cx, cz] = centre(sim);
  const placed: { x: number; z: number; rot: number }[] = [];
  for (const zone of s.zones ?? []) {
    const nx = Math.max(1, Math.floor(zone.w / PITCH_W)), nz = Math.max(1, Math.floor(zone.d / PITCH_D));
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const lx = (i - (nx - 1) / 2) * PITCH_W, lz = (j - (nz - 1) / 2) * PITCH_D;
      const [x, z] = toWorldAt(zone.x, zone.z, zone.rot, lx, lz);
      const road = nearestRoad(sim, x, z);
      const [tx, tz] = road ?? [cx, cz];
      const face = Math.hypot(tx - x, tz - z) < 0.5 ? zone.rot : snapRot((Math.atan2(tx - x, tz - z) / (Math.PI / 2)));
      const turn = (r: number) => { const dd = (((r - face) % 4) + 4) % 4; return Math.min(dd, 4 - dd); };
      // Houses line up with the zone (its rotation, any 15° step), turned to face the road or the centre as nearly as they can.
      const opts = [0, 1, 2, 3].map((k) => snapRot(zone.rot + k)).sort((a, b) => turn(a) - turn(b));
      for (const rot of opts) {
        if (!fits(sim, zone, x, z, rot)) continue;
        if (placed.some((p) => feetOverlap('house', x, z, rot, 'house', p.x, p.z, p.rot, GAP))) continue; // overlapping zones
        out.push({ zone, x, z, rot, price: landPrice(sim, x, z, cx, cz), road: !!road && Math.hypot(road[0] - x, road[1] - z) < 7 });
        placed.push({ x, z, rot });
        break;
      }
    }
  }
  return out;
}

/** What the timber for a house costs a family: the usual price of wood (not the season's), by the prices law. */
function timberCost(sim: Sim) {
  return Math.round(TIMBER * BASE_PRICE.wood * PRICE_LAW[sim.s.policies.prices ?? 'fair']);
}

interface Scored { cand: Cand; util: number; cost: number; where: string }
/** How much this family would like each plot: work, kin, water, smoke, devotion and price (by how rich it is). */
function score(sim: Sim, fam: Family, cand: Cand, movers: Villager[]): Scored {
  const s = sim.s;
  const { x, z } = cand;
  let util = 0, where = '';
  // Work: the family's trade and wherever its people actually work.
  const kinds = new Set<Kind>(TRADE_KINDS[fam.trade] ?? []);
  const workIds = new Set(movers.filter(working).map((v) => v.jobB).filter((id): id is number => id != null));
  let wd = Infinity, wk: Building | null = null;
  for (const b of s.buildings) {
    if (b.kind === 'house' || b.kind === 'camp') continue;
    if (!kinds.has(b.kind) && !workIds.has(b.id)) continue;
    const d = dist(x, z, b.x, b.z);
    if (d < wd) { wd = d; wk = b; }
  }
  const work = wk ? 20 * Math.max(0, 1 - wd / 60) : 0;
  util += work;
  // Kin: the family's own houses and those of families tied to it.
  const kinIds = new Set([fam.id, ...kinFamilies(sim, fam).map((f) => f.id)]);
  let kd = Infinity;
  for (const b of s.buildings) if (b.kind === 'house' && b.familyId != null && kinIds.has(b.familyId)) kd = Math.min(kd, dist(x, z, b.x, b.z));
  const kinB = kd < Infinity ? 10 * Math.max(0, 1 - kd / 40) : 0;
  util += kinB;
  // Water and smoke; somewhere to pray for the devout.
  const well = s.buildings.some((b) => b.kind === 'well' && dist(x, z, b.x, b.z) <= WELL_RADIUS);
  if (well) util += 8;
  if (!SMOKE_TRADES.includes(fam.trade) && s.buildings.some((b) => SMOKY.includes(b.kind) && dist(x, z, b.x, b.z) < SMOKE_RADIUS)) util -= 15;
  if (movers.some((v) => v.traits.includes('Devout')) && s.buildings.some((b) => (b.kind === 'shrine' || b.kind === 'chapel') && dist(x, z, b.x, b.z) <= 24)) util += 5;
  if (cand.road) util += 3;
  // Land near the centre is dear: the rich want it, the poor can't afford it.
  const tier = familyTier(sim, fam);
  util += cand.price * (tier === 'rich' ? 1 : tier === 'poor' ? -1.5 : -0.4);
  if (work >= 8 && wk) where = `near ${KIND_WORDS[wk.kind] ?? `the ${DEFS[wk.kind].label.toLowerCase()}`}`;
  else if (kinB >= 5) where = 'near their kin';
  else if (well) where = 'by the well';
  else if (cand.price <= 2) where = 'at the edge of town, where land is cheap';
  else where = 'in the housing zone';
  return { cand, util, cost: timberCost(sim) + cand.price, where };
}

function best(sim: Sim, fam: Family, movers: Villager[], cands: Cand[]) {
  return cands.map((c) => score(sim, fam, c, movers)).sort((a, b) => b.util - a.util);
}

// ------------------------------------------------------------------ the step: move into empty houses, start building
function step(sim: Sim, c: Cache) {
  const s = sim.s;
  const h = H(sim);
  // Plots whose site was torn down are forgotten.
  h.plots = h.plots.filter((p) => { const b = sim.bById(p.bId); return b && b.kind === 'house' && b.built < 1; });
  refresh(sim, c);
  if (!c.seekers.length) return;
  // An empty house first: buy it or rent it.
  const empty = emptyHouse(sim);
  if (empty) {
    const sk = c.seekers[0];
    const movers = sk.movers ?? lodging(sim, sk.fam);
    if (movers.length) {
      const was = empty.name.toLowerCase().startsWith('empty') ? 'an empty house' : `the ${empty.name}`;
      claimHouse(sim, empty, sk.fam, sk.lead);
      moveTo(sim, movers, empty);
      const terms = takeHouse(sim, sk.fam, empty);
      const who = sk.movers ? `${sk.movers[0].name} and ${sk.movers[1]?.name ?? ''} ${sk.fam.name}`.replace('  ', ' ') : `The ${plural(sk.fam.name)}`;
      sim.log(`${who} move into ${was}${terms ? ` (${terms})` : ''}.`);
      sim.moment({ b: empty.id }, `${who} move in`, 'house', 'joy');
      h.displaced = h.displaced.filter((id) => id !== sk.fam.id || !housed(sim, sk.fam));
      refresh(sim, c);
      return;
    }
  }
  // A powerful family may rather take a weaker family's well-placed house than build at the edge of town.
  if (overtakes(sim, c)) { refresh(sim, c); return; }
  if (s.cards.some((k) => k.id.startsWith('oust-'))) return; // wait for the player's word
  // Build: one new plot per step, a few at a time, while the store has timber to spare.
  if (h.plots.length >= MAX_SITES || c.noTimber || !c.cands.length) return;
  for (const sk of c.seekers) {
    const movers = sk.movers ?? members(sim, sk.fam);
    const ranked = best(sim, sk.fam, movers, c.cands);
    const heads = members(sim, sk.fam).length;
    const mine = ranked.find((r) => canSpare(sim, sk.fam, r.cost, heads) || sk.fam.purse - r.cost >= 3 * heads);
    if (mine) { startSite(sim, sk, mine, true); refresh(sim, c); return; }
    if (sk.need && ranked.length) { startSite(sim, sk, ranked[0], false); refresh(sim, c); return; } // the town builds for the poorest
  }
}

function startSite(sim: Sim, sk: Seeker, pick: Scored, paid: boolean, livesHere = false): Building {
  const s = sim.s;
  const { cand } = pick;
  const fam = sk.fam;
  const b = sim.makeBuilding('house', cand.x, cand.z, cand.rot);
  b.name = `${fam.name} house (going up)`;
  b.status = paid ? `The ${plural(fam.name)} are building their house` : `The town is building a house for the ${plural(fam.name)}`;
  b.ownerId = paid ? fam.id : null;
  b.history = `A plot ${pick.where}, staked out in ${sim.dateLabel()}.`;
  sim.moment({ b: b.id }, paid ? `The ${plural(fam.name)} start building` : `A house for the ${plural(fam.name)}`, 'house', 'news');
  if (livesHere) b.familyId = fam.id;
  sim.grid.foot(sim.grid.block, cand.x, cand.z, DEFS.house.w, DEFS.house.d, cand.rot, 1);
  s.stock.wood = Math.max(0, s.stock.wood - TIMBER);
  let cost = 0;
  if (paid) {
    cost = Math.min(pick.cost, Math.max(0, fam.purse));
    fam.purse = r1(fam.purse - cost); fam.spent = r1(fam.spent + cost);
    s.treasury = r1(s.treasury + cost);
    s.ledger.houses = r1((s.ledger.houses ?? 0) + cost);
  }
  H(sim).plots.push({ key: sk.key, bId: b.id, familyId: fam.id, movers: sk.movers?.map((v) => v.id) ?? null, why: sk.why, zoneId: cand.zone.id, paid: cost, where: pick.where, since: s.season });
  const who = sk.movers ? `${sk.movers[0].name} and ${sk.movers[1]?.name ?? 'family'} ${fam.name}` : `The ${plural(fam.name)}`;
  sim.log(paid
    ? `${who} stake out a plot ${pick.where} and start building (${cost} ◎ to the town for timber and land).`
    : `${who} can't afford to build: the town raises a house for them ${pick.where}. They will rent it.`);
  sim.assignJobs();
  return b;
}

// ------------------------------------------------------------------ newcomers
/** Is there land (and timber) for a family from the road to build on? With queue: only if no family in town needs it first. */
export function landForNewcomers(sim: Sim, queue = true): boolean {
  const c = cache(sim);
  refresh(sim, c);
  return c.cands.length > 0 && !c.noTimber && H(sim).plots.length < MAX_SITES && (!queue || !c.seekers.some((k) => k.need));
}
/**
 * Newcomers with no empty house: they choose a plot and build. They sleep at the camp if there still is one,
 * else in a shelter on their plot. Returns where they live meanwhile (call landForNewcomers first).
 */
export function newcomerSite(sim: Sim, fam: Family, heads = 4): Building | null {
  const c = cache(sim);
  refresh(sim, c);
  if (!c.cands.length) return null;
  const ranked = best(sim, fam, [], c.cands);
  const pick = ranked.find((r) => canSpare(sim, fam, r.cost, heads)) ?? ranked[ranked.length - 1];
  const camp = sim.s.buildings.find((b) => b.kind === 'camp' && b.built >= 1);
  const stub = { id: -1, name: '', familyId: fam.id } as unknown as Villager;
  const b = startSite(sim, { key: `f${fam.id}`, fam, lead: stub, movers: null, why: 'newcomers from the road', need: true }, pick, fam.purse >= pick.cost, !camp);
  return camp ?? b;
}
/** Where the newcomers' plot is, for the chronicle. */
export function plotWhere(sim: Sim, fam: Family): string { return H(sim).plots.find((p) => p.familyId === fam.id)?.where ?? 'in the housing zone'; }

// ------------------------------------------------------------------ overtakes: the strong push the weak out
type OustMode = 'buy' | 'seize' | 'town' | 'evict' | 'debt';
interface Oust { taker: number; victim: number; house: number; mode: OustMode; price: number; key: string }

/** Once in a while a powerful family that needs a home takes a weaker family's house instead of building at the edge. */
function overtakes(sim: Sim, c: Cache): boolean {
  const s = sim.s;
  const h = H(sim);
  if (s.season < h.nextOust || h.tried === s.season || s.gov?.type === 'commune' || s.cards.some((k) => k.id.startsWith('oust-'))) return false;
  const o = findOust(sim, c);
  if (!o) return false;
  h.tried = s.season; // one roll a season, once someone actually has a reason
  if (sim.rand() > OUST_CHANCE) return false;
  h.nextOust = s.season + OUST_QUIET[0] + Math.floor(sim.rand() * (OUST_QUIET[1] - OUST_QUIET[0] + 1));
  if (o.mode === 'evict') { displace(sim, o); return true; }
  const taker = s.families.find((f) => f.id === o.taker)!, victim = s.families.find((f) => f.id === o.victim)!;
  const house = sim.bById(o.house)!;
  const th = sim.vById(taker.headId), vh = sim.vById(victim.headId);
  const cost = FORBID_COST[o.mode as 'buy' | 'seize' | 'town'];
  const inf = Math.floor(s.influence ?? 0);
  const body = o.mode === 'buy'
    ? `<p>The <b>${plural(taker.name)}</b> want the <b>${house.name}</b>. They offer the <b>${plural(victim.name)}</b> ${o.price} ◎ to leave it, and the ${plural(victim.name)}, ${familyTier(sim, victim) === 'poor' ? 'poor' : 'in debt'}, can hardly refuse.</p>`
    : o.mode === 'seize'
      ? `<p>The <b>${plural(taker.name)}</b> rule the town, and they mean to take the <b>${house.name}</b> from the <b>${plural(victim.name)}</b>. They will pay nothing.</p>`
      : `<p>The <b>${plural(taker.name)}</b> offer the town ${o.price} ◎ for the <b>${house.name}</b>, a town house the <b>${plural(victim.name)}</b> rent. They would turn the ${plural(victim.name)} out.</p>`;
  const id = s.nextId++;
  s.flags[`oust${id}`] = JSON.stringify(o);
  s.cards.push({
    id: `oust-${id}`, kind: 'decision', title: `The ${plural(taker.name)} want the ${plural(victim.name)}' house`,
    body: `${body}<p>${o.key}. The ${plural(victim.name)} would have to find somewhere else: an empty house, their kin, the camp, or the road out of town.</p>`,
    options: o.mode === 'town'
      ? [{ id: 'allow', label: `Sell it (+${o.price} ◎)`, hint: `The ${plural(victim.name)} lose their home and resent it.` }, { id: 'forbid', label: 'Refuse', hint: `The ${plural(taker.name)} are offended.` }]
      : [{ id: 'allow', label: o.mode === 'seize' ? 'Let them take it' : 'Let the sale go ahead', hint: `The ${plural(victim.name)} lose their home and resent it.` },
        { id: 'forbid', label: `Forbid it (${cost} ✦)`, hint: inf >= cost ? `The ${plural(taker.name)} resent it. You have ${inf} ✦.` : `You have only ${inf} ✦: not enough to stop them.` }],
    people: [th?.id, vh?.id].filter((x): x is number => x != null),
  });
  return true;
}

/** Handles overtake cards; returns false if the card is not one of ours. */
export function decideHousing(sim: Sim, id: string, option: string): boolean {
  if (!id.startsWith('oust-')) return false;
  const s = sim.s;
  const raw = s.flags[`oust${id.slice(5)}`];
  delete s.flags[`oust${id.slice(5)}`];
  if (typeof raw !== 'string') return true;
  const o = JSON.parse(raw) as Oust;
  const taker = s.families.find((f) => f.id === o.taker), victim = s.families.find((f) => f.id === o.victim);
  const house = sim.bById(o.house);
  if (!taker || !victim || !house || house.familyId !== victim.id || !members(sim, taker).length) return true;
  if (option === 'forbid') {
    const cost = o.mode === 'town' ? 0 : FORBID_COST[o.mode as 'buy' | 'seize'];
    if ((s.influence ?? 0) >= cost) {
      s.influence = r1((s.influence ?? 0) - cost);
      taker.favor = Math.max(-50, (taker.favor ?? 0) - 10);
      victim.favor = Math.min(50, (victim.favor ?? 0) + 8);
      addTie(sim, taker.id, victim.id, -10);
      sim.log(`The town stands by the ${plural(victim.name)}: they keep the ${house.name}. The ${plural(taker.name)} are angry.`, true);
      return true;
    }
    sim.log(`The town has no voice to stop the ${plural(taker.name)}.`);
  }
  displace(sim, o);
  return true;
}

/** The best overtake on offer right now, or null. */
function findOust(sim: Sim, c: Cache): Oust | null {
  const s = sim.s;
  const bren = sim.bren();
  const inCard = new Set(s.cards.flatMap((k) => k.people ?? []));
  const ruler = s.power?.rulerId ?? null;
  const tyranny = s.gov?.type === 'tyrant' || s.gov?.type === 'lord';
  const debtors = new Set((s.loans ?? []).map((l) => l.borrower));
  // Who might push: families who need room now, and rich, ambitious families who want more houses to let.
  const takers: { P: Family; movers: Villager[] | null; why: string; room: boolean }[] = c.seekers.map((k) => ({ P: k.fam, movers: k.movers ?? members(sim, k.fam), why: k.why, room: true }));
  const living = s.families.filter((f) => members(sim, f).length && (sim.vById(f.headId)?.age ?? 0) >= 16);
  const top = [...living].sort((a, b) => standing(sim, b) - standing(sim, a)).slice(0, 2);
  for (const P of top) {
    const amb = ambitionOf(sim, P);
    if (takers.some((t) => t.P === P) || (familyTier(sim, P) !== 'rich' && P.purse < 80) || (amb !== 'wealth' && amb !== 'power')) continue;
    if (s.buildings.filter((b) => b.kind === 'house' && b.ownerId === P.id).length >= EXPAND_MAX) continue;
    takers.push({ P, movers: null, why: amb === 'wealth' ? 'they want more houses to let' : 'they want the land for their own', room: false });
  }
  for (const { P, movers, why, room } of takers) {
    const pn = members(sim, P).length;
    if (!pn || (sim.vById(P.headId)?.age ?? 0) < 16) continue;
    const sp = standing(sim, P);
    // Would a free plot do just as well?
    const freeBest = room ? best(sim, P, movers!, c.cands)[0]?.util ?? -Infinity : -Infinity;
    let pick: Oust | null = null, pickU = -Infinity;
    for (const b of s.buildings) {
      if (b.kind !== 'house' || b.built < 1 || b.familyId == null || b.familyId === P.id) continue;
      const T = s.families.find((f) => f.id === b.familyId);
      if (!T || T.id === ruler || tie(sim, P.id, T.id) >= ALLY || kinFamilies(sim, P).includes(T)) continue;
      if (bren?.alive && !bren.gone && T.id === bren.familyId) continue; // the old baker's story is the player's
      const occ = occupants(sim, b.id);
      if (!occ.length || occ.length > HOUSE_CAP || occ.some((v) => inCard.has(v.id) || v.job === 'envoy' || v.job === 'trader')) continue;
      if (standing(sim, T) >= sp * WEAKER) continue;
      const struggling = familyTier(sim, T) === 'poor' || debtors.has(T.id) || T.purse < P.purse * 0.25;
      let mode: OustMode | null = null, price = 0;
      if (b.ownerId === P.id) mode = room ? 'evict' : null; // a landlord turns tenants out only to house its own
      else if (b.ownerId === T.id && tyranny && P.id === ruler) mode = 'seize';
      else if (b.ownerId === T.id && struggling) { mode = 'buy'; price = HOUSE_PRICE + landPrice(sim, b.x, b.z); }
      else if (b.ownerId == null && (room || struggling)) { mode = 'town'; price = HOUSE_PRICE; } // the town's tenants: the town decides
      if (!mode) continue;
      if (price && !canSpare(sim, P, price, pn)) continue;
      const u = score(sim, P, { zone: { id: -1, x: b.x, z: b.z, w: 0, d: 0, rot: 0 }, x: b.x, z: b.z, rot: b.rot, price: landPrice(sim, b.x, b.z), road: !!nearestRoad(sim, b.x, b.z) }, movers ?? members(sim, P)).util;
      if (room && c.cands.length && u < freeBest + 10) continue; // they'd sooner build
      if (u > pickU) {
        pickU = u;
        const reason = !room ? `The ${plural(P.name)} are rich, and ${why}`
          : !c.cands.length ? `There is no free land in the housing zones and the ${plural(P.name)} need room (${why})`
            : `The ${plural(P.name)} need room (${why}), and the house is better placed than any free plot`;
        pick = { taker: P.id, victim: T.id, house: b.id, mode, price, key: reason };
      }
    }
    if (pick) return pick;
  }
  return null;
}

/** A family loses its house to another. Called by overtakes and by debts called in (finance.ts). */
export function displace(sim: Sim, o: Oust) {
  const s = sim.s;
  const h = H(sim);
  const taker = s.families.find((f) => f.id === o.taker), victim = s.families.find((f) => f.id === o.victim);
  const house = sim.bById(o.house);
  if (!taker || !victim || !house) return;
  const out = occupants(sim, house.id);
  const oldName = house.name.replace(/ \(.*\)$/, '');
  // Payment.
  if (o.mode === 'buy') {
    const a = Math.min(o.price, Math.max(0, taker.purse));
    taker.purse = r1(taker.purse - a); taker.spent = r1(taker.spent + a);
    victim.purse = r1(victim.purse + a); victim.earned = r1(victim.earned + a);
  } else if (o.mode === 'town') {
    const a = Math.min(o.price, Math.max(0, taker.purse));
    taker.purse = r1(taker.purse - a); taker.spent = r1(taker.spent + a);
    s.treasury = r1(s.treasury + a);
    s.ledger.houses = r1((s.ledger.houses ?? 0) + a);
  }
  house.ownerId = taker.id;
  // Where the displaced go: an empty house, kin with room, the camp, or away.
  const empty = s.buildings.find((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null && b !== house);
  const kinIds = new Set(kinFamilies(sim, victim).map((f) => f.id));
  const kinHouse = s.buildings.filter((b) => b !== house && b.kind === 'house' && b.built >= 1 && b.familyId != null && kinIds.has(b.familyId) && occupants(sim, b.id).length + out.length <= HOUSE_CAP)[0];
  const camp = s.buildings.find((b) => b.kind === 'camp' && b.built >= 1);
  let fate: string;
  house.familyId = null;
  if (empty) {
    claimHouse(sim, empty, victim, sim.vById(victim.headId) ?? out[0]);
    moveTo(sim, out, empty);
    const terms = takeHouse(sim, victim, empty);
    fate = `move to an empty house${terms ? ` (${terms})` : ''}`;
  } else if (kinHouse) {
    moveTo(sim, out, kinHouse);
    const host = s.families.find((f) => f.id === kinHouse.familyId)!;
    fate = `lodge with their kin the ${plural(host.name)}`;
    if (!h.displaced.includes(victim.id)) h.displaced.push(victim.id);
  } else if (camp) {
    moveTo(sim, out, camp);
    fate = 'go back to tents at the camp';
    if (!h.displaced.includes(victim.id)) h.displaced.push(victim.id);
  } else {
    for (const v of out) sim.sendAway(v);
    fate = 'leave town by the east road';
  }
  // The taker's household moves in.
  const sk = cache(sim).seekers.find((x) => x.fam.id === taker.id);
  const movers = sk ? (sk.movers ?? lodging(sim, taker)) : [];
  if (movers.length) {
    claimHouse(sim, house, taker, sk!.lead);
    moveTo(sim, movers, house);
    h.displaced = h.displaced.filter((id) => id !== taker.id || !housed(sim, taker));
  } else house.name = 'Empty house';
  // Grievances: the map remembers.
  const T = plural(taker.name), V = plural(victim.name);
  const what = {
    buy: `The ${T} buy the ${oldName} from the ${V} for ${o.price} ◎`,
    seize: `The ${T} seize the ${oldName} from the ${V}`,
    town: `The town sells the ${oldName} to the ${T} for ${o.price} ◎, over the heads of the ${V} who rented it`,
    evict: `The ${T} turn their tenants the ${V} out of the ${oldName}`,
    debt: `The ${T} take the ${oldName} from the ${V} for an unpaid debt`,
  }[o.mode];
  house.history += ` In Year ${sim.year}: ${what.charAt(0).toLowerCase()}${what.slice(1)}.`;
  sim.log(`${what}; the ${V} ${fate}.`, true);
  sim.moment({ b: house.id }, `The ${V} lose their home`, 'sad', 'sad');
  s.stats.notes.push(`The ${plural(victim.name)} lost their house to the ${plural(taker.name)}.`);
  s.stats.alert = true;
  const tieHit = { buy: -15, seize: -50, town: -20, evict: -25, debt: 0 }[o.mode];
  if (tieHit) addTie(sim, taker.id, victim.id, tieHit);
  victim.favor = Math.max(-50, (victim.favor ?? 0) - ({ buy: 5, seize: 20, town: 15, evict: 5, debt: 5 }[o.mode]));
  for (const v of out) v.grief += 8;
  if (s.unrest) s.unrest.level = Math.min(100, s.unrest.level + ({ buy: 2, seize: 10, town: 4, evict: 4, debt: 3 }[o.mode]));
  h.ousted++;
  sim.assignJobs();
}

/** A creditor took a debtor's house (finance.ts): if the creditor needs room, the debtors are turned out. */
export function foreclose(sim: Sim, lender: Family, debtor: Family, house: Building): boolean {
  if (house.familyId !== debtor.id || sim.s.gov?.type === 'commune') return false;
  const sk = cache(sim).seekers.find((x) => x.fam.id === lender.id);
  if (!sk) return false;
  if (occupants(sim, house.id).some((v) => v.job === 'envoy' || v.job === 'trader')) return false;
  displace(sim, { taker: lender.id, victim: debtor.id, house: house.id, mode: 'debt', price: 0, key: '' });
  return true;
}

// ------------------------------------------------------------------ for the steward and the UI
export interface HousingNeeds { seekers: Seeker[]; free: number; noTimber: boolean; zones: number; needy: number }
export function housingNeeds(sim: Sim): HousingNeeds {
  const c = cache(sim);
  return { seekers: c.seekers, free: c.cands.length, noTimber: c.noTimber, zones: (sim.s.zones ?? []).length, needy: c.seekers.filter((k) => k.need).length };
}

export function housingView(sim: Sim): HousingView {
  const s = sim.s;
  const h = H(sim);
  const c = cache(sim);
  const plots = h.plots.map((p) => { const b = sim.bById(p.bId); return b ? { zoneId: p.zoneId, x: b.x, z: b.z, rot: b.rot, familyId: p.familyId, built: Math.round(b.built * 100) / 100 } : null; })
    .filter((p): p is NonNullable<typeof p> => !!p);
  const seeking = c.seekers.map((k) => ({ familyId: k.fam.id, why: `The ${plural(k.fam.name)}: ${k.why}` }));
  const n = c.seekers.length, fams = n === 1 ? '1 family wants' : `${n} families want`;
  const building = h.plots.map((p) => s.families.find((f) => f.id === p.familyId)?.name).filter(Boolean) as string[];
  let note: string;
  if (s.flags.settled === false) note = '';
  else if (!(s.zones ?? []).length) note = n ? `${fams} land: mark a housing zone.` : 'Mark a housing zone: families build their own homes there.';
  else if (n && !c.cands.length) note = `${fams} land, but the zones are full: mark another zone.`;
  else if (n && c.noTimber && h.plots.length < MAX_SITES) note = `${fams} to build but the store is short of timber (each house takes ${TIMBER}).`;
  else if (building.length) note = `Building: the ${[...new Set(building)].map(plural).join(' and the ')}.${n ? ` ${n} more waiting.` : ''}`;
  else if (n) note = `${fams} a home.`;
  else if (!c.cands.length) note = 'The housing zones are full. Mark another zone before the town needs more homes.';
  else note = `${c.cands.length} plot${c.cands.length === 1 ? '' : 's'} free in your housing zones.`;
  return { seeking, plots, note, free: c.cands.length, waitingTimber: c.noTimber ? n : 0 };
}

/** Families tab / cards: why a family is looking for a home, if it is. */
export function seekingWhy(sim: Sim, f: Family): string | null { return cache(sim).seekers.find((k) => k.fam.id === f.id)?.why ?? null; }

/** A house burned down (fire.ts): its household goes to an empty house, kin with room, or the camp, and looks for a
 *  new home like anyone displaced. Returns what became of them, for the chronicle ('' if nobody lived there). */
export function burnedOut(sim: Sim, house: Building): string {
  const s = sim.s;
  const h = H(sim);
  const out = occupants(sim, house.id);
  const fam = s.families.find((f) => f.id === house.familyId) ?? (out[0] ? s.families.find((f) => f.id === out[0].familyId) : undefined);
  h.plots = h.plots.filter((p) => p.bId !== house.id);
  if (!out.length || !fam) return '';
  const empty = s.buildings.find((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null && b !== house);
  const kinIds = new Set(kinFamilies(sim, fam).map((f) => f.id));
  const roomy = (b: Building) => b !== house && b.kind === 'house' && b.built >= 1 && b.familyId != null && occupants(sim, b.id).length + out.length <= HOUSE_CAP;
  const kinHouse = s.buildings.find((b) => roomy(b) && kinIds.has(b.familyId!)) ?? s.buildings.find(roomy);
  const camp = s.buildings.find((b) => b.kind === 'camp' && b.built >= 1);
  const V = plural(fam.name);
  house.familyId = null;
  if (empty) {
    claimHouse(sim, empty, fam, sim.vById(fam.headId) ?? out[0]);
    moveTo(sim, out, empty);
    const terms = takeHouse(sim, fam, empty);
    return `the ${V} move to an empty house${terms ? ` (${terms})` : ''}`;
  }
  if (!h.displaced.includes(fam.id)) h.displaced.push(fam.id);
  if (kinHouse) {
    moveTo(sim, out, kinHouse);
    const host = s.families.find((f) => f.id === kinHouse.familyId)!;
    return host.id === fam.id ? `the ${V} squeeze into their other house` : `the ${V} take shelter with the ${plural(host.name)}`;
  }
  if (camp) { moveTo(sim, out, camp); return `the ${V} go back to tents at the camp`; }
  // Nowhere at all: they give up on the town.
  for (const v of out) sim.sendAway(v);
  return `the ${V} have nowhere to go and leave by the east road`;
}
