// Money between families: apprentice fees to a master's family, and loans from the rich to the poor (with interest).
import type { Sim } from './sim';
import type { Family, Loan } from './types';
import { addTie } from './kinship';
import { foreclose } from './housing';

/** Fee a family pays each season to the family of the master teaching one of its children. */
export const APPRENTICE_FEE = 2;
/** Interest added to a loan each season (about 20% a year). */
const INTEREST = 0.05;
/** A family borrows when it has less than this per member at season's end; a lender keeps this much plus 8 a head. */
const BORROW_BELOW = 2, LEND_KEEP = 30;
/** Seasons a debt may go unpaid before the lender acts. */
const DEFAULT_AFTER = 6;

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;
function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
const fam = (sim: Sim, id: number) => sim.s.families.find((f) => f.id === id);

function move(from: Family, to: Family, a: number) {
  from.purse = r1(from.purse - a); from.spent = r1(from.spent + a);
  to.purse = r1(to.purse + a); to.earned = r1(to.earned + a);
}

/** End of each season, after wages: fees, loan payments and interest, new loans, defaults. */
export function financeSeason(sim: Sim, notes: string[]) {
  const s = sim.s;
  // Apprentice fees: a child learning from another family's master.
  let fees = 0;
  for (const v of sim.present()) {
    const m = sim.vById(v.masterId);
    if (!m || !m.alive || m.familyId === v.familyId) continue;
    const payer = fam(sim, v.familyId), payee = fam(sim, m.familyId);
    if (!payer || !payee) continue;
    const a = Math.min(APPRENTICE_FEE, Math.max(0, payer.purse));
    if (a > 0) { move(payer, payee, a); fees += a; }
  }
  if (fees >= 1) notes.push(`Apprentice fees: ${Math.round(fees)} ◎ paid to masters' families.`);

  // Loans: pay what can be spared, interest on the rest; a debt long unpaid is called in.
  s.loans ??= [];
  for (const l of [...s.loans]) {
    const lender = fam(sim, l.lender), debtor = fam(sim, l.borrower);
    if (!lender || !debtor || !members(sim, debtor).length) { s.loans.splice(s.loans.indexOf(l), 1); continue; } // the debt dies with the line
    if (!members(sim, lender).length) { s.loans.splice(s.loans.indexOf(l), 1); sim.log(`With the ${plural(lender.name)} gone, the ${plural(debtor.name)} owe nothing.`); continue; }
    const spare = Math.max(0, debtor.purse - 4 * members(sim, debtor).length);
    const pay = r1(Math.min(l.owed, spare * 0.5));
    if (pay >= 0.5) { move(debtor, lender, pay); l.owed = r1(l.owed - pay); l.late = 0; } else l.late++;
    if (l.owed < 0.5) { s.loans.splice(s.loans.indexOf(l), 1); sim.log(`The ${plural(debtor.name)} have paid off their debt to the ${plural(lender.name)}.`); continue; }
    l.owed = r1(l.owed * (1 + INTEREST));
    if (l.late >= DEFAULT_AFTER) callIn(sim, l, lender, debtor);
  }

  // New loans: a family with almost nothing borrows from the family best able to lend.
  const people = (f: Family) => members(sim, f).length;
  const borrowers = s.families.filter((f) => people(f) && f.headId != null && f.purse < BORROW_BELOW * people(f) && !s.loans!.some((l) => l.borrower === f.id));
  for (const d of s.gov?.type === 'commune' ? [] : borrowers) { // a commune shares, it doesn't lend
    if (sim.rand() > 0.5) continue;
    const lender = s.families.filter((f) => f !== d && people(f) && f.purse > LEND_KEEP + 8 * people(f))
      .sort((a, b) => b.purse / people(b) - a.purse / people(a))[0];
    if (!lender) break;
    const amount = Math.min(30, 6 * people(d), Math.floor(lender.purse - LEND_KEEP - 8 * people(lender)));
    if (amount < 5) continue;
    move(lender, d, amount);
    s.loans.push({ lender: lender.id, borrower: d.id, owed: amount, late: 0, since: s.season });
    sim.log(`The ${plural(d.name)} borrow ${amount} ◎ from the ${plural(lender.name)}.`);
  }
}

/** A debt left unpaid too long: the lender takes a house, or the families fall out. */
function callIn(sim: Sim, l: Loan, lender: Family, debtor: Family) {
  const s = sim.s;
  s.loans!.splice(s.loans!.indexOf(l), 1);
  const owned = s.buildings.filter((b) => b.kind === 'house' && b.built >= 1 && b.ownerId === debtor.id);
  // A house the debtors don't live in goes first (they keep their roof); else their home.
  const house = owned.find((b) => b.familyId !== debtor.id) ?? owned[0];
  if (house) {
    // If the creditors need room themselves, the debtors are turned out; else they stay on as tenants and pay rent.
    if (!foreclose(sim, lender, debtor, house)) {
      house.ownerId = lender.id;
      house.history += ` In Year ${sim.year} the ${plural(lender.name)} took it from the ${plural(debtor.name)} for an unpaid debt.`;
      sim.log(`The ${plural(lender.name)} take the ${house.name} from the ${plural(debtor.name)} for an unpaid debt of ${Math.round(l.owed)} ◎${house.familyId === debtor.id ? '; the ' + plural(debtor.name) + ' stay on and pay them rent' : ''}.`, true);
    }
  } else {
    sim.log(`The ${plural(debtor.name)} cannot pay the ${plural(lender.name)} ${Math.round(l.owed)} ◎. The debt is written off in bitterness.`, true);
  }
  addTie(sim, lender.id, debtor.id, -45);
}

/** What a family owes (as borrower) and is owed (as lender), for the Families tab. */
export function debtsOf(sim: Sim, f: Family): { owes: [number, number][]; lent: [number, number][] } {
  const loans = sim.s.loans ?? [];
  return {
    owes: loans.filter((l) => l.borrower === f.id).map((l) => [l.lender, Math.round(l.owed)]),
    lent: loans.filter((l) => l.lender === f.id).map((l) => [l.borrower, Math.round(l.owed)]),
  };
}

/** Grievance: commons families in debt to council families. */
export function debtToCouncil(sim: Sim, commonsIds: Set<number>, councilIds: Set<number>): number {
  return (sim.s.loans ?? []).filter((l) => commonsIds.has(l.borrower) && councilIds.has(l.lender)).length;
}
