// Captives (GAME_DESIGN 12.8): men taken in war can be kept in the town as a family, bonded (they work without
// wages) or free. They bring their homeland's craft, and their loyalty lies at home at first. Each season it moves:
// up with marriages into the town's families, faith, fair wages and children born here; down while bonded or at war
// with their homeland. Disloyal captive men desert when the town fights their homeland, and in time a disloyal captive
// family may rise to restore its homeland's claim: put down, let go home, or won over. Once loyal, with the first
// generation gone, they are townsfolk.
import type { Sim } from './sim';
import type { Family, FamilyView, Job, Neighbour, TownId, Villager } from './types';
import { familyComes } from './lineage';
import { priestOf } from './faith';

/** What each town's people are known for: captives come with it. */
export const CRAFT: Record<TownId, Job> = { wulfstead: 'smith', brackwater: 'builder', coldridge: 'woodcutter', eastmere: 'baker' };
const START_SKILL = 40;
const DESERT_BELOW = 40; // captive men this disloyal go over to their homeland in a war against it
const RISE_BELOW = 25;
const SETTLED = 80; // loyal enough, the first generation gone: townsfolk

const members = (sim: Sim, f: Family) => sim.present().filter((v) => v.familyId === f.id);
const townName = (sim: Sim, id: TownId) => sim.s.region?.towns.find((t) => t.id === id)?.name ?? id;
export const captiveFamilies = (sim: Sim) => sim.s.families.filter((f) => f.origin && members(sim, f).length);

/** Keep captives from a town (the war-captives card). False if there is no room. */
export function keepCaptives(sim: Sim, n: Neighbour, bonded: boolean): boolean {
  return familyComes(sim, `as captives from ${n.name}`, { origin: n.id, trade: CRAFT[n.id], bonded, skill: START_SKILL });
}

/** Bonded families work without wages (economy.ts). */
export function isBonded(sim: Sim, v: Villager) {
  return v.familyId != null && !!sim.s.families.find((f) => f.id === v.familyId)?.bonded;
}

/** What moves a captive family's loyalty this season, as [amount, reason]. */
export function loyaltyParts(sim: Sim, f: Family): [number, string][] {
  const s = sim.s, ms = members(sim, f), out: [number, string][] = [];
  if (f.bonded) out.push([-5, 'held in bond']);
  else out.push([1, 'free folk']);
  const wed = ms.filter((v) => v.spouseId != null && sim.vById(v.spouseId)?.familyId !== f.id && !sim.s.families.find((o) => o.id === sim.vById(v.spouseId!)?.familyId)?.origin).length;
  if (wed) out.push([4 * wed, `married into the town (${wed})`]);
  const born = ms.filter((v) => s.season - v.age * 4 >= (f.since ?? s.season)).length; // born since they came
  if (born) out.push([Math.min(4, born), 'children born in the town']);
  if (priestOf(sim) && ms.some((v) => v.traits.includes('Devout'))) out.push([3, 'they pray with the town']);
  if (!f.bonded && s.policies.wages !== 'low') out.push([1, 'fair wages']);
  if (s.policies.relief === 'yes' && f.purse < 5) out.push([1, 'poor relief']);
  if (s.war && s.war.town === f.origin) out.push([-8, `at war with ${townName(sim, f.origin!)}`]);
  const home = s.region?.towns.find((t) => t.id === f.origin);
  if (home && (home.pacts.marriage || home.pacts.trade)) out.push([1, `friends with ${home.name}`]);
  return out;
}

/** End of each season: captive loyalty moves; the loyal become townsfolk; the disloyal may rise. */
export function captivesSeason(sim: Sim) {
  const s = sim.s;
  for (const f of captiveFamilies(sim)) {
    const d = loyaltyParts(sim, f).reduce((a, [n]) => a + n, 0);
    f.loyalty = Math.max(0, Math.min(100, (f.loyalty ?? 15) + d));
    const firstGen = members(sim, f).some((v) => s.season - v.age * 4 < (f.since ?? 0));
    if (f.loyalty >= SETTLED && !firstGen && !f.bonded) {
      sim.log(`The ${f.name} family, once captives from ${townName(sim, f.origin!)}, are townsfolk now: their children know no other home.`, true);
      f.origin = undefined; f.loyalty = undefined;
    }
  }
  if (s.cards.some((c) => c.id.startsWith('cap-')) || s.war) return;
  // A restoration rising: a disloyal captive family, some years in the town, with men to fight.
  const f = captiveFamilies(sim).find((x) => (x.loyalty ?? 0) < RISE_BELOW && s.season - (x.since ?? s.season) >= 12 && fighters(sim, x).length >= 2);
  if (f && sim.rand() < 0.15) risingCard(sim, f);
}

const fighters = (sim: Sim, f: Family) => members(sim, f).filter((v) => v.male && v.age >= 16 && v.age <= 50);

function risingCard(sim: Sim, f: Family) {
  const s = sim.s, home = townName(sim, f.origin!), men = fighters(sim, f).length;
  sim.stopSkip(`The ${f.name} family rises`);
  s.cards.push({
    id: `cap-rise-${f.id}`, kind: 'decision', title: `The ${f.name} family rises`, people: fighters(sim, f).map((v) => v.id),
    body: `<p>The ${f.name} family never forgot ${home}. Tonight their ${men} men took up arms in the name of ${home}'s old claim, and call on the town to let them go, with what they say is theirs.</p><p>Their loyalty to the town: <b>${Math.round(f.loyalty ?? 0)}</b> of 100.</p>`,
    options: [
      { id: 'crush', label: 'Put it down', hint: 'The levy against their men. Blood will be spilled, and the other captives will not forget it.' },
      { id: 'go', label: `Let them go home to ${home}`, hint: 'They leave with their goods; their house stands empty.' },
      { id: 'amends', label: f.bonded ? 'Free them and make amends (20 ◎)' : 'Make amends (20 ◎)', hint: s.treasury >= 20 ? 'Silver for the family, and their grievances heard.' : "The treasury hasn't enough." },
    ],
  });
}

export function decideCaptives(sim: Sim, cardId: string, option: string): boolean {
  if (!cardId.startsWith('cap-')) return false;
  const s = sim.s, [, kind, id] = cardId.split('-');
  const f = s.families.find((x) => x.id === Number(id));
  if (!f || kind !== 'rise') return true;
  const home = f.origin ? townName(sim, f.origin) : 'their homeland';
  const n = s.region?.towns.find((t) => t.id === f.origin);
  if (option === 'amends' && s.treasury >= 20) {
    s.treasury -= 20; f.purse += 20; f.bonded = false; f.loyalty = Math.min(100, (f.loyalty ?? 0) + 30);
    sim.log(`The town hears the ${f.name} family out, frees them of any bond and pays them 20 ◎. They lay down their arms.`, true);
    return true;
  }
  if (option === 'crush' || option === 'amends') {
    const theirs = fighters(sim, f), ours = sim.present().filter((v) => v.male && v.age >= 16 && v.age <= 50 && v.familyId !== f.id && !v.away).length;
    if (ours >= theirs.length * 1.5) {
      const dead = theirs.slice(0, Math.max(1, Math.round(theirs.length * 0.4)));
      for (const v of dead) sim.die(v, 'the rising of the ' + f.name + 's');
      f.loyalty = 10; f.bonded = true;
      for (const o of captiveFamilies(sim)) if (o !== f) o.loyalty = Math.max(0, (o.loyalty ?? 0) - 10);
      if (n) n.grudge += 8;
      sim.log(`The levy puts down the ${f.name} rising. ${dead.map((v) => v.name).join(' and ')} ${dead.length > 1 ? 'are' : 'is'} killed; the rest are put back in bond.`, true);
      return true;
    }
    sim.log(`The levy is too few to stop them: the ${f.name} family fights its way out of the town toward ${home}.`, true);
  }
  // They go home.
  for (const v of members(sim, f)) sim.sendAway(v);
  if (n) { n.pop += members(sim, f).length; n.opinion = Math.min(100, n.opinion + 5); }
  sim.log(`The ${f.name} family leaves the town for ${home}.`, true);
  return true;
}

/** Captive men disloyal enough to go over to their homeland, when the town fights it. */
export function deserters(sim: Sim, from: TownId, men: Villager[]): Villager[] {
  return men.filter((v) => { const f = sim.s.families.find((x) => x.id === v.familyId); return f?.origin === from && (f.loyalty ?? 0) < DESERT_BELOW; });
}

/** Free a bonded family (from the family card). */
export function freeFamily(sim: Sim, famId: number) {
  const f = sim.s.families.find((x) => x.id === famId);
  if (!f?.bonded) return;
  f.bonded = false; f.loyalty = Math.min(100, (f.loyalty ?? 0) + 10);
  sim.log(`The town frees the ${f.name} family from bond: they will be paid for their work from now on.`, true);
}

/** For the family card. */
export function captiveView(sim: Sim, f: Family): FamilyView['captive'] {
  if (!f.origin) return undefined;
  return { from: townName(sim, f.origin), loyalty: Math.round(f.loyalty ?? 0), bonded: !!f.bonded, why: loyaltyParts(sim, f).map(([d, t]) => `${d > 0 ? '+' : ''}${d} ${t}`) };
}
