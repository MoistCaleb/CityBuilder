// The training ground (GAME_DESIGN 12.6): on two days a season (the 2nd and 4th), men of fighting age down tools
// late in the afternoon (or come after work, if they were busy) and walk to the training ground to drill: archery at the butts, blows at the pells, spear drill. Each evening
// adds to a man's drill (0–100); it fades a little each season. In war, drill raises a unit's quality, and a
// drilled man can stand with the archers.
import type { Sim } from './sim';
import type { Building, Villager } from './types';
import { DAY_SECS, DAYS_PER_SEASON, LIFE, WORK_END } from './data';
import { palisade, ringAt } from './walls';

/** How early (a fraction of a day) before the end of work the men leave for drill. */
const DRILL_EARLY = 0.14;
export const DRILL_GAIN = 10, DRILL_FADE = 3, DRILL_ARCHER = 40;
const DRILL_DAYS = [1, 3];
const done = new Map<number, number>();

const grounds = (sim: Sim) => sim.s.buildings.filter((b) => b.kind === 'drillyard' && b.built >= 1);
export const fightingAge = (v: Villager) => v.male && v.age >= 16 && v.age <= 50;
export const isDrillDay = (sim: Sim) => DRILL_DAYS.includes(Math.floor(sim.s.t / DAY_SECS) % DAYS_PER_SEASON);

/** At dusk on a drill day, a man of fighting age goes to the training ground before going home. */
export function eveningDrill(sim: Sim, v: Villager, home: Building): boolean {
  const s = sim.s;
  if (!fightingAge(v) || v.age < LIFE.adult || !isDrillDay(sim)) return false;
  const dayT = (s.t % DAY_SECS) / DAY_SECS, day = Math.floor(s.t / DAY_SECS);
  if (dayT < WORK_END - DRILL_EARLY || dayT > 0.97 || done.get(v.id) === day) return false; // from late afternoon into the evening
  done.set(v.id, day);
  const list = grounds(sim);
  if (!list.length) return false;
  const g = list.reduce((a, x) => (Math.hypot(x.x - v.x, x.z - v.z) < Math.hypot(a.x - v.x, a.z - v.z) ? x : a));
  if (Math.hypot(g.x - v.x, g.z - v.z) > 140) return false;
  const [x, z] = sim.randInField(g);
  v.plan = [...(v.inside ? [{ t: 'exit' as const }] : []), sim.walkTo(x, z), { t: 'work', b: g.id, secs: 9 + sim.rand() * 3, op: 'drill' }, sim.walkB(home), { t: 'enter' }];
  return true;
}

export function drillWork(sim: Sim, v: Villager, op: string): boolean {
  if (op !== 'drill') return false;
  v.drill = Math.min(100, (v.drill ?? 0) + (v.job === 'soldier' ? SOLDIER_DRILL : DRILL_GAIN));
  if (!sim.s.flags.firstDrill) { sim.s.flags.firstDrill = true; sim.log('The men drill on the training ground for the first time.', true); }
  return true;
}

export function drillSeason(sim: Sim) { for (const v of sim.s.villagers) if (v.drill) v.drill = Math.max(0, v.drill - DRILL_FADE); }

/** A man's worth in drill for war: veterans have learned the hard way. */
export const drillOf = (v: Villager) => Math.max(v.drill ?? 0, v.traits.includes('Veteran') ? 60 : 0);
export const hasGround = (sim: Sim) => grounds(sim).length > 0;

export function drillView(sim: Sim) {
  if (!hasGround(sim)) return undefined;
  const men = sim.present().filter(fightingAge);
  const day = Math.floor(sim.s.t / DAY_SECS) % DAYS_PER_SEASON, dayT = (sim.s.t % DAY_SECS) / DAY_SECS;
  const next = DRILL_DAYS.includes(day) && dayT < 0.97 ? (dayT >= WORK_END - DRILL_EARLY ? 'now' : 'this afternoon') : DRILL_DAYS.some((d) => d > day) ? `in ${Math.min(...DRILL_DAYS.filter((d) => d > day)) - day} day(s)` : 'next season';
  return { men: men.length, avg: men.length ? Math.round(men.reduce((a, v) => a + drillOf(v), 0) / men.length) : 0, archers: men.filter((v) => (v.drill ?? 0) >= DRILL_ARCHER).length, next };
}

// ------------------------------------------------------------------ the barracks: full-time men-at-arms
export const SOLDIER_DRILL = 3; // per drill turn at the barracks (several a day: hardened within a season or two)

/** A soldier's day: drill in the barracks yard, and now and then a turn standing guard at a gate of the palisade. */
export function planSoldier(sim: Sim, v: Villager, b: Building | undefined): boolean {
  if (v.job !== 'soldier' || !b || b.kind !== 'barracks' || b.built < 1) return false;
  const p = palisade(sim);
  if (p?.ring && p.built >= 1 && p.gates?.length && sim.rand() < 0.3) {
    const gi = Math.floor(sim.rand() * (p.gates.length / 2)) * 2;
    const [x, z] = ringAt(p.ring, (p.gates[gi] + p.gates[gi + 1]) / 2 + (sim.rand() < 0.5 ? -1.5 : 1.5));
    v.plan = [sim.walkTo(x, z), { t: 'work', b: b.id, secs: 25, op: 'guard' }];
    b.status = 'Drilling, and a watch at the gates';
    return true;
  }
  const [dx, dz] = sim.door(b);
  v.plan = [sim.walkTo(dx + (sim.rand() - 0.5) * 5, dz + (sim.rand() - 0.5) * 3), { t: 'work', b: b.id, secs: 10, op: 'drill' }, { t: 'work', b: b.id, secs: 10, op: 'drill' }];
  b.status = 'Drilling';
  return true;
}

export function soldierWork(sim: Sim, v: Villager, op: string): boolean {
  if (op === 'guard') return true;
  return false;
}
