// Fire (GAME_DESIGN 11.11.2). Hearths, ovens and forges sometimes set their building alight. A fire grows until it
// burns the building down; while it is hot it can leap to buildings close by, so tightly packed housing zones burn
// together. Everyone nearby drops what they are doing and fights it with buckets: a well close by is what makes
// that work, and a fire watch post (buckets, hooks, ladders and a bell) brings people from further off and makes
// them far quicker. Saved on s.fires (plain JSON).
import type { Sim } from './sim';
import type { Building, Kind, Villager } from './types';
import { footprint, SEASON_SECS } from './data';
import { burnedOut } from './housing';

// ------------------------------------------------------------------ tuning
/** Chance per season that a building of this kind catches fire (houses only when lived in, workshops when working). */
const RISK: Partial<Record<Kind, number>> = {
  house: 0.006, bakehouse: 0.03, smithy: 0.03, bloomery: 0.04, charcoal: 0.04, mill: 0.01,
  storehouse: 0.003, granary: 0.004, woodcutter: 0.003, healer: 0.003, shrine: 0.002, chapel: 0.003, firepost: 0.001,
};
const WINTER_HEARTH = 2.5; // houses burn their hearths hardest in winter
export const NO_BURN: Kind[] = ['palisade', 'drillyard', 'field', 'well', 'cemetery', 'green', 'market', 'camp', 'diggings', 'silvermine', 'quarry'];
const GRACE_SEASONS = 2; // a new town gets two seasons before its first fire
/** Heat climbs from 0 to 1 (burned down) this fast, per game second, with nobody fighting it (≈ 55 s). */
const GROW = 1 / 55;
/** Each person fighting takes this much heat off per second (× water × fire watch). */
const FIGHT = 0.0038;
export const WELL_NEAR = 30; // m: a well this close gives proper water; otherwise buckets come from the stream
const NO_WELL = 0.3;
export const POST_RADIUS = 55; // m: fire watch post to the fire
const POST_FACTOR = 2.5;
const ALARM = 40; // m: who comes running without a bell ...
const ALARM_POST = 75; // ... and with the fire watch's bell
/** Spreading: above this heat, buildings within SPREAD_GAP metres (edge to edge) can catch, chance per second × heat. */
const SPREAD_HEAT = 0.35;
const SPREAD_GAP = 5;
const SPREAD_RATE = 0.02;
const STORE_LOSS = 0.6; // a burned store loses this share of what it held

export interface Fire { b: number; heat: number; since: number }

const fires = (sim: Sim): Fire[] => (sim.s.fires ??= []);
/** A building's name for 'the …' in a sentence: lower case, without '(going up)' or a leading 'The'. */
const nm = (b: Building) => b.name.replace(/ \(.*\)$/, '').replace(/^the /i, '').toLowerCase();
export function burning(sim: Sim, b: Building) { return fires(sim).some((f) => f.b === b.id); }

const burns = (b: Building) => b.built >= 1 && !NO_BURN.includes(b.kind);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
function gap(a: Building, b: Building) {
  const [aw, ad] = footprint(a.kind, a.rot), [bw, bd] = footprint(b.kind, b.rot);
  const dx = Math.max(0, Math.abs(a.x - b.x) - (aw + bw) / 2), dz = Math.max(0, Math.abs(a.z - b.z) - (ad + bd) / 2);
  return Math.hypot(dx, dz);
}
const near = (sim: Sim, b: Building, kind: Kind, r: number) => sim.s.buildings.some((o) => o.kind === kind && o.built >= 1 && dist(o, b) <= r);

/** Can this person come and fight a fire? */
function canFight(v: Villager) {
  return v.age >= 12 && v.sick <= 0 && !v.away && v.job !== 'trader' && v.job !== 'envoy' && v.plan[0]?.t !== 'depart';
}

function ignite(sim: Sim, b: Building, spread: Building | null) {
  if (burning(sim, b)) return;
  fires(sim).push({ b: b.id, heat: 0.05, since: sim.s.t });
  const what = nm(b);
  sim.log(spread ? `The fire spreads from the ${nm(spread)} to the ${what}!` : `Fire! The ${what} is burning.`, true);
  sim.moment({ b: b.id }, spread ? 'The fire spreads!' : 'Fire!', 'fire', 'sad');
  sim.s.stats.alert = true;
  sim.stopSkip(`Fire at the ${what}!`);
  // Everyone in earshot drops what they are doing.
  const r = near(sim, b, 'firepost', POST_RADIUS) ? ALARM_POST : ALARM;
  for (const v of sim.present()) {
    if (!canFight(v) || dist(v, b) > r) continue;
    v.plan = []; v.path = []; v.pathI = 0; v.stepT = 0;
  }
}

/** Something set a fire on purpose (raiders): `text` goes to the chronicle in place of the usual line. */
export function burnFor(sim: Sim, b: Building, text: string) {
  if (burning(sim, b) || !burns(b)) return;
  ignite(sim, b, null);
  const ch = sim.s.chronicle[sim.s.chronicle.length - 1];
  if (ch) ch.text = text;
}

/** Called every sim tick. */
export function fireTick(sim: Sim, dt: number) {
  const s = sim.s;
  const list = fires(sim);
  // New fires.
  if (s.season >= GRACE_SEASONS && list.length < 2) {
    const winter = s.season % 4 === 3;
    const lived = new Set(sim.present().map((v) => v.homeId));
    for (const b of s.buildings) {
      const risk = RISK[b.kind];
      if (!risk || !burns(b)) continue;
      if (b.kind === 'house' ? !lived.has(b.id) : s.t - b.lastWork > 5 && !['storehouse', 'granary', 'chapel', 'shrine', 'firepost'].includes(b.kind)) continue;
      const p = risk * (b.kind === 'house' && winter ? WINTER_HEARTH : 1) * dt / SEASON_SECS;
      if (sim.rand() < p) { ignite(sim, b, null); break; }
    }
  }
  if (!list.length) return;
  const people = sim.present();
  for (const f of [...list]) {
    const b = sim.bById(f.b);
    if (!b) { list.splice(list.indexOf(f), 1); continue; }
    const [w, d] = footprint(b.kind, b.rot);
    const reach = Math.max(w, d) / 2 + 3;
    const fighters = people.filter((v) => canFight(v) && !v.inside && v.plan[0]?.t === 'wait' && dist(v, b) <= reach).length;
    const water = near(sim, b, 'well', WELL_NEAR) ? 1 : NO_WELL;
    const post = near(sim, b, 'firepost', POST_RADIUS) ? POST_FACTOR : 1;
    f.heat += (GROW - fighters * FIGHT * water * post) * dt;
    if (f.heat <= 0) {
      list.splice(list.indexOf(f), 1);
      const scorched = s.t - f.since > 15;
      sim.log(`The fire at the ${nm(b)} is out${fighters ? `: ${fighters} people beat it back` : ''}.${scorched ? ' The walls are blackened, but it stands.' : ''}`);
      sim.moment({ b: b.id }, 'The fire is out', 'check', 'joy');
      continue;
    }
    if (f.heat >= 1) { list.splice(list.indexOf(f), 1); burnDown(sim, b); continue; }
    // Sparks and burning thatch carry to buildings close by.
    if (f.heat > SPREAD_HEAT) {
      for (const o of s.buildings) {
        if (o === b || !burns(o) || burning(sim, o) || gap(b, o) > SPREAD_GAP) continue;
        if (sim.rand() < SPREAD_RATE * f.heat * dt) ignite(sim, o, b);
      }
    }
  }
}

/** Called from plan(): sends someone to fight the nearest fire in earshot. Returns true if it planned for them. */
export function fireDuty(sim: Sim, v: Villager): boolean {
  const list = fires(sim);
  if (!list.length || !canFight(v)) return false;
  let best: Building | null = null, bd = Infinity;
  for (const f of list) {
    const b = sim.bById(f.b);
    if (!b) continue;
    const r = near(sim, b, 'firepost', POST_RADIUS) ? ALARM_POST : ALARM;
    const dd = dist(v, b);
    if (dd <= r && dd < bd) { best = b; bd = dd; }
  }
  if (!best) return false;
  if (v.inside) { v.plan = [{ t: 'exit' }]; return true; }
  // A spot on the fire's edge, then buckets for a few seconds (re-planned while it burns).
  const [w, d] = footprint(best.kind, best.rot);
  const a = sim.rand() * Math.PI * 2, r = Math.max(w, d) / 2 + 0.8 + sim.rand() * 1.4;
  v.plan = [sim.walkTo(best.x + Math.cos(a) * r, best.z + Math.sin(a) * r), { t: 'wait', secs: 3 }];
  return true;
}

function burnDown(sim: Sim, b: Building) {
  const s = sim.s;
  const what = nm(b);
  // Anyone inside or working here gets out; work there stops.
  for (const v of sim.present()) {
    const touches = v.jobB === b.id || v.plan.some((p) => ('b' in p && p.b === b.id) || ('from' in p && p.from === b.id) || ('to' in p && p.to === b.id));
    if (v.inside && v.homeId !== b.id && !touches) continue;
    if (v.inside && (v.homeId === b.id || touches)) { const [x, z] = sim.door(b); v.x = x; v.z = z; v.inside = false; }
    if (v.jobB === b.id) v.jobB = null;
    if (touches) { v.plan = []; v.path = []; v.stepT = 0; }
  }
  // A store or granary takes its share of the town's goods with it.
  if (b.kind === 'storehouse' || b.kind === 'granary') {
    const stores = s.buildings.filter((o) => o.kind === b.kind && o.built >= 1).length + (b.kind === 'storehouse' ? s.buildings.filter((o) => o.kind === 'camp').length : 0);
    const share = STORE_LOSS / Math.max(1, stores);
    const st = s.stock;
    const lose = (n: number) => Math.floor(n * share);
    if (b.kind === 'storehouse') { st.wheat -= lose(st.wheat); st.flour -= lose(st.flour); st.wood -= lose(st.wood); }
    st.veg -= lose(st.veg);
    for (let q = 0; q < 3; q++) st.bread[q] -= lose(st.bread[q]);
  }
  const homeless = b.kind === 'house' ? burnedOut(sim, b) : '';
  const fam = b.familyId != null ? s.families.find((f) => f.id === b.familyId) : null;
  if (fam) for (const v of sim.present()) if (v.familyId === fam.id) v.mood = Math.max(0, v.mood - 15);
  for (const v of sim.present()) v.mood = Math.max(0, v.mood - 3);
  s.buildings.splice(s.buildings.indexOf(b), 1);
  sim.rebuildGrid();
  sim.log(`The ${what} burned to the ground${homeless ? `; ${homeless}` : ''}.`, true);
  sim.moment({ x: b.x, z: b.z }, `The ${what} burned down`, 'fire', 'sad');
  s.stats.notes.push(`The ${what} burned down.`);
  s.flags.fires = (Number(s.flags.fires) || 0) + 1;
  sim.assignJobs();
}

/** For the UI: what is burning, how hot. */
export function fireView(sim: Sim) { return fires(sim).map((f) => ({ b: f.b, heat: Math.round(f.heat * 100) / 100 })); }
