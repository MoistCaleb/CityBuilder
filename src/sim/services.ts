// Services: well (water coverage for nearby houses), cemetery (burials, graves that grow), healer's hut
// (sick recover, safer births). (Owned by the services work. sim.ts calls these hooks.)
import { DEFS, footprint, LIFE, TRADE_NOUN } from './data';
import type { Fill, Sim } from './sim';
import type { Building, Grave, Kind, Villager, WorkOp } from './types';
import { TRADES } from './types';

// ------------------------------------------------------------------ tuning
export const WELL_RADIUS = 24; // m, well center to house center
export const NO_WATER_MOOD = -8;
export const NO_WATER_SICK = 0.03; // per person per season: bad water from the stream

export const GRAVE_SPACING = 1.2; // m between graves (rows and columns)
export const BURY_SECS = 8;
export const UNBURIED_MOOD = -6; // the family of someone still unburied at season's end
export const UNBURIED_SICK = 0.15; // per member of the dead's household, per season
export const UNBURIED_MAX_SEASONS = 2; // then they are buried in a field outside town, with no grave
export const NO_CEMETERY_MOOD = -4; // families with a death this season, when the town has no cemetery
export const TEND_PER_GRAVE = 2; // seconds of grave tending each year, per grave
export const TEND_MAX = 36;
export const TEND_SECS = 6;

export const HEAL_SECS = 10;
export const HEALER_RADIUS = 40; // m, hut to patient's house
export const HEALER_DIV = 160; // health multiplier = 1 - skill / HEALER_DIV
export const HEALER_MIN_FACTOR = 0.35;
export const HEAL_CURE_DIV = 400; // each treatment cures one patient with chance skill / HEAL_CURE_DIV
export const HEAL_SEASON_DIV = 100; // at season's end, patients in reach recover a season sooner with chance skill / HEAL_SEASON_DIV

// ------------------------------------------------------------------ transient state (not saved; rebuilt as needed)
/** Grave notes worked out at the moment of death (roles change once someone is gone). */
const noteAtDeath = new Map<number, string>();
/** Seasons each pending burial has waited. */
const waited = new Map<number, number>();
/** Families who lost someone this season while the town had no cemetery. */
const deathsNoCemetery = new Set<number>();
/** Mood changes for this season's end, by villager id (filled by servicesSeason, read by serviceMood). */
const seasonMood = new Map<number, number>();

// ------------------------------------------------------------------ helpers
const built = (sim: Sim, k: Kind) => sim.s.buildings.filter((b) => b.kind === k && b.built >= 1);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** Grave rows: columns across the plot, rows from the back fence toward the gate (+z), leaving a path by the gate. */
export function graveGrid(kind: Kind) {
  const d = DEFS[kind];
  return { cols: Math.max(1, Math.floor((d.w - 1.6) / GRAVE_SPACING)), rows: Math.max(1, Math.floor((d.d - 2.6) / GRAVE_SPACING)) };
}
export function graveCapacity(b: Building) {
  const g = graveGrid(b.kind);
  return g.cols * g.rows;
}
/** Local (unrotated, door toward +z) position of grave slot i. */
export function graveLocal(kind: Kind, i: number): [number, number] {
  const { cols } = graveGrid(kind);
  const d = DEFS[kind];
  const c = i % cols, r = Math.floor(i / cols);
  return [-((cols - 1) * GRAVE_SPACING) / 2 + c * GRAVE_SPACING, -d.d / 2 + 1.1 + r * GRAVE_SPACING];
}
function toWorld(b: Building, lx: number, lz: number): [number, number] {
  const a = (b.rot * Math.PI) / 2;
  return [b.x + lx * Math.cos(a) + lz * Math.sin(a), b.z - lx * Math.sin(a) + lz * Math.cos(a)];
}
export function isNotableGrave(g: Grave) { return /Master|Best|Head|Founder|founder/.test(g.note); }

/** How a grave shows a year: years before the chronicle began are 0 or negative. */
export function graveDates(g: Grave) {
  const age = g.died - g.born;
  return g.died <= 0 ? `died before the town's chronicle, aged ${age}` : `died Year ${g.died}, aged ${age}`;
}

function hasRoom(b: Building) { return (b.graves?.length ?? 0) < graveCapacity(b); }
function cemeteryWithRoom(sim: Sim, near?: { x: number; z: number }) {
  const list = built(sim, 'cemetery').filter(hasRoom);
  if (near) list.sort((a, b) => dist(a, near) - dist(b, near));
  return list[0];
}

function updateWater(sim: Sim) {
  const wells = built(sim, 'well');
  for (const b of sim.s.buildings) if (b.kind === 'house') b.water = wells.some((w) => dist(w, b) <= WELL_RADIUS);
}

/** The most skilled healer at work in a hut (not sick themselves). */
function healerOf(sim: Sim, hut: Building) {
  let best: Villager | undefined;
  for (const v of sim.present()) if (v.job === 'healer' && v.jobB === hut.id && v.sick <= 0 && (!best || v.skills.healing > best.skills.healing)) best = v;
  return best;
}
/** The best working healer in reach of a house, as [skill, hut]. */
function careFor(sim: Sim, home: Building | undefined): [number, Building | null] {
  if (!home) return [0, null];
  let best = 0, hut: Building | null = null;
  for (const b of built(sim, 'healer')) {
    if (dist(b, home) > HEALER_RADIUS) continue;
    const h = healerOf(sim, b);
    if (h && h.skills.healing >= best) { best = h.skills.healing; hut = b; }
  }
  return [best, hut];
}
function patientsOf(sim: Sim, hut: Building, healer?: Villager) {
  return sim.present().filter((v) => v.sick > 0 && v !== healer && dist(sim.bById(v.homeId) ?? { x: 1e9, z: 1e9 }, hut) <= HEALER_RADIUS);
}

/** What the gravestone says: their standing at death. */
function graveNote(sim: Sim, v: Villager): string {
  const notes: string[] = [];
  const people = sim.present().filter((o) => o !== v && o.age >= LIFE.adult);
  for (const t of TRADES) {
    if (t === 'building') continue;
    const sk = v.skills[t];
    if (sk >= 75) notes.push(`Master ${TRADE_NOUN[t]}`);
    else if (sk >= 60 && !people.some((o) => o.skills[t] > sk)) notes.push(`Best ${TRADE_NOUN[t]} of the town`);
  }
  const fam = sim.s.families.find((f) => f.id === v.familyId);
  if (fam && fam.headId === v.id && v.age >= 16) notes.push(`Head of the ${fam.name}s`);
  if (!notes.length) {
    const sp = sim.vById(v.spouseId);
    if (v.age < LIFE.adult) {
      const ps = v.parents.map((id) => sim.vById(id)?.name).filter(Boolean);
      if (ps.length) notes.push(`${v.male ? 'Son' : 'Daughter'} of ${ps.join(' and ')}`);
    } else if (sp) notes.push(`${sp.alive ? (v.male ? 'Husband' : 'Wife') : v.male ? 'Widower' : 'Widow'} of ${sim.fullName(sp)}`);
  }
  return notes.join(', ');
}

// ------------------------------------------------------------------ hooks
/** Called once at the end of newGame. */
export function servicesNewGame(sim: Sim) {
  noteAtDeath.clear(); waited.clear(); deathsNoCemetery.clear(); seasonMood.clear();
  const old = sim.s.buildings.find((b) => b.kind === 'cemetery' && b.name === 'Old churchyard');
  if (old) old.graves = FOUNDER_GRAVES.map((g) => ({ ...g, id: -sim.s.nextId++ }));
  sim.s.flags.graveTend = 0;
  updateWater(sim);
}

const FOUNDER_GRAVES: Omit<Grave, 'id'>[] = [
  { name: 'Aldred Cobb', born: -96, died: -41, note: 'Founder of the town, first to plough the Long field' },
  { name: 'Hilde Fenwick', born: -90, died: -33, note: 'Founder of the town' },
  { name: 'Osmund Harrow', born: -71, died: -18, note: 'Master miller, built the old mill' },
  { name: 'Hob Ashford', born: -31, died: -22, note: 'Son of Bren and Edda' },
];

/** Plan the next steps for gravediggers and healers. Return true if v.plan was set. */
export function planService(sim: Sim, v: Villager, b: Building | undefined): boolean {
  if (!b || b.built < 1) return false;
  if (v.job === 'gravedigger' && b.kind === 'cemetery') return planGravedigger(sim, v, b);
  if (v.job === 'healer' && b.kind === 'healer') return planHealer(sim, v, b);
  return false;
}

function planGravedigger(sim: Sim, v: Villager, b: Building): boolean {
  const s = sim.s;
  const dead = sim.vById(s.burials[0] ?? null);
  const target = hasRoom(b) ? b : cemeteryWithRoom(sim, b);
  if (dead && target) {
    const home = sim.bById(dead.homeId);
    const [sx, sz] = toWorld(target, ...graveLocal(target.kind, target.graves?.length ?? 0));
    v.plan = [...(home ? [sim.walkB(home)] : []), { t: 'wait', secs: 2 }, sim.walkB(target), sim.walkTo(sx, sz),
      { t: 'work', b: target.id, secs: BURY_SECS / sim.speedFactor(v), op: 'bury' }, sim.walkB(target)];
    target.status = `Burying ${sim.fullName(dead)}`;
    return true;
  }
  const graves = b.graves ?? [];
  if ((s.flags.graveTend as number) > 0 && graves.length) {
    const [lx, lz] = graveLocal(b.kind, Math.floor(sim.rand() * graves.length));
    const [gx, gz] = toWorld(b, lx + 0.5, lz);
    v.plan = [sim.walkB(b), sim.walkTo(gx, gz), { t: 'work', b: b.id, secs: TEND_SECS, op: 'tend-graves' }, sim.walkB(b)];
    b.status = 'Tending the graves';
    return true;
  }
  v.plan = [sim.walkB(b), { t: 'wait', secs: 5 }];
  sim.assignJobs(); // nothing to do: free the slot
  return true;
}

function planHealer(sim: Sim, v: Villager, b: Building): boolean {
  const patients = patientsOf(sim, b, v);
  if (patients.length) {
    v.plan = [sim.walkB(b), { t: 'work', b: b.id, secs: HEAL_SECS / sim.speedFactor(v), op: 'heal' }];
    b.status = `Caring for ${patients.length} sick`;
  } else {
    const a = sim.rand() * Math.PI * 2, r = 4 + sim.rand() * 4;
    // Herbs and greens from around the hut: counts as garden work (vegetables) and keeps the healer learning.
    v.plan = [sim.walkTo(b.x + Math.cos(a) * r, b.z + Math.sin(a) * r), { t: 'work', b: b.id, secs: 6, op: 'garden' }];
    b.status = 'Gathering herbs';
  }
  return true;
}

/** Finish a work step with a services op. Return true if handled. */
export function serviceWork(sim: Sim, v: Villager, op: WorkOp, b: Building | undefined): boolean {
  const s = sim.s;
  if (!b) return false;
  switch (op) {
    case 'bury': {
      const id = s.burials[0];
      const dead = sim.vById(id ?? null);
      if (dead) {
        const at = hasRoom(b) ? b : cemeteryWithRoom(sim, b);
        if (at) {
          s.burials.shift();
          waited.delete(dead.id);
          const note = noteAtDeath.get(dead.id) ?? graveNote(sim, dead);
          noteAtDeath.delete(dead.id);
          const year = Math.floor(s.season / 4) + 1;
          (at.graves ??= []).push({ id: dead.id, name: sim.fullName(dead), born: year - dead.age, died: year, note });
          if (!hasRoom(at)) { at.status = 'Full — build another cemetery'; sim.log(`The ${at.name.toLowerCase()} is full.`); }
          else at.status = '';
        }
      } else if (id != null) s.burials.shift();
      if (!s.burials.length && !((s.flags.graveTend as number) > 0)) sim.assignJobs();
      return true;
    }
    case 'tend-graves':
      s.flags.graveTend = Math.max(0, (s.flags.graveTend as number) - TEND_SECS);
      if ((s.flags.graveTend as number) <= 0) { b.status = hasRoom(b) ? '' : 'Full — build another cemetery'; if (!s.burials.length) sim.assignJobs(); }
      return true;
    case 'heal': {
      const patients = patientsOf(sim, b, v);
      if (patients.length) {
        const p = patients[Math.floor(sim.rand() * patients.length)];
        if (sim.rand() < Math.max(0.05, v.skills.healing / HEAL_CURE_DIV)) {
          p.sick = Math.max(0, p.sick - 1);
          if (p.sick === 0) sim.log(`${sim.fullName(p)} is well again, thanks to ${v.name}'s care.`);
        }
      }
      return true;
    }
  }
  return false;
}

/** Staff service buildings (called by assignJobs before leftover people become gardeners). */
export function assignServices(sim: Sim, fill: Fill) {
  const s = sim.s;
  updateWater(sim);
  const cems = built(sim, 'cemetery');
  for (const c of cems) c.graves ??= [];
  // One gravedigger, only while there is work: burials waiting, or the yearly tending of graves.
  const open = cems.filter((c) => c.quota > 0);
  let digAt: Building | undefined;
  if (s.burials.length) digAt = open.find(hasRoom);
  else if ((s.flags.graveTend as number) > 0) digAt = open.find((c) => c.graves!.length > 0);
  if (digAt) fill(digAt, 'gravedigger', 1);
  for (const c of cems) {
    if (!hasRoom(c)) c.status = 'Full — build another cemetery';
    else if (s.burials.length) c.status = `${s.burials.length} waiting for burial`;
    else if (c !== digAt && !c.status.startsWith('Full')) c.status = '';
  }
  for (const h of built(sim, 'healer')) fill(h, 'healer', h.quota);
}

/** End of season, before moods are computed: water coverage, unburied dead, etc. */
export function servicesSeason(sim: Sim) {
  const s = sim.s;
  const season = s.season % 4;
  const people = sim.present();
  seasonMood.clear();
  const addMood = (v: Villager, n: number) => seasonMood.set(v.id, Math.min(seasonMood.get(v.id) ?? 0, n)); // worst one counts
  updateWater(sim);

  // The healer: patients in reach sometimes recover a season sooner.
  for (const v of people) {
    if (v.sick <= 0) continue;
    const [skill] = careFor(sim, sim.bById(v.homeId));
    if (skill > 0 && v.job !== 'healer' && sim.rand() < skill / HEAL_SEASON_DIV) v.sick--;
  }

  // Bad water: houses with no well nearby drink from the stream.
  let dry = 0;
  for (const v of people) {
    const home = sim.bById(v.homeId);
    if (home && home.water === false) {
      dry++;
      if (v.sick <= 0 && sim.rand() < NO_WATER_SICK) { v.sick = 2; sim.log(`${sim.fullName(v)} fell sick from bad water.`); }
    }
  }
  if (dry) {
    const houses = new Set(people.filter((v) => sim.bById(v.homeId)?.water === false).map((v) => v.homeId)).size;
    s.stats.notes.push(`${houses} house${houses > 1 ? 's have' : ' has'} no well nearby.`);
  }

  // The unburied dead.
  const left: number[] = [];
  for (const id of s.burials) {
    const dead = sim.vById(id);
    if (!dead) continue;
    const n = (waited.get(id) ?? 0) + 1;
    for (const o of people) if (o.familyId === dead.familyId || o.id === dead.spouseId) addMood(o, UNBURIED_MOOD);
    for (const o of people) {
      if (o.homeId === dead.homeId && o.sick <= 0 && sim.rand() < UNBURIED_SICK) {
        o.sick = 2;
        sim.log(`${sim.fullName(o)} fell sick. ${sim.fullName(dead)} still lies unburied.`);
      }
    }
    if (n >= UNBURIED_MAX_SEASONS) {
      waited.delete(id);
      noteAtDeath.delete(id);
      sim.log(`${sim.fullName(dead)} was buried in a field outside the town, with no proper grave.`);
      s.stats.notes.push(`${sim.fullName(dead)} was buried without a grave.`);
      continue;
    }
    waited.set(id, n);
    left.push(id);
  }
  if (left.length) {
    s.stats.alert = true;
    s.stats.notes.push(`${left.length} of our dead still wait${left.length > 1 ? '' : 's'} for burial.${cemeteryWithRoom(sim) ? '' : ' The cemetery is full: build another.'}`);
  }
  s.burials = left;

  // No cemetery at all: families who lost someone have nowhere to bury them.
  if (deathsNoCemetery.size) {
    for (const o of people) if (deathsNoCemetery.has(o.familyId)) addMood(o, NO_CEMETERY_MOOD);
    s.stats.notes.push('The town has no cemetery. Families bury their dead where they can. Build one.');
    deathsNoCemetery.clear();
  }

  // Graves are tended once a year, from spring.
  if (season === 3) {
    const graves = built(sim, 'cemetery').reduce((n, c) => n + (c.graves?.length ?? 0), 0);
    s.flags.graveTend = Math.min(TEND_MAX, graves * TEND_PER_GRAVE);
  }
}

/** Added to a villager's mood target each season (e.g. no water nearby: negative). */
export function serviceMood(sim: Sim, v: Villager): number {
  const home = sim.bById(v.homeId);
  return (home && home.water === false ? NO_WATER_MOOD : 0) + (seasonMood.get(v.id) ?? 0);
}

/** Multiplier on the chance of dying of sickness or as an infant (healer nearby: below 1). */
export function healthFactor(sim: Sim, v: Villager): number {
  const [skill] = careFor(sim, sim.bById(v.homeId));
  return skill > 0 ? Math.max(HEALER_MIN_FACTOR, 1 - skill / HEALER_DIV) : 1;
}

/** Called when anyone dies (queue a burial, add a grave...). */
export function onDeathServices(sim: Sim, v: Villager) {
  const s = sim.s;
  if (!built(sim, 'cemetery').length) { deathsNoCemetery.add(v.familyId); return; }
  noteAtDeath.set(v.id, graveNote(sim, v));
  if (!s.burials.includes(v.id)) s.burials.push(v.id);
}
