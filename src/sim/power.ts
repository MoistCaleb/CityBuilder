// Wealth into power: family standing, the council, law reactions, feasts and gifts, the ruling family.
import type { Sim } from './sim';
import type { Family, PolicyKey, Villager } from './types';
import { familyTier, giveToTreasury } from './economy';
import { CRAFTS, LAWS } from './people';
import { ALLY, addTie, allies, fadeTies, tie } from './kinship';
import { ambitionOf } from './ambitions';
import { HELD, OPEN, changeGov, masterFamilies, voters } from './gov';
import { theocracyRuler } from './faith';

/** Seats on the council: the ruling family plus the next ones by standing. */
export const COUNCIL_SEATS = 3;
/** A rival must stand this much higher than the ruling family at year's end to take the seat. */
const OVERTAKE = 1.15;
/** How much a council family's favor moves when a law it likes or dislikes passes (the ruler's counts more). */
const LAW_FAVOR = 20;
/** A family spends for standing in autumn when its purse is above this (base + per member). */
const SPARE_BASE = 20, SPARE_PER_HEAD = 6;

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;

function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }

/** A family's standing: its silver, its skilled people, its size and the renown it has earned. */
export function standing(sim: Sim, f: Family): number {
  const vs = members(sim, f);
  if (!vs.length) return 0;
  let skill = 0;
  for (const v of vs) {
    if (v.age < 16) continue;
    const best = Math.max(...CRAFTS.map((t) => v.skills[t]));
    skill += best >= 75 ? 6 : best >= 40 ? 2 : 0;
  }
  const houses = sim.s.buildings.filter((b) => b.kind === 'house' && b.built >= 1 && b.ownerId === f.id).length;
  const lent = (sim.s.loans ?? []).filter((l) => l.lender === f.id).reduce((a, l) => a + l.owed, 0);
  return Math.round(Math.max(0, f.purse) * 0.25 + lent * 0.15 + skill + vs.length * 1.5 + houses * 5 + (f.renown ?? 0));
}

/** Influence: a family's standing plus a quarter of its allies' standing. Decides the ruling seat. */
export function influence(sim: Sim, f: Family): number {
  return Math.round(standing(sim, f) + allies(sim, f).reduce((a, o) => a + standing(sim, o) * 0.25, 0));
}

/** Families that can hold a seat: living members and an adult head. */
function eligible(sim: Sim) {
  return sim.s.families.filter((f) => (sim.vById(f.headId)?.age ?? 0) >= 16 && members(sim, f).length > 0);
}

/** The council, ruler first, then by standing. */
export function council(sim: Sim): Family[] {
  const s = sim.s;
  const t = s.gov?.type ?? 'chieftain';
  if (OPEN.includes(t)) return []; // no seats: every family votes
  // Who sits depends on the government: the best masters (guild), the richest (oligarchy), else standing.
  const masters = t === 'guild' ? masterFamilies(sim) : [];
  const score = t === 'guild' ? (f: Family) => (masters.includes(f) ? 1000 - masters.indexOf(f) * 10 : 0) + standing(sim, f) / 100
    : t === 'oligarchy' ? (f: Family) => f.purse : (f: Family) => standing(sim, f);
  const ranked = eligible(sim).sort((a, b) => score(b) - score(a));
  const ruler = ranked.find((f) => f.id === s.power?.rulerId);
  const rest = ranked.filter((f) => f !== ruler);
  return (ruler ? [ruler, ...rest] : rest).slice(0, COUNCIL_SEATS);
}

export function powerNewGame(sim: Sim) {
  sim.s.power = { rulerId: null, since: 0 };
}

/** How a family feels about a law option, from its place in the town: −1, 0 or +1. */
export function stance(sim: Sim, f: Family, key: PolicyKey, value: string): number {
  const tier = familyTier(sim, f);
  switch (key) {
    case 'wages':
      if (value === 'low') return tier === 'rich' ? 0 : -1;
      if (value === 'generous') return tier === 'rich' ? 0 : 1; // the rich worry for the treasury
      return 0;
    case 'tax':
      if (value === 'none') return tier === 'poor' ? 0 : 1;
      if (value === 'high') return -1;
      if (value === 'wealth') return tier === 'rich' ? -1 : tier === 'poor' ? 1 : 0;
      return 0;
    case 'prices':
      if (value === 'cheap') return tier === 'rich' ? 0 : 1;
      if (value === 'dear') return tier === 'rich' ? 0 : -1;
      return 0;
    case 'toll':
      if (value === 'high') return tier === 'poor' ? 0 : -1; // the families who sell are the ones who pay
      if (value === 'none') return tier === 'rich' ? 1 : 0;
      return 0;
    case 'relief':
      if (value === 'yes') return tier === 'poor' ? 1 : tier === 'rich' ? -1 : 0;
      return tier === 'poor' ? -1 : tier === 'rich' ? 1 : 0;
    case 'residence': {
      if (value !== 'larger') return 0;
      const sizes = eligible(sim).map((x) => members(sim, x).length).sort((a, b) => b - a);
      const n = members(sim, f).length;
      return n >= (sizes[1] ?? 0) ? 1 : n <= (sizes[sizes.length - 2] ?? 0) ? -1 : 0;
    }
  }
  return 0;
}

/** How the council would react to switching a law to this value: [family id, −1|0|+1] for each seat. */
export function reaction(sim: Sim, key: PolicyKey, value: string): [number, number][] {
  const cur = sim.s.policies[key] as string;
  return voters(sim).map((f) => [f.id, Math.max(-1, Math.min(1, stance(sim, f, key, value) - stance(sim, f, key, cur)))]);
}

/** Called just before a law changes: the council families welcome or resent it. */
export function onLawChange(sim: Sim, key: PolicyKey, value: string) {
  const s = sim.s;
  const pro: string[] = [], con: string[] = [];
  for (const [id, d] of reaction(sim, key, value)) {
    if (!d) continue;
    const f = s.families.find((x) => x.id === id)!;
    const w = id === s.power?.rulerId ? 1.5 : 1;
    f.favor = Math.max(-50, Math.min(50, (f.favor ?? 0) + d * LAW_FAVOR * w));
    (d > 0 ? pro : con).push(`the ${plural(f.name)}`);
  }
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  if (pro.length || con.length) {
    const label = (LAWS[key] as Record<string, { label: string }>)[value].label.toLowerCase();
    const parts = [pro.length ? `${pro.join(' and ')} welcome${pro.length === 1 ? 's' : ''} it` : '', con.length ? `${con.join(' and ')} resent${con.length === 1 ? 's' : ''} it` : ''].filter(Boolean);
    sim.log(`The council on ${label}: ${cap(parts.join('; '))}.`);
  }
}

/** Mood from how the family feels about the town's leadership: ±10 at most. */
export function powerMood(sim: Sim, v: Villager): number {
  const f = sim.s.families.find((x) => x.id === v.familyId);
  if (!f) return 0;
  const ruler = sim.s.power?.rulerId;
  const feud = ruler != null && ruler !== f.id && tie(sim, f.id, ruler) <= -ALLY ? -4 : 0; // ruled by their enemies
  return (f.favor ?? 0) * 0.2 + (sim.s.flags.feastSeason === sim.s.season ? 4 : 0) + feud;
}

/** End of each season: favor fades, renown fades slowly, rich families spend for standing, the seat can change hands. */
export function powerSeason(sim: Sim) {
  const s = sim.s;
  s.power ??= { rulerId: null, since: 0 };
  const season = s.season % 4;
  for (const f of s.families) {
    if (f.favor) f.favor = Math.abs(f.favor) < 1 ? 0 : r1(f.favor * 0.8);
    if (f.renown) f.renown = r1(f.renown * 0.94);
  }
  if (season === 2) spendForStanding(sim);

  if (season === 3) fadeTies(sim);
  const gt = s.gov?.type ?? 'chieftain';
  if (OPEN.includes(gt)) return; // no ruling family
  // Guild council and oligarchy: the first seat leads (the best master's family, the richest family).
  if (gt === 'guild' || gt === 'oligarchy') {
    const cur = s.families.find((f) => f.id === s.power!.rulerId);
    const seats = council(sim);
    const lead = gt === 'oligarchy' ? [...seats].sort((a, b) => b.purse - a.purse)[0] : masterFamilies(sim).find((f) => seats.includes(f)) ?? seats[0];
    if (lead && lead !== cur) { s.power!.rulerId = lead.id; s.power!.since = sim.year; if (cur) sim.log(`The ${plural(lead.name)} now lead the ${gt === 'guild' ? 'guild council' : 'ruling merchants'}.`); }
    return;
  }
  if (gt === 'elected') return; // the council elects (gov.ts)
  if (gt === 'theocracy') { theocracyRuler(sim); return; } // the priest's family leads
  const ranked = eligible(sim).sort((a, b) => influence(sim, b) - influence(sim, a));
  const top = ranked[0];
  const ruler = s.families.find((f) => f.id === s.power!.rulerId);
  const rulerOk = ruler && ranked.includes(ruler);
  if (!top) return;
  if (!rulerOk) {
    s.power.rulerId = top.id; s.power.since = sim.year;
    if (ruler && s.gov?.type === 'lord') { changeGov(sim, sim.rand() < 0.5 ? 'elected' : 'chieftain', `The lord's line, the ${plural(ruler.name)}, is gone; the title dies with it.`); }
    if (ruler && s.gov?.type === 'tyrant') { changeGov(sim, 'chieftain', `The tyrant's line, the ${plural(ruler.name)}, is gone. The town breathes again.`); }
    if (ruler) sim.log(`With the ${plural(ruler.name)} fallen away, the ${plural(top.name)} now lead the town.`, true);
    else if (s.season > 0) sim.log(`The ${plural(top.name)} are the leading family of the town.`, true);
    return;
  }
  if (season === 3 && !HELD.includes(gt) && top !== ruler && influence(sim, top) > influence(sim, ruler!) * OVERTAKE) { // a lord's seat is inherited, not won
    s.power.rulerId = top.id; s.power.since = sim.year + 1;
    ruler!.favor = Math.max(-50, (ruler!.favor ?? 0) - 15);
    if (tie(sim, top.id, ruler!.id) < ALLY) addTie(sim, top.id, ruler!.id, -20); // allies hand over in peace
    sim.log(`The ${plural(top.name)} overtake the ${plural(ruler!.name)} and now lead the town.`, true);
    s.stats.notes.push(`The ${plural(top.name)} now lead the town.`);
  }
}

/** Autumn: a family with silver to spare holds a feast or gives to the town, and gains renown. */
function spendForStanding(sim: Sim) {
  const s = sim.s;
  const pop = sim.present().length;
  for (const f of eligible(sim)) {
    const n = members(sim, f).length;
    const amb = ambitionOf(sim, f);
    if (amb === 'wealth' || f.purse < SPARE_BASE + SPARE_PER_HEAD * n || sim.rand() > (amb === 'power' ? 0.8 : 0.5)) continue; // the thrifty save
    if (sim.rand() < (amb === 'kin' ? 0.8 : 0.5) && s.flags.feastSeason !== s.season) {
      const cost = Math.min(Math.round(f.purse * 0.35), 10 + 2 * pop);
      giveToTreasury(sim, f, cost); // the food and ale come from the town store
      f.renown = r1((f.renown ?? 0) + cost * 0.4);
      s.flags.feastSeason = s.season;
      sim.log(`The ${plural(f.name)} hold a harvest feast for the whole town (${cost} ◎).`, true);
    } else {
      const cost = Math.round(f.purse * 0.3);
      giveToTreasury(sim, f, cost);
      f.renown = r1((f.renown ?? 0) + cost * 0.5);
      sim.log(`The ${plural(f.name)} give ${cost} ◎ to the town treasury.`, true);
    }
  }
}
