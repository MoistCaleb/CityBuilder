// Houses and rent: houses belong to the town or to a family; tenants pay rent; families with spare silver buy houses.
import type { Sim } from './sim';
import type { Building, Family } from './types';
import { familyTier, giveToTreasury } from './economy';
import { ambitionOf } from './ambitions';

/** Rent a tenant family pays its landlord (a family or the town) each season, per house. */
export const RENT = 2;
/** What a family pays the town for a house. */
export const HOUSE_PRICE = 45;
/** A family buys only with this much left over afterwards (base + per member). */
const KEEP_BASE = 15, KEEP_PER_HEAD = 5;

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;

function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
const houses = (sim: Sim) => sim.s.buildings.filter((b) => b.kind === 'house' && b.built >= 1);

/** Who owns a house: a family, or null for the town. */
export function ownerOf(sim: Sim, b: Building): Family | null {
  return b.ownerId == null ? null : sim.s.families.find((f) => f.id === b.ownerId) ?? null;
}
/** Houses a family owns. */
export function owned(sim: Sim, f: Family): Building[] {
  return houses(sim).filter((b) => b.ownerId === f.id);
}

/** New game: the founding families own the houses they live in. Houses the town builds later belong to the town. */
export function propertyNewGame(sim: Sim) {
  for (const b of houses(sim)) b.ownerId = b.familyId ?? null;
}

/** End of each season: tenants pay rent; in autumn, families with spare silver buy houses; ownerless houses go to the town. */
export function propertySeason(sim: Sim, notes: string[]) {
  const s = sim.s;
  // A line that ended leaves its houses to the town.
  for (const b of houses(sim)) {
    const o = ownerOf(sim, b);
    if (b.ownerId != null && (!o || !members(sim, o).length)) b.ownerId = null;
  }
  // Rent (none in a commune: houses are shared)
  if (s.gov?.type === 'commune') return; // and nobody buys or sells houses
  let toTown = 0, toFamilies = 0;
  for (const b of houses(sim)) {
    if (b.familyId == null || b.familyId === b.ownerId) continue;
    const tenant = s.families.find((f) => f.id === b.familyId);
    if (!tenant || !members(sim, tenant).length) continue;
    const owner = ownerOf(sim, b);
    const rent = Math.min(RENT, Math.max(0, tenant.purse));
    if (rent <= 0) continue;
    if (owner) {
      tenant.purse = r1(tenant.purse - rent); tenant.spent = r1(tenant.spent + rent);
      owner.purse = r1(owner.purse + rent); owner.earned = r1(owner.earned + rent);
      toFamilies += rent;
    } else {
      tenant.purse = r1(tenant.purse - rent); tenant.spent = r1(tenant.spent + rent);
      s.treasury = r1(s.treasury + rent);
      s.ledger.rent = r1((s.ledger.rent ?? 0) + rent);
      toTown += rent;
    }
  }
  if (toFamilies >= 1) notes.push(`Rent: ${Math.round(toFamilies)} ◎ to landlord families${toTown >= 1 ? `, ${Math.round(toTown)} ◎ to the town` : ''}.`);
  if (s.season % 4 === 2) buyHouses(sim);
}

/** Autumn: a family with silver to spare buys the town house it lives in, or another town house to let. One sale a year. */
function buyHouses(sim: Sim) {
  const s = sim.s;
  const fams = s.families.filter((f) => f.headId != null && members(sim, f).length)
    .sort((a, b) => b.purse / members(sim, b).length - a.purse / members(sim, a).length);
  for (const f of fams) {
    const n = members(sim, f).length;
    if (f.purse - HOUSE_PRICE < KEEP_BASE + KEEP_PER_HEAD * n || sim.rand() > (ambitionOf(sim, f) === 'wealth' ? 0.85 : 0.45)) continue;
    const home = houses(sim).find((b) => b.familyId === f.id && b.ownerId == null);
    const target = home ?? houses(sim).find((b) => b.ownerId == null && b.familyId !== f.id);
    if (!target) continue;
    giveToTreasury(sim, f, HOUSE_PRICE);
    s.ledger.gifts = r1((s.ledger.gifts ?? 0) - HOUSE_PRICE); // not a gift: book it as a house sale
    s.ledger.houses = r1((s.ledger.houses ?? 0) + HOUSE_PRICE);
    target.ownerId = f.id;
    target.history += ` In Year ${sim.year} the ${plural(f.name)} bought it from the town.`;
    const tenant = target.familyId != null && target.familyId !== f.id ? s.families.find((x) => x.id === target.familyId) : null;
    sim.log(target === home
      ? `The ${plural(f.name)} buy their house from the town (${HOUSE_PRICE} ◎).`
      : `The ${plural(f.name)} buy ${target.name.toLowerCase().startsWith('empty') ? 'an empty house' : `the ${target.name}`} from the town to let${tenant ? `: the ${plural(tenant.name)} now pay them rent` : ''} (${HOUSE_PRICE} ◎).`, !home);
    return;
  }
}

/** Can this family pay this much and still keep a reserve (base + per member)? */
export function canSpare(sim: Sim, f: Family, amount: number, heads = members(sim, f).length) {
  return f.purse - amount >= KEEP_BASE + KEEP_PER_HEAD * Math.max(1, heads);
}

/**
 * A family moves into a house that isn't theirs (it stood empty): it buys it if it can spare the silver, else rents.
 * Town houses are bought from the treasury; a family landlord that isn't rich may sell (half the time), else lets it.
 * Returns a few words for the chronicle ("bought from the town", "renting from the Cobbs"), or '' for their own house.
 */
export function takeHouse(sim: Sim, f: Family, house: Building): string {
  const s = sim.s;
  if (house.ownerId === f.id) return '';
  if (s.gov?.type === 'commune') return 'the commune shares it';
  const owner = ownerOf(sim, house);
  if (!owner) {
    if (canSpare(sim, f, HOUSE_PRICE)) {
      giveToTreasury(sim, f, HOUSE_PRICE);
      s.ledger.gifts = r1((s.ledger.gifts ?? 0) - HOUSE_PRICE); // a house sale, not a gift
      s.ledger.houses = r1((s.ledger.houses ?? 0) + HOUSE_PRICE);
      house.ownerId = f.id;
      house.history += ` In Year ${sim.year} the ${plural(f.name)} bought it from the town.`;
      return `bought from the town for ${HOUSE_PRICE} ◎`;
    }
    return `renting from the town, ${RENT} ◎ a season`;
  }
  if (familyTier(sim, owner) !== 'rich' && canSpare(sim, f, HOUSE_PRICE) && sim.rand() < 0.5) {
    f.purse = r1(f.purse - HOUSE_PRICE); f.spent = r1(f.spent + HOUSE_PRICE);
    owner.purse = r1(owner.purse + HOUSE_PRICE); owner.earned = r1(owner.earned + HOUSE_PRICE);
    house.ownerId = f.id;
    house.history += ` In Year ${sim.year} the ${plural(f.name)} bought it from the ${plural(owner.name)}.`;
    return `bought from the ${plural(owner.name)} for ${HOUSE_PRICE} ◎`;
  }
  return `renting from the ${plural(owner.name)}, ${RENT} ◎ a season`;
}

/** Grievance: commons families paying rent to council families. */
export function rentToCouncil(sim: Sim, commonsIds: Set<number>, councilIds: Set<number>): number {
  return houses(sim).filter((b) => b.familyId != null && commonsIds.has(b.familyId) && b.ownerId != null && councilIds.has(b.ownerId)).length;
}
