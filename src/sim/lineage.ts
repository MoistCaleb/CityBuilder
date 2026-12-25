// New families: big families split into branches, and newcomers settle in a prosperous town.
import type { Sim } from './sim';
import type { Family, Job, TownId, Villager } from './types';
import { BOY_NAMES, EAST_EDGE, GIRL_NAMES, JOB_TRADE, TRAITS, EARNED_TRAITS } from './data';
import { heirOf, occupants } from './people';
import { TRADES } from './types';
import { BRANCH_TIE } from './kinship';
import { landForNewcomers, newcomerSite, plotWhere } from './housing';
import { takeHouse } from './property';
/** Chance a year that a family comes along the road to an empty house, by the wage law: good pay draws people. */
const NEWCOMERS = { low: 0.15, fair: 0.4, generous: 0.7 };

/** Above this many living families, no branches split off and nobody new settles. */
const MAX_FAMILIES = 9;
/** A family this big (living members) may put out a branch. */
const BRANCH_SIZE = 8;
/** Surnames for branches and newcomers (by-names from places and trades). */
const SURNAMES = ['Brook', 'Hill', 'Wells', 'Green', 'Carter', 'Ashby', 'Croft', 'Fletcher', 'Hayward', 'Mercer', 'Rowe', 'Shaw',
  'Tanner', 'Webb', 'Wood', 'Yates', 'Lacey', 'Pike', 'Dunn', 'Bell', 'Fuller', 'Marsh', 'Reeve', 'Stokes'];
const COLORS = ['#a0522d', '#c27c9a', '#4f9e6e', '#9a8c3a', '#6a6fb8', '#b84f4f', '#3f8fa8', '#8a6a4a', '#7aa83f', '#a86ad0', '#d07f3a', '#5c7d6b'];
const NEWCOMER_TRADES: Job[] = ['farmer', 'farmer', 'woodcutter', 'miller', 'baker', 'builder'];

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;

function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
function living(sim: Sim) { return sim.s.families.filter((f) => members(sim, f).length > 0); }

function newFamily(sim: Sim, trade: Job, purse: number, branchOf?: number): Family {
  const s = sim.s;
  const used = new Set(s.families.map((f) => f.name));
  const free = SURNAMES.filter((n) => !used.has(n));
  const name = free.length ? free[Math.floor(sim.rand() * free.length)] : `${SURNAMES[Math.floor(sim.rand() * SURNAMES.length)]}-${s.families.length}`;
  const colorsUsed = new Set(living(sim).map((f) => f.color));
  const color = COLORS.find((c) => !colorsUsed.has(c)) ?? COLORS[s.families.length % COLORS.length];
  const f: Family = { id: Math.max(6, ...s.families.map((x) => x.id)) + 1, name, color, trade, headId: null, purse: r1(purse), garden: 0, earned: 0, spent: 0, branchOf };
  s.families.push(f);
  return f;
}

/** Spring: a big family's married younger member, already living in a house of their own, founds a branch. */
export function branchFamilies(sim: Sim) {
  const s = sim.s;
  if (living(sim).length >= MAX_FAMILIES) return;
  const bren = sim.bren(), app = sim.apprentice();
  const inCard = new Set(s.cards.flatMap((c) => c.people ?? []));
  for (const fam of living(sim)) {
    const vs = members(sim, fam);
    if (vs.length < BRANCH_SIZE) continue;
    const head = sim.vById(fam.headId);
    const heir = heirOf(sim, fam, head);
    const keep = new Set([head?.id, heir?.id, head?.spouseId, heir?.spouseId, bren?.id, app?.id]);
    // A married couple of the family with a house (not the head's) to themselves and their children.
    const founder = vs.filter((v) => v.age >= 20 && v.spouseId != null && !keep.has(v.id) && !inCard.has(v.id) && v.job !== 'envoy' && v.job !== 'trader')
      .find((v) => {
        const house = sim.bById(v.homeId);
        if (!house || house.kind !== 'house' || house.id === head?.homeId) return false;
        const sp = sim.vById(v.spouseId);
        if (!sp?.alive || sp.gone || sp.homeId !== v.homeId) return false;
        return occupants(sim, house.id).every((o) => o.id === v.id || o.id === sp.id || o.parents.includes(v.id));
      });
    if (!founder || sim.rand() > 0.5) continue;
    const house = sim.bById(founder.homeId)!;
    const movers = occupants(sim, house.id).filter((o) => o.familyId === fam.id || o.id === founder.spouseId);
    const share = r1(Math.max(0, fam.purse) * (movers.length / vs.length) * 0.6);
    const trade = founder.job && JOB_TRADE[founder.job] ? founder.job : fam.trade;
    const nf = newFamily(sim, trade, share, fam.id);
    fam.purse = r1(fam.purse - share);
    nf.favor = fam.favor ?? 0;
    (s.ties ??= {})[`${fam.id}-${nf.id}`] = BRANCH_TIE; // kin stand together (new id is always the larger)
    for (const v of movers) v.familyId = nf.id;
    nf.headId = founder.id;
    house.familyId = nf.id;
    if (house.ownerId === fam.id) house.ownerId = nf.id; // the branch keeps the house it lives in
    house.name = `${nf.name} house`;
    house.history += ` In Year ${sim.year} ${founder.name} of the ${plural(fam.name)} took the name ${nf.name} here and founded a family of their own.`;
    sim.log(`${founder.name} of the ${plural(fam.name)} founds a branch: the ${plural(nf.name)}, with ${share} ◎ of the family's silver.`, true);
    s.stats.notes.push(`A new family: the ${plural(nf.name)}, a branch of the ${plural(fam.name)}.`);
    return; // one a year
  }
}

/**
 * Spring: if the town is doing well and a house stands empty, or there is land in a housing zone that nobody in town
 * is waiting for, a family from the road may settle (in the empty house, or on a plot they build on).
 */
export function newcomers(sim: Sim) {
  const s = sim.s;
  if (living(sim).length >= MAX_FAMILIES) return;
  const empty = s.buildings.find((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null);
  if (!empty && !landForNewcomers(sim)) return;
  const people = sim.present();
  const mood = people.length ? people.reduce((a, v) => a + v.mood, 0) / people.length : 0;
  if (mood < 50 || people.some((v) => v.hungry > 0) || (s.unrest?.stage ?? 0) >= 2 || sim.rand() > NEWCOMERS[s.policies.wages]) return;
  familyComes(sim);
}

/** A family comes along the road and settles (an empty house, else a plot to build on). `from`: where they came from, for the chronicle. */
/** opts: captives (captives.ts) come from a town, with its craft, bonded or free. */
export function familyComes(sim: Sim, from = '', opts?: { origin: TownId; trade: Job; bonded: boolean; skill: number }): boolean {
  const s = sim.s;
  if (living(sim).length >= MAX_FAMILIES) return false;
  const empty = s.buildings.find((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null);
  const land = !!empty || landForNewcomers(sim);
  // Captives with nowhere to go lodge with the richest family until land is zoned (they look for a plot then).
  const host = !land && opts ? s.buildings.filter((b) => b.kind === 'house' && b.built >= 1 && b.familyId != null).sort((a, b) => (s.families.find((f) => f.id === b.familyId)?.purse ?? 0) - (s.families.find((f) => f.id === a.familyId)?.purse ?? 0))[0] : undefined;
  if (!land && !host) return false;
  const people = sim.present();
  const trade = opts?.trade ?? NEWCOMER_TRADES[Math.floor(sim.rand() * NEWCOMER_TRADES.length)];
  const f = newFamily(sim, trade, opts ? 2 : 10 + Math.floor(sim.rand() * 25));
  f.since = s.season;
  if (opts) { f.origin = opts.origin; f.loyalty = 15; f.bonded = opts.bonded; }
  const house = empty ?? host ?? newcomerSite(sim, f);
  if (host && !empty) { const hs = s.housing; if (hs && !hs.displaced.includes(f.id)) hs.displaced.push(f.id); }
  if (!house) return false;
  if (empty) {
    house.familyId = f.id;
    house.name = `${f.name} house`;
    house.history += ` In Year ${sim.year} the ${plural(f.name)} came along the road and made it their home.`;
  }
  const living_ = new Set(people.map((v) => v.name));
  const pick = (pool: string[]) => { const free = pool.filter((n) => !living_.has(n)); const l = free.length ? free : pool; const n = l[Math.floor(sim.rand() * l.length)]; living_.add(n); return n; };
  const t = JOB_TRADE[trade];
  const mk = (male: boolean, age: number) => {
    const v = sim.makeVillager(s.nextId++, pick(male ? BOY_NAMES : GIRL_NAMES), f.id, male, age, house.id);
    v.x = EAST_EDGE.x; v.z = EAST_EDGE.z;
    v.plan = [sim.walkB(house)];
    const traits = Object.keys(TRAITS).filter((t) => !EARNED_TRAITS.includes(t));
    if (age >= 14) v.traits = [traits[Math.floor(sim.rand() * traits.length)]];
    return v;
  };
  const a = mk(true, 24 + Math.floor(sim.rand() * 14));
  const b = mk(false, a.age - 2 + Math.floor(sim.rand() * 4));
  a.spouseId = b.id; b.spouseId = a.id;
  if (t) { a.skills[t] = (opts ? opts.skill : 25) + Math.floor(sim.rand() * 30); b.skills[t] = 15 + Math.floor(sim.rand() * 25); }
  for (const tr of TRADES) if (!t || tr !== t) { if (sim.rand() < 0.3) a.skills[tr] = Math.max(a.skills[tr], 10 + Math.floor(sim.rand() * 15)); }
  const kids = Math.floor(sim.rand() * 3);
  for (let i = 0; i < kids; i++) { const c = mk(sim.rand() < 0.5, 1 + Math.floor(sim.rand() * 12)); c.parents = [a.id, b.id]; }
  f.headId = a.id;
  const terms = empty ? takeHouse(sim, f, empty) : '';
  if (opts) sim.log(`The ${plural(f.name)}, ${trade === 'builder' ? 'builders' : `a ${trade}'s family`}, are brought into the town ${from}${opts.bonded ? ', bonded to work without wages' : ', to live as free folk'}. They ${empty ? 'are given the empty house' : host ? `lodge with the ${s.families.find((x) => x.id === host.familyId)?.name ?? ''} family until land is zoned for them` : `stake out a plot ${plotWhere(sim, f)}`}.`, true);
  else sim.log(`The ${plural(f.name)}, ${trade === 'builder' ? 'builders' : `a ${trade}'s family`}, come along the road${from ? ` ${from}` : ''} and ${empty ? `settle in the empty house${terms ? ` (${terms})` : ''}` : `stake out a plot ${plotWhere(sim, f)} to build on`}.`, true);
  s.stats.notes.push(`Newcomers: the ${plural(f.name)} settle in town.`);
  sim.moment({ v: a.id }, `The ${plural(f.name)} arrive`, 'family', 'joy');
  return true;
}
