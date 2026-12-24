// Life across generations: learning, apprenticeships, marriages, households, heads of families,
// births, deaths and who counts as a key person. Functions take the Sim and change its state.
import { WEALTH_TITHE_STAGE, lawUnlocked, stage } from './progress';
import { HOUSE_CAP, JOB_TRADE, LIFE, MASTER_SKILL, SELF_CAP, TRADE_NOUN, TRAITS, EARNED_TRAITS, BOY_NAMES, GIRL_NAMES, EAST_EDGE } from './data';
import type { Sim } from './sim';
import { familyTier } from './economy';
import { onLawChange } from './power';
import { payForLaw } from './gov';
import { branchFamilies, newcomers } from './lineage';
import { gatherHouseholds } from './care';
import { takeHouse } from './property';
import { ALLY, classGap, dowryFor, marriageTies, tie } from './kinship';
import type { Building, Card, Family, PolicyKey, Trade, Villager } from './types';
import { TRADES } from './types';

const OUTSIDER = -1; // bornFamilyId of people who married in from Eastmere
/** Trades that count as crafts: the best of each is a key person and their knowledge can be lost. Building is not one. */
export const CRAFTS = TRADES.filter((t) => t !== 'building');
/** Crafts whose finer work must be taught: experience alone never lifts someone past the self-taught cap. */
const TAUGHT_ONLY: Trade[] = ['baking', 'smithing'];

// ------------------------------------------------------------------ small helpers
export const famName = (sim: Sim, id: number) => sim.s.families.find((f) => f.id === id)?.name ?? '';
export const plural = (name: string) => `${name}s`;
const he = (v: Villager) => (v.male ? 'he' : 'she');
const his = (v: Villager) => (v.male ? 'his' : 'her');

/** The trade someone is best at (what they would teach). */
export function mainTrade(v: Villager): Trade {
  let best: Trade = 'farming', bs = -1;
  for (const t of CRAFTS) if (v.skills[t] > bs) { bs = v.skills[t]; best = t; }
  return best;
}

/** Skill points per season while learning at a master's side: ~6 years from novice to master (Clever ~4, Slow ~9). */
export function learnRate(v: Villager) {
  if (v.traits.includes('Slow learner')) return TRAITS['Slow learner'].learn!;
  return Math.max(LEARN_BASE, ...v.traits.map((t) => TRAITS[t]?.learn ?? 0));
}
const LEARN_BASE = 3;

function ancestors(sim: Sim, v: Villager, depth: number, out = new Set<number>()) {
  out.add(v.id);
  if (depth > 0) for (const p of v.parents) { const pv = sim.vById(p); if (pv) ancestors(sim, pv, depth - 1, out); }
  return out;
}

/** Too closely related to marry: parent/child, siblings, first cousins, grandparents. */
export function kin(sim: Sim, a: Villager, b: Villager) {
  const A = ancestors(sim, a, 2);
  for (const id of ancestors(sim, b, 2)) if (A.has(id)) return true;
  return false;
}

export function occupants(sim: Sim, houseId: number) {
  return sim.present().filter((v) => v.homeId === houseId);
}
export function crowded(sim: Sim, houseId: number) {
  return occupants(sim, houseId).length > HOUSE_CAP;
}

/** A finished house nobody lives in. */
export function emptyHouse(sim: Sim) {
  return sim.s.buildings.find((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null);
}

/** Moves people to another house. Anyone indoors steps out first so they walk over. */
export function moveTo(sim: Sim, people: Villager[], house: Building) {
  for (const v of people) {
    if (v.inside) {
      const old = sim.bById(v.homeId);
      if (old) { const [x, z] = sim.door(old); v.x = x; v.z = z; }
      v.inside = false;
    }
    v.homeId = house.id;
    if (v.job === 'gardener' || v.job === 'child') v.jobB = house.id;
    if (!v.away && v.job !== 'envoy') { v.plan = []; v.path = []; v.stepT = 0; }
  }
}

export function claimHouse(sim: Sim, house: Building, fam: Family, founder: Villager) {
  const hasOne = sim.s.buildings.some((b) => b !== house && b.kind === 'house' && b.familyId === fam.id);
  house.familyId = fam.id;
  house.name = hasOne ? `${fam.name} house (${founder.name})` : `${fam.name} house`;
  house.history += ` In Year ${sim.year} ${sim.fullName(founder)} made it a ${fam.name} home.`;
}

// ------------------------------------------------------------------ heads of families
/** Who would follow the head of a family under the inheritance law. */
export function heirOf(sim: Sim, f: Family, head: Villager | undefined, exclude?: Villager): Villager | undefined {
  const members = sim.present().filter((v) => v.familyId === f.id && v !== head && v !== exclude).sort((a, b) => b.age - a.age);
  const adults = members.filter((v) => v.age >= 16);
  const law = sim.s.policies.inheritance;
  if (head && law === 'eldestChild') {
    const child = adults.find((v) => v.parents.includes(head.id));
    if (child) return child;
  }
  if (law === 'eldestSon') {
    const son = head ? adults.find((v) => v.male && v.parents.includes(head.id)) : undefined;
    if (son) return son;
    const man = adults.find((v) => v.male);
    if (man) return man;
  }
  return adults[0] ?? members[0];
}

export const LAWS = {
  residence: {
    husband: { label: "Wife joins her husband's family", desc: 'Families pass down through sons. The usual custom.' },
    wife: { label: "Husband joins his wife's family", desc: 'Families pass down through daughters.' },
    larger: { label: 'The couple joins the larger family', desc: 'Big families grow bigger; small ones fade.' },
  },
  inheritance: {
    seniority: { label: 'Eldest of the family', desc: 'The oldest adult of the family leads it: brother, widow or cousin.' },
    eldestChild: { label: "Head's eldest child", desc: 'Passes to the late head\'s eldest grown child, son or daughter.' },
    eldestSon: { label: "Head's eldest son", desc: 'Passes to the eldest son, else the eldest man of the family.' },
  },
  wages: {
    low: { label: 'Low wages', desc: 'About 11 ◎ a season: one adult gets by. Workers go slow, skilled people drift off to Eastmere, and few newcomers come.' },
    fair: { label: 'Fair wages', desc: 'About 16 ◎ a season: a worker can feed themselves and a child. Masters earn more.' },
    generous: { label: 'Generous wages', desc: 'About 21 ◎ a season: families prosper, people work hard and newcomers are drawn to town. The treasury needs silver, trade or taxes to keep up.' },
  },
  prices: {
    cheap: { label: 'Cheap bread', desc: 'The town store sells food, firewood and tools at three-quarters of the going price. Families save; the treasury earns less back.' },
    fair: { label: 'Fair prices', desc: 'The store charges the going price, which rises when food is scarce.' },
    dear: { label: 'Dear prices', desc: 'A third over the going price: silver flows back to the treasury, but families feel it and the commons grumble.' },
  },
  tax: {
    none: { label: 'No hearth tax', desc: 'Households keep their silver.' },
    low: { label: 'Low hearth tax', desc: 'Each household pays a little every year.' },
    high: { label: 'High hearth tax', desc: 'Fills the treasury; poor families feel it first.' },
    wealth: { label: 'Tithe on wealth', desc: 'Once a year each family gives a tenth of its silver above 20 ◎ a head. The rich pay and resent it; the poor pay nothing.' },
  },
  toll: {
    none: { label: 'No market toll', desc: 'Stallholders keep every penny: families who sell grow richer, the treasury gets nothing from the market.' },
    low: { label: 'Low market toll', desc: 'The town takes a tenth of every stall sale.' },
    high: { label: 'High market toll', desc: 'The town takes a quarter. Good for the treasury; the families who sell, often the richest, resent it.' },
  },
  relief: {
    yes: { label: 'Poor relief', desc: 'Poor families are fed and get alms: 1.5 ◎ a head each season from the treasury.' },
    no: { label: 'No poor relief', desc: 'Saves the silver. Families who cannot pay go hungry.' },
  },
} as const;

/** Changes a law. Allowed once a year; family heads grumble when custom changes. */
export function setPolicy(sim: Sim, key: PolicyKey, value: string) {
  const p = sim.s.policies;
  const laws = LAWS[key] as Record<string, { label: string }>;
  if (!laws[value] || p[key] === value) return;
  if (!lawUnlocked(sim, key) || (value === 'wealth' && stage(sim) < WEALTH_TITHE_STAGE)) { sim.toast('That law waits until the town has grown.'); return; }
  if (p.changedYear === sim.year) { sim.toast('The laws were already changed this year.'); return; }
  if (!payForLaw(sim, key, value)) return;
  onLawChange(sim, key, value);
  (p as unknown as Record<string, string>)[key] = value;
  p.changedYear = sim.year;
  sim.log(`New law: ${laws[value].label.toLowerCase()}.`, true);
  if (key === 'residence' || key === 'inheritance') for (const f of sim.s.families) { const h = sim.vById(f.headId); if (h) h.mood = Math.max(0, h.mood - 5); } // broken custom
}

export function updateHeads(sim: Sim, quiet = false) {
  for (const f of sim.s.families) {
    const head = sim.vById(f.headId);
    if (head && head.alive && !head.gone && head.familyId === f.id) continue;
    const next = heirOf(sim, f, head);
    if (next) {
      f.headId = next.id;
      if (!quiet && head) sim.log(`${sim.fullName(next)} is now head of the ${plural(f.name)}.`);
    } else if (f.headId != null) {
      f.headId = null;
      if (!quiet) { sim.log(`The ${f.name} line has ended.`, true); sim.s.stats.notes.push(`The ${f.name} line has ended.`); }
    }
  }
}

// ------------------------------------------------------------------ households
/** Empty houses lose their family name; orphans go to relatives; married children move out of shared houses. */
export function tidyHouseholds(sim: Sim) {
  const s = sim.s;
  const people = sim.present();
  // Orphans: children with no adult at home.
  for (const c of people) {
    if (c.age >= 14 || c.job === 'envoy') continue;
    const home = occupants(sim, c.homeId);
    if (home.some((o) => o.age >= 16)) continue;
    const kinAdults = people.filter((o) => o.age >= 16 && o.id !== c.id && (o.familyId === c.familyId || kin(sim, o, c)));
    const room = (o: Villager) => (occupants(sim, o.homeId).length > HOUSE_CAP - 2 ? 1 : 0);
    kinAdults.sort((a, b) => room(a) - room(b) || (a.familyId === c.familyId ? -1 : 0) - (b.familyId === c.familyId ? -1 : 0) || b.age - a.age);
    const carer = kinAdults[0] ?? people.filter((o) => o.age >= 16).sort((a, b) => b.mood - a.mood)[0];
    if (!carer) continue;
    const siblings = home.filter((o) => o.age < 14);
    moveTo(sim, siblings, sim.bById(carer.homeId)!);
    sim.log(`Orphaned, ${siblings.map((o) => o.name).join(' and ')} ${siblings.length > 1 ? 'go' : 'goes'} to live with ${sim.fullName(carer)}.`);
  }
  // Empty houses
  for (const b of s.buildings) {
    if (b.kind !== 'house' || b.familyId == null) continue;
    if (occupants(sim, b.id).length) continue;
    b.history += ` It stood empty from Year ${sim.year}.`;
    b.familyId = null;
    b.name = 'Empty house';
  }
  settleCouples(sim);
}

/**
 * Who would move out of this house: when two married couples share it (or it is crowded), the youngest married man
 * who is not the head or heir, with his wife and their unmarried children. Null if nobody needs to or can.
 */
export function movingOut(sim: Sim, b: Building): { young: Villager; wife: Villager; movers: Villager[]; crowded: boolean } | null {
  const s = sim.s;
  if (b.kind !== 'house' || b.familyId == null) return null;
  const occ = occupants(sim, b.id);
  const isCrowded = occ.length > HOUSE_CAP;
  const husbands = occ.filter((v) => v.male && v.age >= 16 && sim.vById(v.spouseId)?.alive && !sim.vById(v.spouseId)?.gone && sim.vById(v.spouseId)?.homeId === b.id);
  if (husbands.length < 2 && !isCrowded) return null;
  if (!husbands.length) return null;
  const fam0 = s.families.find((f) => f.id === b.familyId);
  const head = sim.vById(fam0?.headId ?? null);
  const heir = fam0 ? heirOf(sim, fam0, head) : undefined;
  const keep = new Set([head?.id, heir?.id, head?.spouseId, heir?.spouseId]);
  const young = husbands.filter((h) => !keep.has(h.id) && h.job !== 'envoy' && h.job !== 'trader').sort((a, c) => a.age - c.age)[0];
  if (!young) return null;
  const wife = sim.vById(young.spouseId)!;
  if (wife.job === 'envoy' || wife.job === 'trader') return null;
  const kids = occ.filter((v) => v.parents.includes(young.id) && !v.spouseId && v.job !== 'envoy' && v.job !== 'trader');
  const ids = new Set([young.id, wife.id, ...kids.map((k) => k.id)]);
  const left = occ.filter((v) => !ids.has(v.id));
  if (left.some((v) => v.age < 14) && !left.some((v) => v.age >= 16)) return null; // someone has to stay with the children
  return { young, wife, movers: [young, wife, ...kids], crowded: isCrowded };
}

/** When two married couples share a house, the younger one moves into an empty house if there is one. */
export function settleCouples(sim: Sim) {
  const s = sim.s;
  let moved = true;
  while (moved) {
    moved = false;
    const free = emptyHouse(sim);
    if (!free) break;
    for (const b of s.buildings) {
      const out = movingOut(sim, b);
      if (!out) continue;
      const { young, wife, movers } = out;
      const fam = s.families.find((f) => f.id === young.familyId)!;
      claimHouse(sim, free, fam, young);
      moveTo(sim, movers, free);
      const terms = takeHouse(sim, fam, free);
      sim.log(`${young.name} and ${wife.name} ${fam.name} move into ${free.name.startsWith(fam.name) ? 'a house of their own' : free.name}${terms ? ` (${terms})` : ''}.`);
      sim.moment({ b: free.id }, `${young.name} and ${wife.name} move in`, 'house', 'joy');
      moved = true;
      break;
    }
  }
}

// ------------------------------------------------------------------ learning
export function seasonLearning(sim: Sim) {
  for (const v of sim.present()) {
    if (v.age < LIFE.apprenticeMin) { v.learnT = 0; v.workT = 0; continue; }
    const m = sim.vById(v.masterId);
    if (v.masterId != null && (!m || !m.alive || m.gone)) v.masterId = null;
    if (m && v.masterId != null) {
      const t = mainTrade(m);
      if (v.learnT > 10) raise(sim, v, t, learnRate(v), m.skills[t]);
      if (v.age >= 16 && v.skills[t] >= m.skills[t] - 3) {
        v.masterId = null;
        sim.log(`${sim.fullName(v)} has learned all ${m.name} can teach. ${he(v)[0].toUpperCase() + he(v).slice(1)} is a ${TRADE_NOUN[t]} in ${his(v)} own right.`);
      }
    } else {
      const t = v.job ? JOB_TRADE[v.job] : undefined;
      if (t && v.workT > 20) {
        let teacher = 0;
        for (const o of sim.present()) if (o !== v && o.job === v.job && o.jobB === v.jobB) teacher = Math.max(teacher, o.skills[t]);
        const better = teacher > v.skills[t];
        const k = learnRate(v) / LEARN_BASE;
        if (better) raise(sim, v, t, 3 * k, teacher);
        else if (v.skills[t] < SELF_CAP[t]) raise(sim, v, t, 1.5 * k, SELF_CAP[t]);
        // Someone who was taught the craft keeps getting better with years of work: lineages build up.
        else if (v.skills[t] >= SELF_CAP[t] && (!TAUGHT_ONLY.includes(t) || v.skills[t] >= 40)) raise(sim, v, t, 0.25 * k, 100);
      }
    }
    v.learnT = 0;
    v.workT = 0;
  }
}

function raise(sim: Sim, v: Villager, t: Trade, gain: number, cap: number) {
  const before = v.skills[t];
  if (before >= cap) return;
  v.skills[t] = Math.min(cap, before + gain);
  if (t === 'baking' && before < 40 && v.skills[t] >= 40) sim.log(`${v.name} can now bake fine bread.`);
  if (before < MASTER_SKILL && v.skills[t] >= MASTER_SKILL) { sim.log(`${sim.fullName(v)} is now a master ${TRADE_NOUN[t]}.`, t === 'baking'); sim.moment({ v: v.id }, `Master ${TRADE_NOUN[t]}!`, 'star', 'joy'); }
}

// ------------------------------------------------------------------ spring: apprentices, marriages
export function spring(sim: Sim) {
  updateHeads(sim);
  familyApprentices(sim);
  masterCard(sim);
  marriages(sim);
  settleCouples(sim);
  branchFamilies(sim);
  newcomers(sim);
  gatherHouseholds(sim);
}

/** Children of 12 start learning the family trade from a parent or relative who knows it. */
function familyApprentices(sim: Sim) {
  for (const c of sim.present()) {
    if (c.masterId != null || c.age < LIFE.familyApprentice || c.age >= LIFE.adult || c.job === 'envoy') continue;
    const fam = sim.s.families.find((f) => f.id === c.familyId);
    const t = fam ? JOB_TRADE[fam.trade] : undefined;
    if (!t) continue;
    const teachers = sim.present().filter((o) => o.familyId === c.familyId && o.age >= 18 && o.skills[t] >= 30 && mainTrade(o) === t
      && sim.present().filter((a) => a.masterId === o.id).length < 2);
    teachers.sort((a, b) => (c.parents.includes(b.id) ? 10 : 0) - (c.parents.includes(a.id) ? 10 : 0) + b.skills[t] - a.skills[t]);
    const m = teachers[0];
    if (!m) continue;
    c.masterId = m.id;
    const rel = c.parents.includes(m.id) ? (m.male ? 'father' : 'mother') : 'kinsman';
    sim.log(`${c.name} ${fam!.name} starts learning ${t} from ${his(c)} ${rel} ${m.name}.`);
  }
}

/** The best in a trade, getting old, with nobody to teach: the player chooses an apprentice. */
function masterCard(sim: Sim) {
  const s = sim.s;
  if (s.cards.some((c) => c.id.startsWith('teach-') || c.id === 'apprentice')) return;
  const bren = sim.bren();
  for (const t of CRAFTS) {
    const best = sim.present().filter((v) => v.age >= LIFE.adult).sort((a, b) => b.skills[t] - a.skills[t])[0];
    if (!best || best.skills[t] < 60 || best.age < 40 || best === bren) continue;
    if (mainTrade(best) !== t) continue;
    if (sim.present().some((v) => v.masterId === best.id)) continue;
    if (s.flags[`teach${best.id}`] === sim.year) continue;
    const cands = sim.present().filter((v) => v.age >= LIFE.apprenticeMin && v.age <= LIFE.apprenticeMax && v.masterId == null && v.job !== 'envoy' && v.skills[mainTrade(v)] < 50)
      .sort((a, b) => (b.familyId === best.familyId ? 20 : 0) - (a.familyId === best.familyId ? 20 : 0) + learnRate(b) - learnRate(a)).slice(0, 3);
    s.flags[`teach${best.id}`] = sim.year;
    if (!cands.length) {
      sim.log(`${sim.fullName(best)}, the best ${TRADE_NOUN[t]} in town, has nobody young enough to teach.`);
      continue;
    }
    const noun = TRADE_NOUN[t];
    s.cards.push({
      id: `teach-${best.id}`, kind: 'decision', title: `${best.name} needs an apprentice`,
      body: `<p><b>${sim.fullName(best)}</b> is the best ${noun} in town (skill ${Math.round(best.skills[t])}) and is ${best.age} years old.</p>
        <p>If ${he(best)} dies with nobody at ${his(best)} side, the town's ${t} falls back to what people can teach themselves.</p>`,
      options: [
        ...cands.map((v) => ({ id: String(v.id), label: `${sim.fullName(v)}, ${v.age}`, hint: traitHint(sim, v, best) })),
        { id: 'later', label: 'Not yet', hint: `${best.name} will ask again next spring.` },
      ],
      people: [best.id, ...cands.map((v) => v.id)],
    });
    return; // one at a time
  }
}

function traitHint(sim: Sim, v: Villager, other?: Villager) {
  const parts = v.traits.map((t) => `${t}: ${(TRAITS[t]?.desc ?? '').toLowerCase()}`);
  const t = mainTrade(v);
  if (v.skills[t] >= 15) parts.push(`knows some ${t} (${Math.round(v.skills[t])})`);
  if (other && v.familyId !== other.familyId) parts.push(`a ${famName(sim, v.familyId)}`);
  return parts.join('. ') || 'Nothing special about them yet.';
}

function eligible(sim: Sim, v: Villager) {
  if (!v.alive || v.gone || v.job === 'envoy' || v.age < LIFE.marryMin) return false;
  const sp = sim.vById(v.spouseId);
  if (sp && sp.alive && !sp.gone) return false;
  return v.age <= (sp ? LIFE.widowMax : LIFE.marryMax);
}

export function matchesFor(sim: Sim, v: Villager, taken = new Set<number>()) {
  return sim.present()
    .filter((o) => o.male !== v.male && !taken.has(o.id) && eligible(sim, o) && Math.abs(o.age - v.age) <= 12 && !kin(sim, o, v)
      && tie(sim, o.familyId, v.familyId) > -ALLY) // feuding families don't marry
    .sort((a, b) => score(a) - score(b));
  function score(o: Villager) {
    // Like marries like: families prefer a match of their own class (a love match across classes still happens).
    return Math.abs(o.age - v.age) + (o.familyId === v.familyId ? 20 : 0) - (o.traits.includes('Charming') ? 3 : 0)
      + classGap(sim, o.familyId, v.familyId) * 7 - (tie(sim, o.familyId, v.familyId) >= ALLY ? 2 : 0);
  }
}

function marriages(sim: Sim) {
  const s = sim.s;
  const taken = new Set<number>();
  let asked = s.cards.some((c) => c.id.startsWith('marry-'));
  const pins = new Set(s.pins);
  const seekers = sim.present().filter((v) => eligible(sim, v) && sim.rand() < (v.age >= 18 ? 0.45 : 0.2)).sort((a, b) => b.age - a.age);
  for (const v of seekers) {
    if (taken.has(v.id)) continue;
    const key = pins.has(v.id) || rolesOf(sim, v).length > 0;
    const matches = matchesFor(sim, v, taken);
    if (key && !asked) {
      asked = true;
      taken.add(v.id);
      for (const m of matches.slice(0, 3)) taken.add(m.id);
      s.cards.push(marriageCard(sim, v, matches.slice(0, 3)));
      continue;
    }
    if (matches.length) {
      taken.add(v.id); taken.add(matches[0].id);
      wed(sim, v, matches[0]);
    } else if (sim.rand() < 0.35) {
      taken.add(v.id);
      marryOutside(sim, v);
    }
  }
}

function marriageCard(sim: Sim, v: Villager, matches: Villager[]): Card {
  const roles = rolesOf(sim, v);
  const home = (m: Villager) => {
    const [stays, joins] = joiner(sim, v.male ? v : m, v.male ? m : v);
    const d = dowryFor(sim, joins.familyId, stays.familyId);
    const gap = classGap(sim, v.familyId, m.familyId);
    return `${joins.name} would join the ${plural(famName(sim, stays.familyId))}${d ? `, with a dowry of ${d} ◎` : ''}.${v.familyId !== m.familyId ? ` The families would grow closer${gap ? ` (a match ${gap === 2 ? 'far ' : ''}across classes)` : ''}.` : ''}`;
  };
  const law = sim.s.policies.residence;
  const comesIn = law === 'larger' || (law === 'husband') === v.male;
  return {
    id: `marry-${v.id}`, kind: 'decision', title: `${sim.fullName(v)} is ready to marry`,
    body: `<p><b>${sim.fullName(v)}</b>, ${v.age}${roles.length ? ` (${roles.join(', ').toLowerCase()})` : ''}, is of an age to marry.</p>
      <p>By law, ${LAWS.residence[sim.s.policies.residence].label.toLowerCase()}, so the match decides which family the children carry on.</p>`,
    options: [
      ...matches.map((m) => ({ id: String(m.id), label: `${sim.fullName(m)}, ${m.age}`, hint: `${traitHint(sim, m)}. ${home(m)}` })),
      comesIn
        ? { id: 'outside', label: v.male ? 'A bride from Eastmere' : 'A husband from Eastmere', hint: `${v.male ? 'She' : 'He'} comes to live in town. Eastmere will think better of us.` }
        : { id: 'outside', label: v.male ? 'A wife in Eastmere' : 'A husband in Eastmere', hint: `${v.name} leaves town for good, with everything ${he(v)} knows.` },
      { id: 'choose', label: `Let ${v.male ? 'him' : 'her'} choose` },
      { id: 'later', label: 'Not yet', hint: 'Unmarried for another year.' },
    ],
    people: [v.id, ...matches.map((m) => m.id)],
  };
}

/** Handles the generic people cards; returns false if the card is not one of ours. */
export function decidePeople(sim: Sim, id: string, option: string) {
  if (id.startsWith('teach-')) {
    const m = sim.vById(Number(id.slice(6)));
    const c = sim.vById(Number(option));
    if (option === 'later' || !m?.alive || !c?.alive || c.gone) { if (m) sim.log(`${m.name} works alone for now.`); return true; }
    c.masterId = m.id;
    sim.log(`${sim.fullName(m)} takes ${sim.fullName(c)} as ${his(m)} apprentice.`, true);
    sim.moment({ v: c.id }, `Apprentice to ${m.name}`, 'work', 'joy');
    sim.assignJobs();
    return true;
  }
  if (id.startsWith('marry-')) {
    const v = sim.vById(Number(id.slice(6)));
    if (!v?.alive || v.gone || !eligible(sim, v)) return true;
    if (option === 'later') { sim.log(`${sim.fullName(v)} stays unmarried for now.`); return true; }
    if (option === 'outside') { marryOutside(sim, v); return true; }
    const m = option === 'choose' ? matchesFor(sim, v)[0] : sim.vById(Number(option));
    if (m && eligible(sim, m)) wed(sim, v, m);
    else marryOutside(sim, v);
    return true;
  }
  return false;
}

/** Under the residence law: [the spouse whose family the couple keeps, the spouse who joins it]. */
function joiner(sim: Sim, groom: Villager, bride: Villager): [Villager, Villager] {
  const law = sim.s.policies.residence;
  if (law === 'wife') return [bride, groom];
  if (law === 'larger') {
    const size = (v: Villager) => sim.present().filter((o) => o.familyId === v.familyId).length;
    if (size(bride) > size(groom)) return [bride, groom];
  }
  return [groom, bride];
}

export function wed(sim: Sim, a: Villager, b: Villager) {
  const groom = a.male ? a : b, bride = a.male ? b : a;
  const brideName = sim.fullName(bride), groomName = sim.fullName(groom);
  const [stays, joins] = joiner(sim, groom, bride);
  const fromFam = joins.familyId;
  joins.familyId = stays.familyId;
  const dowry = marriageTies(sim, fromFam, stays.familyId);
  groom.spouseId = bride.id; bride.spouseId = groom.id;
  groom.mood = Math.min(100, groom.mood + 10); bride.mood = Math.min(100, bride.mood + 10);
  moveTo(sim, [joins], sim.bById(stays.homeId)!);
  const text = (joins === bride ? `${groomName} marries ${brideName}.` : `${groomName} marries ${brideName} and joins the ${plural(famName(sim, stays.familyId))}.`)
    + (dowry > 0 ? ` The ${plural(famName(sim, fromFam))} send a dowry of ${dowry} ◎.` : '');
  sim.log(text, rolesOf(sim, groom).length > 0 || rolesOf(sim, bride).length > 0);
  sim.moment({ v: groom.id }, `${groom.name} and ${bride.name} are married`, 'heart', 'joy');
  sim.s.stats.notes.push(text);
  sim.assignJobs();
}

function marryOutside(sim: Sim, v: Villager) {
  const s = sim.s;
  s.east.opinion = Math.min(100, s.east.opinion + 3);
  const law = s.policies.residence;
  if (law === 'larger' || (law === 'husband') === v.male) {
    const used = new Set(sim.present().map((o) => o.name));
    const pool = v.male ? GIRL_NAMES : BOY_NAMES;
    const name = pool.find((n) => !used.has(n) && sim.rand() < 0.3) ?? pool.find((n) => !used.has(n)) ?? (v.male ? 'Ann' : 'Tom');
    const spouse = sim.makeVillager(s.nextId++, name, v.familyId, !v.male, Math.max(16, v.age + (v.male ? -3 : 1) + Math.floor(sim.rand() * 4)), v.homeId);
    spouse.bornFamilyId = OUTSIDER;
    spouse.traits = randomTraits(sim, 1);
    spouse.skills.farming = 15 + Math.floor(sim.rand() * 20);
    spouse.x = EAST_EDGE.x; spouse.z = EAST_EDGE.z;
    v.spouseId = spouse.id; spouse.spouseId = v.id;
    v.mood = Math.min(100, v.mood + 10);
    const text = `${sim.fullName(v)} marries ${name}, ${v.male ? 'a girl' : 'a young man'} from Eastmere, who comes to live in town.`;
    sim.log(text); s.stats.notes.push(text);
    sim.moment({ v: v.id }, `${v.name} marries ${name} of Eastmere`, 'heart', 'joy');
  } else {
    const t = mainTrade(v);
    const text = `${sim.fullName(v)} marries ${v.male ? 'a woman' : 'a man'} from Eastmere and leaves town.`;
    sim.log(text, v.skills[t] >= 40); s.stats.notes.push(text);
    sim.moment({ x: v.x, z: v.z }, `${v.name} leaves to marry in Eastmere`, 'east', 'news');
    for (const a of sim.present()) if (a.masterId === v.id) a.masterId = null;
    sim.sendAway(v);
  }
  sim.assignJobs();
}

const CLASH: Record<string, string> = { Clever: 'Slow learner', 'Slow learner': 'Clever', Strong: 'Frail', Frail: 'Strong' };
function randomTraits(sim: Sim, n: number, have: string[] = []) {
  const all = Object.keys(TRAITS).filter((t) => !EARNED_TRAITS.includes(t));
  const out = [...have];
  for (let tries = 0; out.length < n && tries < 20; tries++) {
    const t = all[Math.floor(sim.rand() * all.length)];
    if (!out.includes(t) && !out.some((o) => CLASH[o] === t)) out.push(t);
  }
  return out;
}

// ------------------------------------------------------------------ births
export function inheritTraits(sim: Sim, father: Villager, mother: Villager) {
  const out: string[] = [];
  for (const t of [...father.traits, ...mother.traits]) {
    if (EARNED_TRAITS.includes(t)) continue;
    if (out.length < 2 && !out.includes(t) && !out.some((o) => CLASH[o] === t) && sim.rand() < 0.35) out.push(t);
  }
  return out.length || sim.rand() > 0.4 ? out : randomTraits(sim, 1, out);
}

/** Often a child is named for a dead grandparent; otherwise a name nobody living has. */
export function babyName(sim: Sim, male: boolean, father: Villager, mother: Villager): { name: string; for?: Villager } {
  const living = new Set(sim.present().map((v) => v.name));
  const elders = [...father.parents, ...mother.parents].map((id) => sim.vById(id)).filter((v): v is Villager => !!v && !v.alive && v.male === male && !living.has(v.name));
  if (elders.length && sim.rand() < 0.4) { const e = elders[Math.floor(sim.rand() * elders.length)]; return { name: e.name, for: e }; }
  const pool = male ? BOY_NAMES : GIRL_NAMES;
  const free = pool.filter((n) => !living.has(n));
  const list = free.length ? free : pool;
  return { name: list[Math.floor(sim.rand() * list.length)] };
}

// ------------------------------------------------------------------ deaths
/** Consequences of a death or departure. Returns extra lines for a death card. */
export function afterLoss(sim: Sim, v: Villager, roles: string[]): string[] {
  const lines: string[] = [];
  const s = sim.s;
  const appr = sim.present().filter((a) => a.masterId === v.id);
  for (const a of appr) a.masterId = null;
  if (appr.length) {
    const a = appr.sort((x, y) => y.skills[mainTrade(v)] - x.skills[mainTrade(v)])[0];
    const line = `${sim.fullName(a)}, ${his(v)} apprentice, carries on ${his(v)} craft (${TRADE_NOUN[mainTrade(v)]} ${Math.round(a.skills[mainTrade(v)])}).`;
    sim.log(line); lines.push(line);
  }
  for (const t of CRAFTS) {
    if (v.skills[t] < 40) continue;
    const others = sim.present().filter((o) => o !== v && o.skills[t] >= 40);
    if (others.length) continue;
    const best = sim.present().filter((o) => o !== v).sort((a, b) => b.skills[t] - a.skills[t])[0];
    const line = t === 'baking'
      ? `Nobody left in town can bake fine bread.${best ? ` The best baker now is ${sim.fullName(best)} (${Math.round(best.skills.baking)}).` : ''}`
      : `The town's best ${TRADE_NOUN[t]} is gone.${best ? ` ${sim.fullName(best)} knows the most now (${Math.round(best.skills[t])}).` : ''}`;
    sim.log(line, true); lines.push(line);
    s.stats.alert = true;
  }
  const fam = s.families.find((f) => f.id === v.familyId);
  const wasHead = fam?.headId === v.id;
  updateHeads(sim);
  if (wasHead && fam) {
    const next = sim.vById(fam.headId);
    lines.push(next ? `${sim.fullName(next)} is now head of the ${plural(fam.name)}.` : `The ${fam.name} line has ended.`);
  }
  tidyHouseholds(sim);
  void roles;
  return lines;
}

// ------------------------------------------------------------------ key people
export interface KeyInfo {
  key: number[];
  roles: Map<number, string[]>;
  event: Set<number>; // in an active event: shown with a marker above their head
}

/** Roles that make someone key. Computed fresh; cheap enough for a few hundred people. */
export function keyInfo(sim: Sim): KeyInfo {
  const s = sim.s;
  const roles = new Map<number, string[]>();
  const rank = new Map<number, number>();
  const add = (id: number, role: string, r: number) => {
    const list = roles.get(id) ?? [];
    if (!list.includes(role)) list.push(role);
    roles.set(id, list);
    rank.set(id, Math.min(rank.get(id) ?? 9, r));
  };
  const people = sim.present();
  const event = new Set<number>();
  // In an active event
  const card = s.cards[0];
  if (card?.people) {
    const label = card.id.startsWith('marry-') ? 'Marriage candidate' : 'Apprentice candidate';
    card.people.forEach((id, i) => {
      if (i === 0 && card.id.startsWith('teach-')) return; // the master is key anyway
      add(id, i === 0 && card.id.startsWith('marry-') ? 'Ready to marry' : label, 0);
      event.add(id);
    });
  }
  for (const v of people) if (v.job === 'envoy') { add(v.id, 'Traveling', 0); event.add(v.id); }
  const bren = sim.bren();
  if (bren?.alive) {
    event.add(bren.id);
    for (const v of people) if (v.masterId === bren.id) event.add(v.id);
  }
  // Heads of the larger families
  const sizes = new Map<number, number>();
  for (const v of people) sizes.set(v.familyId, (sizes.get(v.familyId) ?? 0) + 1);
  const fams = s.families.filter((f) => f.headId != null && sizes.get(f.id)).sort((a, b) => (sizes.get(b.id) ?? 0) - (sizes.get(a.id) ?? 0)).slice(0, 6);
  for (const f of fams) if ((sim.vById(f.headId)?.age ?? 0) >= 16) add(f.headId!, `Head of the ${plural(f.name)}`, 1);
  // The head of the richest family (silver per member), if it is rich
  const richest = s.families.filter((f) => f.headId != null && sizes.get(f.id) && familyTier(sim, f) === 'rich')
    .sort((a, b) => b.purse / sizes.get(b.id)! - a.purse / sizes.get(a.id)!)[0];
  if (richest) add(richest.headId!, 'Richest family', 1);
  const ruling = s.families.find((f) => f.id === s.power?.rulerId);
  if (ruling && ruling.headId != null && sizes.get(ruling.id)) add(ruling.headId, 'Leads the town', 0);
  // The best in each trade, and who they teach
  for (const t of CRAFTS) {
    const best = people.filter((v) => v.age >= LIFE.adult).sort((a, b) => b.skills[t] - a.skills[t])[0];
    if (!best || best.skills[t] < 60) continue;
    add(best.id, `${best.skills[t] >= MASTER_SKILL ? 'Master' : 'Best'} ${TRADE_NOUN[t]}`, 2);
    for (const a of people) if (a.masterId === best.id) add(a.id, `Apprentice ${TRADE_NOUN[t]}`, 3);
  }
  const ordered = [...rank.entries()].sort((a, b) => a[1] - b[1] || (sim.vById(b[0])!.age - sim.vById(a[0])!.age)).map(([id]) => id);
  const key = ordered.slice(0, 10);
  for (const id of s.pins) if (!key.includes(id) && sim.vById(id)?.alive && !sim.vById(id)?.gone) key.push(id);
  for (const id of s.pins) event.add(id);
  return { key, roles, event };
}

export function rolesOf(sim: Sim, v: Villager) {
  return keyInfo(sim).roles.get(v.id) ?? [];
}

/** Starting skills record. */
export function noSkills(): Record<Trade, number> {
  return { baking: 0, milling: 0, farming: 0, woodcutting: 0, building: 0, smithing: 0, healing: 0 };
}
