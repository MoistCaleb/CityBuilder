// Care inside the family: elders retire and are kept by their kin; households with no one of working age move in with
// relatives; families left without an earner are helped by the families they are tied to.
import type { Sim } from './sim';
import type { Family, Villager } from './types';
import { HOUSE_CAP } from './data';
import { allies } from './kinship';
import { moveTo } from './people';

/** From this age people stop working (unless they are teaching an apprentice) and tend the garden; their family keeps them. */
export const RETIRE_AGE = 64;
/** Working age, for "does this household have an earner". */
const WORK_MIN = 16;

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;
function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
const working = (v: Villager) => v.age >= WORK_MIN && v.age < RETIRE_AGE && v.job !== 'envoy';

/** Retired: old, and not teaching anyone. */
export function retired(sim: Sim, v: Villager): boolean {
  return v.age >= RETIRE_AGE && !sim.present().some((a) => a.masterId === v.id);
}

/** Families tied to this one: allies, its parent or branch families, and the families its members were born into or married into. */
export function kinFamilies(sim: Sim, f: Family): Family[] {
  const s = sim.s;
  const ids = new Set<number>(allies(sim, f).map((o) => o.id));
  if (f.branchOf != null) ids.add(f.branchOf);
  for (const o of s.families) if (o.branchOf === f.id) ids.add(o.id);
  for (const v of members(sim, f)) if (v.bornFamilyId !== f.id) ids.add(v.bornFamilyId);
  for (const v of sim.present()) if (v.bornFamilyId === f.id && v.familyId !== f.id) ids.add(v.familyId);
  ids.delete(f.id);
  return s.families.filter((o) => ids.has(o.id) && members(sim, o).length > 0);
}

/** Spring: a household with nobody of working age moves in with relatives who have room. */
export function gatherHouseholds(sim: Sim) {
  const s = sim.s;
  const occ = (id: number) => sim.present().filter((v) => v.homeId === id);
  for (const b of s.buildings) {
    if (b.kind !== 'house' || b.familyId == null) continue;
    const here = occ(b.id);
    if (!here.length || here.some(working) || here.some((v) => v.job === 'envoy' || v.job === 'trader')) continue;
    const fam = s.families.find((f) => f.id === b.familyId);
    if (!fam) continue;
    // Their own family's other houses first, then kin.
    const fits = (h: { id: number }) => occ(h.id).length + here.length <= HOUSE_CAP && occ(h.id).some(working);
    const own = s.buildings.filter((h) => h !== b && h.kind === 'house' && h.familyId === fam.id && fits(h));
    const kinIds = new Set(kinFamilies(sim, fam).map((f) => f.id));
    const kin = s.buildings.filter((h) => h !== b && h.kind === 'house' && h.familyId != null && kinIds.has(h.familyId) && fits(h));
    const to = own[0] ?? kin[0];
    if (!to) continue;
    moveTo(sim, here, to);
    const host = s.families.find((f) => f.id === to.familyId);
    const names = here.map((v) => v.name);
    const who = names.length > 2 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join(' and ');
    sim.log(`With no one left to earn, ${who} ${fam.name} move in with ${host && host !== fam ? `their kin the ${plural(host.name)}` : 'family'} at the ${to.name}.`);
    return; // one move a season keeps the chronicle readable
  }
}

/** End of each season, after wages: a family with no earner and little silver is helped by its kin families. */
export function careSeason(sim: Sim, notes: string[]) {
  const s = sim.s;
  const helped: string[] = [];
  for (const f of s.families) {
    const vs = members(sim, f);
    if (!vs.length || vs.some(working) || f.purse >= 4 * vs.length) continue;
    for (const k of kinFamilies(sim, f)) {
      const kn = members(sim, k).length;
      const spare = k.purse - (15 + 5 * kn);
      if (spare <= 2) continue;
      const a = r1(Math.min(spare * 0.5, 3 * vs.length, 4 * vs.length - f.purse));
      if (a < 1) continue;
      k.purse = r1(k.purse - a); k.spent = r1(k.spent + a);
      f.purse = r1(f.purse + a); f.earned = r1(f.earned + a);
      helped.push(`the ${plural(k.name)} help the ${plural(f.name)} (${Math.round(a)} ◎)`);
      if (f.purse >= 4 * vs.length) break;
    }
  }
  if (helped.length) notes.push(`Kin care: ${helped.slice(0, 2).join('; ')}${helped.length > 2 ? `; and ${helped.length - 2} more` : ''}.`);
}
