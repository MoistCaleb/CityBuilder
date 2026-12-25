// The commons and unrest: families outside the council grow restless; grumbling → petition → strike → uprising.
import { tavernUnrest } from './tavern';
import { meddleUnrest } from './region';
import type { Sim } from './sim';
import type { Family, PolicyKey, Villager } from './types';
import { familyTier, wagesDue } from './economy';
import { council, onLawChange, stance } from './power';
import { LAWS } from './people';
import { addTie } from './kinship';
import { rentToCouncil } from './property';
import { debtToCouncil } from './finance';
import { changeGov, gainInfluence } from './gov';

/** Unrest thresholds (0–100). */
export const STAGE = { grumble: 25, petition: 45, strike: 65, rise: 85 };
/** Unrest that fades on its own each season, as long as nothing feeds it. */
const CALM = 5;

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;

function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }

/** The commons: families with living members that hold no council seat. */
export function commons(sim: Sim): Family[] {
  if (sim.s.gov?.type === 'commune' || sim.s.gov?.type === 'assembly') return sim.s.families.filter((f) => members(sim, f).length > 0); // everyone is the commons
  const seats = new Set(council(sim).map((f) => f.id));
  return sim.s.families.filter((f) => !seats.has(f.id) && members(sim, f).length > 0);
}

export function unrestNewGame(sim: Sim) {
  sim.s.unrest = { level: 0, stage: 0, why: [] };
}

/** What feeds unrest this season, as [amount, reason] pairs. */
function grievances(sim: Sim): [number, string][] {
  const s = sim.s;
  const fams = commons(sim);
  const people = fams.flatMap((f) => members(sim, f));
  if (!people.length) return [];
  const out: [number, string][] = [];
  const hungry = people.filter((v) => v.hungry > 0).length / people.length;
  if (hungry > 0) out.push([12 + 40 * hungry, 'hunger']);
  const poor = fams.filter((f) => familyTier(sim, f) === 'poor').length / fams.length;
  if (poor > 0.2) out.push([4 + 15 * poor, 'poverty']);
  const favor = fams.reduce((a, f) => a + (f.favor ?? 0), 0) / fams.length;
  if (favor < -3) out.push([-favor * 0.4, 'unpopular laws']);
  if (s.unpaid > 0) out.push([10, 'unpaid wages']);
  if (s.policies.prices === 'dear') out.push([6, 'dear bread']);
  if (s.policies.wages !== 'generous' && s.treasury > 4 * wagesDue(sim) && wagesDue(sim) > 5) out.push([6, 'a fat treasury and thin wages']);
  if (s.gov?.type === 'tyrant') out.push([5, 'tyranny']); // rule by fear: it only builds
  const perHead = (f: Family) => Math.max(0, f.purse) / Math.max(1, members(sim, f).length);
  const all = s.families.filter((f) => members(sim, f).length > 0).map(perHead).sort((a, b) => a - b);
  const median = all[Math.floor(all.length / 2)] ?? 0;
  if (all.length > 2 && all[all.length - 1] > Math.max(20, median * 4)) out.push([5, 'the rich growing richer']);
  const rented = rentToCouncil(sim, new Set(fams.map((f) => f.id)), new Set(council(sim).map((f) => f.id)));
  if (rented >= 2) out.push([2 + rented, 'rent to the rich']);
  const owing = debtToCouncil(sim, new Set(fams.map((f) => f.id)), new Set(council(sim).map((f) => f.id)));
  if (owing >= 1) out.push([3 * owing, 'debts to the rich']);
  const tav = tavernUnrest(sim); if (tav) out.push(tav);
  const med = meddleUnrest(sim); if (med) out.push(med);
  const mood = people.reduce((a, v) => a + v.mood, 0) / people.length;
  if (mood < 45) out.push([(45 - mood) * 0.3, 'low spirits']);
  return out;
}

/** End of each season, after power: unrest rises or falls and may move a stage. */
export function unrestSeason(sim: Sim) {
  const s = sim.s;
  s.unrest ??= { level: 0, stage: 0, why: [] };
  const u = s.unrest;
  if (u.strike != null && u.strike < s.season) delete u.strike;
  const g = grievances(sim);
  let calm = CALM + (s.policies.relief === 'yes' ? 3 : 0) + (s.flags.feastSeason === s.season ? 5 : 0);
  if (s.cards.some((c) => c.id.startsWith('unrest-'))) calm += 4; // waiting on an answer
  const push = g.reduce((a, [n]) => a + n, 0);
  u.level = r1(Math.max(0, Math.min(100, u.level + push - calm)));
  u.why = g.sort((a, b) => b[0] - a[0]).filter(([n]) => n >= 2).map(([, w]) => w).slice(0, 3);
  const why = u.why.length ? ` (${u.why.join(', ')})` : '';

  // Each season the angriest action that is due happens: a rising (at most every two years), a strike or a petition (once a year each).
  if ((u.nextRise ?? 0) > s.season) u.level = Math.min(u.level, STAGE.rise - 1);
  const prev = u.stage;
  u.stage = u.level >= STAGE.rise ? 4 : u.level >= STAGE.strike ? 3 : u.level >= STAGE.petition ? 2 : u.level >= STAGE.grumble ? 1 : 0;
  if (u.stage === 0 && prev > 0) sim.log('The commons have settled down.');
  if (u.stage === 1 && prev === 0) sim.log(`The commons are grumbling${why}.`);
  if (u.stage < 2 || s.cards.some((c) => c.id.startsWith('unrest-'))) return;
  const due = (n?: number) => (n ?? 0) <= s.season;
  if (u.stage === 4) { u.nextRise = s.season + 8; uprisingCard(sim); return; }
  if (u.stage === 3 && due(u.nextStrike)) {
    u.nextStrike = s.season + 4;
    u.strike = s.season + 1;
    sim.log(`The commons down tools for a season${why}.`, true);
    for (const v of sim.present().filter((p) => p.age >= 16).slice(0, 3)) sim.moment({ v: v.id }, 'We down tools!', 'unrest', 'sad');
    s.stats.notes.push('The commons are on strike next season.');
    return;
  }
  if (due(u.nextPetition)) { u.nextPetition = s.season + 4; petitionCard(sim); }
}

/** Commons workers refuse to work during a strike season. */
export function commonsStriking(sim: Sim, v: Villager): boolean {
  const u = sim.s.unrest;
  if (u?.strike !== sim.s.season || !v.job || v.job === 'child' || v.job === 'healer' || v.job === 'priest') return false;
  return commons(sim).some((f) => f.id === v.familyId);
}

/** Mood: the commons are unhappy while unrest runs high. */
export function unrestMood(sim: Sim, v: Villager): number {
  const u = sim.s.unrest;
  if (!u || u.stage < 2) return 0;
  return commons(sim).some((f) => f.id === v.familyId) ? -3 * (u.stage - 1) : 0;
}

/** The law change the commons want most, if any. */
function demand(sim: Sim): { key: PolicyKey; value: string } | null {
  const fams = commons(sim);
  const keys: [PolicyKey, string[]][] = [['relief', ['yes', 'no']], ['wages', ['generous', 'fair', 'low']], ['tax', ['none', 'low', 'high']]];
  let best: { key: PolicyKey; value: string; score: number } | null = null;
  for (const [key, values] of keys) {
    const cur = sim.s.policies[key] as string;
    for (const value of values) {
      if (value === cur) continue;
      const score = fams.reduce((a, f) => a + stance(sim, f, key, value) - stance(sim, f, key, cur), 0);
      if (score > 0 && (!best || score > best.score)) best = { key, value, score };
    }
  }
  return best;
}

function petitionCard(sim: Sim) {
  const s = sim.s;
  const d = demand(sim);
  const why = s.unrest!.why.join(', ') || 'hard times';
  const ruler = s.families.find((f) => f.id === s.power?.rulerId);
  if (d) {
    const label = (LAWS[d.key] as Record<string, { label: string }>)[d.value].label;
    s.cards.push({
      id: `unrest-petition-${d.key}-${d.value}`, kind: 'decision', title: 'The commons bring a petition',
      body: `<p>Families outside the council gather at the ${ruler ? `${plural(ruler.name)}' door` : 'well'}, angry about ${why}.</p><p>They ask for one thing: <b>${label.toLowerCase()}</b>.</p>`,
      options: [
        { id: 'grant', label: `Grant it: ${label.toLowerCase()}`, hint: 'The law changes now, even if it changed this year. Unrest falls; the council may resent it.' },
        { id: 'refuse', label: 'Refuse', hint: 'Unrest grows. The commons will remember.' },
      ],
    });
  } else {
    const alms = Math.min(Math.round(s.treasury * 0.25), 6 * commons(sim).length + 10);
    s.cards.push({
      id: 'unrest-petition-alms', kind: 'decision', title: 'The commons bring a petition',
      body: `<p>Families outside the council are angry about ${why}. The laws are already as they would have them; they ask the town for help.</p>`,
      options: [
        { id: 'grant', label: `Give ${alms} ◎ in alms`, hint: 'Shared among the commons. Unrest falls.' },
        { id: 'refuse', label: 'Refuse', hint: 'Unrest grows. The commons will remember.' },
      ],
    });
  }
}

function uprisingCard(sim: Sim) {
  const s = sim.s;
  const ruler = s.families.find((f) => f.id === s.power?.rulerId);
  const lead = [...commons(sim)].sort((a, b) => members(sim, b).length - members(sim, a).length)[0];
  if (!ruler || !lead) return;
  const deal = Math.min(Math.round(s.treasury * 0.4), 8 * commons(sim).length + 20);
  s.cards.push({
    id: `unrest-rise-${ruler.id}-${lead.id}`, kind: 'decision', alert: true, title: 'The commons rise up',
    body: `<p>Led by the ${plural(lead.name)}, the families outside the council march on the ${plural(ruler.name)}, who lead the town. They are angry about ${s.unrest!.why.join(', ') || 'everything'}.</p><p>The town must choose a side.</p>`,
    options: [
      { id: 'commons', label: `Back the commons`, hint: `The ${plural(ruler.name)} fall. Half their silver is shared among the commons, and the ${plural(lead.name)} lead the town.` },
      { id: 'ruler', label: `Back the ${plural(ruler.name)}`, hint: 'The rising is put down. Someone may be hurt; the commons will hate it for years.' },
      { id: 'deal', label: `Broker a deal (${deal} ◎)`, hint: 'The treasury pays the commons. The rulers stay, weakened.' },
    ],
    people: [ruler.headId, lead.headId].filter((x): x is number => x != null),
  });
}

/** Handles the unrest cards; returns false if the card is not one of ours. */
export function decideUnrest(sim: Sim, id: string, option: string): boolean {
  if (!id.startsWith('unrest-')) return false;
  const s = sim.s;
  const u = (s.unrest ??= { level: 0, stage: 0, why: [] });
  const fams = commons(sim);
  const favor = (f: Family, d: number) => { f.favor = Math.max(-50, Math.min(50, (f.favor ?? 0) + d)); };
  const share = (amount: number) => {
    const people = fams.reduce((a, f) => a + members(sim, f).length, 0);
    if (!people || amount <= 0) return;
    for (const f of fams) { const a = r1(amount * members(sim, f).length / people); f.purse = r1(f.purse + a); f.earned = r1(f.earned + a); }
  };

  if (id.startsWith('unrest-petition-')) {
    if (option === 'grant') {
      if (id === 'unrest-petition-alms') {
        const alms = Math.min(Math.round(s.treasury * 0.25), 6 * fams.length + 10);
        s.treasury = r1(s.treasury - alms); s.ledger.relief = r1(s.ledger.relief - alms);
        share(alms);
        sim.log(`The town gives ${alms} ◎ in alms to the commons.`);
      } else {
        const [, , key, value] = id.split('-') as [string, string, PolicyKey, string];
        onLawChange(sim, key, value);
        (s.policies as unknown as Record<string, string>)[key] = value;
        s.policies.changedYear = sim.year;
        sim.log(`The petition is granted: ${(LAWS[key] as Record<string, { label: string }>)[value].label.toLowerCase()}.`, true);
      }
      u.level = Math.max(0, u.level - 25);
      for (const f of fams) favor(f, 15);
      gainInfluence(sim, 3);
    } else {
      u.level = Math.min(100, u.level + 10);
      for (const f of fams) favor(f, -10);
      gainInfluence(sim, -3);
      sim.log('The petition is refused. The commons go home angry.', true);
    }
    u.stage = u.level >= STAGE.strike ? 3 : u.level >= STAGE.petition ? 2 : u.level >= STAGE.grumble ? 1 : 0;
    return true;
  }

  if (id.startsWith('unrest-rise-')) {
    const [, , rid, lid] = id.split('-');
    const ruler = s.families.find((f) => f.id === Number(rid));
    const lead = s.families.find((f) => f.id === Number(lid));
    if (!ruler || !lead) return true;
    if (option === 'commons') {
      const seized = r1(Math.max(0, ruler.purse) / 2);
      ruler.purse = r1(ruler.purse - seized); ruler.renown = 0;
      share(seized);
      if (u.why[0] === 'hunger' || u.why[0] === 'poverty') {
        changeGov(sim, 'commune', `The hungry commons will have no more masters.`);
      } else {
        s.power = { rulerId: lead.id, since: sim.year };
        lead.renown = r1((lead.renown ?? 0) + 25); // the seat holds while the rising's glow lasts
        if (s.gov?.type === 'lord') changeGov(sim, 'chieftain', 'The lordship is broken.');
      }
      favor(ruler, -40);
      addTie(sim, ruler.id, lead.id, -60);
      for (const f of fams) favor(f, 25);
      u.level = 20;
      sim.log(`The commons overthrow the ${plural(ruler.name)}. ${seized} ◎ of their silver is shared out${s.gov?.type === 'commune' ? '' : `, and the ${plural(lead.name)} now lead the town`}.`, true);
      s.stats.notes.push(`The ${plural(lead.name)} lead the town after the rising.`);
    } else if (option === 'ruler') {
      for (const f of fams) { favor(f, -30); addTie(sim, ruler.id, f.id, -25); }
      favor(ruler, 20);
      u.level = 45;
      const hurt = fams.flatMap((f) => members(sim, f)).filter((v) => v.age >= 16 && !v.sick);
      const v = hurt[Math.floor(sim.rand() * hurt.length)];
      if (v) { v.sick = 2; sim.log(`The rising is put down. ${sim.fullName(v)} is badly hurt in the fighting.`, true); }
      else sim.log('The rising is put down.', true);
      // Emboldened, a ruler who crushed a rising may rule by fear from now on.
      if (['lord', 'chieftain', 'elected', 'oligarchy'].includes(s.gov?.type ?? 'chieftain') && sim.rand() < 0.5) changeGov(sim, 'tyrant', `Emboldened by their victory, the ${plural(ruler.name)} rule by fear.`);
    } else {
      const deal = Math.min(Math.round(s.treasury * 0.4), 8 * fams.length + 20);
      s.treasury = r1(s.treasury - deal); s.ledger.relief = r1(s.ledger.relief - deal);
      share(deal);
      ruler.renown = r1((ruler.renown ?? 0) * 0.5);
      for (const f of fams) favor(f, 10);
      u.level = 35;
      gainInfluence(sim, 5); // a crisis brokered
      sim.log(`A deal is struck: the commons get ${deal} ◎ from the treasury, and the ${plural(ruler.name)} keep the seat, humbled.`, true);
    }
    u.stage = u.level >= STAGE.petition ? 2 : u.level >= STAGE.grumble ? 1 : 0;
    return true;
  }
  return true;
}
