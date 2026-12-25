// The region: the town's neighbours as living towns (GAME_DESIGN 12.1–12.5). Each neighbour is a lighter model of
// a town (people, food, wealth, a ruler with traits who ages, dies and is succeeded or overthrown, a government),
// whose opinion of us drifts toward what its ruler and our dealings make it. Envoys are villagers who walk the road
// and carry gifts and proposals; a charming envoy does better, and a hostile town may hold one. Neighbours act on
// their own: gifts, marriage offers, pleas in a famine, refugees, demands for tribute and threats of war, all
// announced ahead. Eastmere is one of them; its opinion stays s.east.opinion (trade, requests and market use it).
import type { Sim } from './sim';
import type { AimView, Card, EnvoyAim, GovType, Neighbour, NeighbourView, RegionState, RegionView, Ruler, StewardIssue, TownId, Villager } from './types';
import { DAY_SECS, EAST_EDGE } from './data';
import { GOV } from './gov';
import { priestOf } from './faith';
import { familyComes } from './lineage';
import { burnFor } from './fire';
import { canDeclare, marchMen, startWar } from './war';
import { inside, palisade, wallCover } from './walls';

// ------------------------------------------------------------------ tuning
export const GIFT_COST = 25;
/** Opinion each envoy aim needs. */
const NEEDS: Record<EnvoyAim, number> = { gift: 0, trade: 35, marriage: 50, defence: 60, tribute: 0, stir: 0, pretender: 0 };
/** Meddling: what it costs, and how likely the envoy is caught at it. */
export const STIR_COST = 20, PRETENDER_COST = 45, PRETENDER_UNREST = 40;
const PACT_SEASONS = { trade: 12, defence: 16, tribute: 8 };
/** A trade pact brings this much silver a season from outside. */
const PACT_TRADE_SILVER = 3;
/** Share of a neighbour's people who can fight, by its ruler's leaning. */
const MIL = { base: 0.18, warlike: 0.3, timid: 0.12 };
const SEASONS = ['spring', 'summer', 'autumn', 'winter'];

/** What a neighbour's ruler is like. These drive how the town feels about us and what it does. */
export const RULER_TRAITS: Record<string, { desc: string; op: number }> = {
  Warlike: { desc: 'Looks for weakness', op: -15 },
  Greedy: { desc: 'Wants silver', op: -5 },
  Pious: { desc: 'Cares for faith', op: 0 }, // +12 if the town keeps a priest, −8 if not
  Fair: { desc: 'Keeps faith with neighbours', op: 8 },
  Cunning: { desc: 'Plays a long game', op: 0 },
  Timid: { desc: 'Avoids a fight', op: 5 },
  Proud: { desc: 'Quick to take offence', op: -8 },
  Generous: { desc: 'Open-handed', op: 12 },
};
const TRAITS = Object.keys(RULER_TRAITS);
const MEN = ['Aldred', 'Hrodric', 'Eadric', 'Wulfstan', 'Osgar', 'Cuthred', 'Godwin', 'Leofric', 'Sigebert', 'Ulf', 'Wystan', 'Hereward', 'Oswy', 'Beorn', 'Tostig'];
const WOMEN = ['Hild', 'Aelfgifu', 'Edith', 'Wynflaed', 'Ebba', 'Mildred', 'Osthryth', 'Cyneburg', 'Gytha', 'Aethel', 'Sunniva', 'Werburh'];

const TITLE: Partial<Record<GovType, [string, string]>> = {
  chieftain: ['Chief', 'Chief'], lord: ['Lord', 'Lady'], tyrant: ['Lord', 'Lady'], theocracy: ['Abbot', 'Abbess'],
  council: ['Headman', 'Headwoman'], elected: ['Lord', 'Lady'], oligarchy: ['Alderman', 'Alderwoman'],
};
export const titleOf = (n: Neighbour) => (n.id === 'eastmere' && n.gov === 'council' ? (n.leader.female ? 'Headwoman' : 'Headman') : (TITLE[n.gov] ?? ['Leader', 'Leader'])[n.leader.female ? 1 : 0]);
const who = (n: Neighbour) => `${titleOf(n)} ${n.leader.name} of ${n.name}`;

// ------------------------------------------------------------------ state
const R = (sim: Sim) => sim.s.region as RegionState;
const town = (sim: Sim, id: TownId) => R(sim).towns.find((t) => t.id === id)!;

export function regionNewGame(sim: Sim) {
  const s = sim.s;
  const ruler = (name: string, female: boolean, age: number, traits: string[]): Ruler => ({ name, female, age, traits, since: 0 });
  const t = (id: TownId, name: string, dir: string, x: number, y: number, days: number, gov: GovType, leader: Ruler, heir: Ruler | null, families: string[], pop: number, food: number, opinion: number): Neighbour =>
    ({ id, name, dir, x, y, days, gov, leader, heir, families, pop, food, wealth: pop * 2, unrest: 10, opinion, grudge: 0, pacts: {}, plan: null, news: [] });
  s.region = {
    envoys: [],
    towns: [
      t('eastmere', 'Eastmere', 'east', 86, 46, 1, 'council', ruler('Aldred', false, 52, ['Fair', 'Cunning']), null, ['Wick', 'Marsh', 'Tanner', 'Reeve'], 60, 1.6, s.east.opinion),
      t('wulfstead', 'Wulfstead', 'north', 50, 9, 2, 'lord', ruler('Hrodric', false, 41, ['Warlike', 'Proud']), ruler('Eadric', false, 17, ['Proud']), ['Wulfing', 'Gael', 'Brand'], 46, 1.4, 25),
      t('brackwater', 'Brackwater', 'south', 38, 90, 2, 'theocracy', ruler('Hild', true, 58, ['Pious', 'Generous']), null, ['Abbey', 'Fenn', 'Haldane'], 52, 1.5, 35),
      t('coldridge', 'Coldridge', 'west', 9, 38, 3, 'chieftain', ruler('Grim', false, 34, ['Greedy', 'Cunning']), null, ['Stone', 'Raven', 'Holt'], 30, 0.8, 20),
    ],
  };
}

/** On load: old saves get the region. */
export function regionLoad(sim: Sim) { if (!sim.s.region) regionNewGame(sim); }

// Eastmere's opinion lives in s.east (trade, requests and market day read it there).
export const opinionOf = (sim: Sim, n: Neighbour) => (n.id === 'eastmere' ? sim.s.east.opinion : n.opinion);
function setOpinion(sim: Sim, n: Neighbour, v: number) {
  const x = Math.max(0, Math.min(100, v));
  if (n.id === 'eastmere') sim.s.east.opinion = x;
  n.opinion = x;
}
const addOpinion = (sim: Sim, n: Neighbour, d: number) => setOpinion(sim, n, opinionOf(sim, n) + d);

/** Men 16–50, well and at home: who the town could call up. */
export function levyPeople(sim: Sim) { return sim.present().filter((v) => v.male && v.age >= 16 && v.age <= 50 && v.sick <= 0 && !v.away && v.job !== 'envoy' && v.job !== 'trader'); }
export function levy(sim: Sim) { return levyPeople(sim).length; }
export function soldiersOf(n: Neighbour) {
  const t = n.leader.traits;
  const m = t.includes('Warlike') ? MIL.warlike : t.includes('Timid') ? MIL.timid : MIL.base;
  return Math.round(n.pop * (m + (n.gov === 'lord' || n.gov === 'tyrant' ? 0.04 : 0)));
}

/** Where a neighbour's opinion drifts: its ruler's nature, our faith, pacts and old grudges. */
function targetOpinion(sim: Sim, n: Neighbour) { return 35 + opinionParts(sim, n).reduce((a, [d]) => a + d, 0); }
/** What their view of us is made of, as [amount, reason]: the ruler's nature, our faith, pacts, grudges, deeds. */
export function opinionParts(sim: Sim, n: Neighbour): [number, string][] {
  const out: [number, string][] = [];
  const faith = priestOf(sim) ? 12 : sim.s.buildings.some((b) => (b.kind === 'chapel' || b.kind === 'shrine') && b.built >= 1) ? 4 : -3;
  for (const tr of n.leader.traits) {
    if (tr === 'Pious') out.push([faith, faith > 0 ? 'a pious ruler: likes our faith' : 'a pious ruler: we keep no priest']);
    else if (RULER_TRAITS[tr]?.op) out.push([RULER_TRAITS[tr].op, `${n.leader.name} is ${tr.toLowerCase()}`]);
  }
  if (n.ours) out.push([20, 'its ruler owes us the seat']);
  if (n.pacts.trade) out.push([10, 'the trade pact']);
  if (n.pacts.marriage) out.push([15, 'bound by marriage']);
  if (n.pacts.defence) out.push([10, 'the defence pact']);
  if ((n.pacts.tribute ?? 0) > 0) out.push([-15, 'the tribute they pay us']);
  if (n.pacts.vassal) out.push([-10, 'sworn to us by force']);
  if (n.grudge) out.push([-n.grudge, 'old grudges']);
  for (const d of n.deeds ?? []) if (d.until > sim.s.season) out.push([d.d, d.text]);
  return out;
}
/** Something we did that they will remember for a few years. */
function remember(sim: Sim, n: Neighbour, text: string, d: number, years = 3) {
  n.deeds = (n.deeds ?? []).filter((x) => x.until > sim.s.season && x.text !== text);
  n.deeds.push({ text, d, until: sim.s.season + years * 4 });
}

function news(sim: Sim, n: Neighbour, text: string, chronicle = false) {
  n.news.push(`Year ${sim.year}, ${SEASONS[sim.s.season % 4]}: ${text}`);
  if (n.news.length > 6) n.news.shift();
  if (chronicle) sim.log(text, true);
}

const pick = <T>(sim: Sim, l: T[]) => l[Math.floor(sim.rand() * l.length)];
function newRuler(sim: Sim, keep: string[] = [], not = ''): Ruler {
  const female = sim.rand() < 0.3;
  let name = pick(sim, female ? WOMEN : MEN);
  while (name === not) name = pick(sim, female ? WOMEN : MEN);
  const traits = [...keep];
  const CLASH: Record<string, string> = { Warlike: 'Timid', Timid: 'Warlike', Generous: 'Greedy', Greedy: 'Generous', Fair: 'Cunning', Cunning: 'Fair' };
  while (traits.length < 2) { const t = pick(sim, TRAITS); if (!traits.includes(t) && !traits.some((o) => CLASH[o] === t)) traits.push(t); }
  return { name, female, age: 25 + Math.floor(sim.rand() * 25), traits: traits.slice(0, 2), since: sim.s.season };
}
const traitWords = (r: Ruler) => r.traits.map((t) => t.toLowerCase()).join(' and ');

// ------------------------------------------------------------------ the season
export function regionSeason(sim: Sim) {
  const s = sim.s, season = s.season % 4;
  const notes = s.stats.notes;
  for (const n of R(sim).towns) {
    // People, food and wealth.
    if (season === 2) { // the harvest
      const q = (n.id === 'coldridge' ? 0.45 : 0.55) + sim.rand() * (n.id === 'coldridge' ? 0.85 : 0.9);
      n.food = Math.max(0, Math.min(3, n.food * 0.6 + 0.6 + (q - 1) * 1.6)); // settles near 1.5 (lower for poor Coldridge): famine takes bad years in a row
      if (n.food < 0.5) {
        n.pop = Math.max(12, Math.round(n.pop * 0.92));
        n.unrest += 30;
        news(sim, n, `A bad harvest: ${n.name} goes hungry.`);
        famine(sim, n);
      } else if (q > 1.2) news(sim, n, `A good harvest in ${n.name}.`);
    }
    if (season === 0) {
      n.pop = Math.round(n.pop * (1 + 0.01 + 0.015 * Math.min(n.food, 2)));
      n.leader.age++; if (n.heir) n.heir.age++;
      n.grudge = Math.max(0, n.grudge - 1);
      succession(sim, n);
    }
    n.wealth += n.pop * 0.25 + (n.pacts.trade ? 3 : 0);
    // Unrest, and a coup when it boils over.
    const t = n.leader.traits;
    n.unrest = Math.max(0, n.unrest + (15 - n.unrest) * 0.25 + (t.includes('Greedy') ? 3 : 0) + (t.includes('Proud') ? 2 : 0) - (t.includes('Fair') ? 3 : 0) + ((n.pacts.tribute ?? 0) > 0 ? 5 : 0));
    if (n.unrest > 60 && sim.rand() < 0.3) coup(sim, n);
    // Opinion drifts toward what the ruler and our dealings make it (Eastmere's slowly: our own dealings move it most).
    const op = opinionOf(sim, n), target = targetOpinion(sim, n);
    if (op > target || op < target - 2) setOpinion(sim, n, op + (target - op) * (n.id === 'eastmere' ? 0.06 : 0.12));
    // Pacts: run out, pay.
    const p = n.pacts;
    if (p.trade && p.trade <= s.season) { delete p.trade; news(sim, n, `The trade pact with ${n.name} has run its course.`, true); }
    else if (p.trade && n.id !== 'eastmere') { s.treasury += PACT_TRADE_SILVER; s.flags.outsideSilver = Math.round((((s.flags.outsideSilver as number) ?? 0) + PACT_TRADE_SILVER) * 10) / 10; }
    if (p.defence && p.defence <= s.season) { delete p.defence; news(sim, n, `The defence pact with ${n.name} has run out.`, true); }
    if (p.tribute && p.tributeTo != null && p.tributeTo <= s.season) { delete p.tribute; delete p.tributeTo; news(sim, n, `Tribute between the town and ${n.name} ends.`, true); }
    if (p.tribute && p.tribute > 0) {
      const paid = Math.min(p.tribute, Math.floor(n.wealth));
      n.wealth -= paid; s.treasury += paid;
      s.flags.outsideSilver = Math.round((((s.flags.outsideSilver as number) ?? 0) + paid) * 10) / 10;
      notes.push(`${n.name} paid ${paid} ◎ in tribute.`);
    } else if (p.tribute && p.tribute < 0) {
      const owe = -p.tribute;
      if (s.treasury >= owe) { s.treasury -= owe; n.wealth += owe; notes.push(`We paid ${n.name} ${owe} ◎ in tribute.`); }
      else { delete p.tribute; delete p.tributeTo; addOpinion(sim, n, -15); n.grudge += 8; news(sim, n, `We could not pay ${n.name} its tribute. ${titleOf(n)} ${n.leader.name} is furious.`, true); if (n.leader.traits.includes('Warlike') || n.leader.traits.includes('Proud')) planWar(sim, n, true); }
    }
    plans(sim, n);
    events(sim, n);
  }
  // Envoys held abroad: freed in time, or worse.
  for (const e of [...R(sim).envoys]) if (e.phase === 'held') {
    const n = town(sim, e.town), v = sim.vById(e.who);
    if (!v?.alive) { R(sim).envoys.splice(R(sim).envoys.indexOf(e), 1); continue; }
    const r = sim.rand();
    if (r < 0.15) { free(sim, e); news(sim, n, `${n.name} lets ${sim.fullName(v)} go home.`, true); }
    else if (r < 0.2 && n.leader.traits.includes('Warlike')) {
      R(sim).envoys.splice(R(sim).envoys.indexOf(e), 1);
      sim.die(v, `the ${titleOf(n).toLowerCase()} of ${n.name}'s cruelty`);
    }
  }
}

function succession(sim: Sim, n: Neighbour) {
  const age = n.leader.age;
  if (age < 45 || sim.rand() > (age - 45) * 0.015) return;
  const old = who(n);
  let next: Ruler;
  if ((n.gov === 'lord' || n.gov === 'tyrant') && n.heir) { next = { ...n.heir, since: sim.s.season }; if (next.traits.length < 2) next = { ...next, traits: newRuler(sim, next.traits).traits }; }
  else next = newRuler(sim, [], n.leader.name);
  n.leader = next; n.ours = false;
  n.heir = n.gov === 'lord' || n.gov === 'tyrant' ? { ...newRuler(sim), age: 4 + Math.floor(sim.rand() * 14), traits: [pick(sim, TRAITS)] } : null;
  n.unrest += 10;
  const target = targetOpinion(sim, n);
  setOpinion(sim, n, (opinionOf(sim, n) + target) / 2); // a new ruler, a new view of us
  news(sim, n, `${old} has died. ${who(n)} rules now, ${next.age}, ${traitWords(next)}.`, true);
}

function coup(sim: Sim, n: Neighbour) {
  const old = who(n);
  const flip: Partial<Record<GovType, GovType>> = { lord: 'tyrant', tyrant: 'chieftain', theocracy: 'council', chieftain: 'chieftain', council: 'lord' };
  n.gov = flip[n.gov] ?? 'chieftain';
  n.leader = newRuler(sim, [], n.leader.name);
  n.heir = n.gov === 'lord' || n.gov === 'tyrant' ? { ...newRuler(sim), age: 3 + Math.floor(sim.rand() * 12), traits: [pick(sim, TRAITS)] } : null;
  n.unrest = 20; n.ours = false;
  if (n.pacts.vassal) { delete n.pacts.vassal; delete n.pacts.tribute; delete n.pacts.tributeTo; n.grudge += 5; }
  n.plan = null;
  setOpinion(sim, n, (opinionOf(sim, n) + targetOpinion(sim, n)) / 2);
  news(sim, n, `${n.name} rises against ${old}. The ${pick(sim, n.families)} family takes the seat: ${who(n)}, ${traitWords(n.leader)}. ${GOV[n.gov].label} now.`, true);
  sim.stopSkip(`A coup in ${n.name}`);
}

// ------------------------------------------------------------------ what neighbours do
function planWar(sim: Sim, n: Neighbour, force = false) {
  if (n.plan || n.pacts.marriage || (!force && (n.calm ?? 0) > sim.s.season)) return;
  if (!force && soldiersOf(n) < levy(sim) * 0.7) return;
  n.plan = { kind: 'war', due: sim.s.season + 2 };
  news(sim, n, `${who(n)} is considering war on the town.`, true);
  sim.stopSkip(`${n.name} threatens war`);
  sim.s.cards.push({
    id: `rg-threat-${n.id}`, kind: 'decision', title: `${n.name} is considering war`,
    body: `<p>Word comes along the road: ${who(n)} is gathering men, and talks of the town. ${n.name} can put about <b>${soldiersOf(n)}</b> in the field; we could call up <b>${levy(sim)}</b>.</p><p>They will come in about two seasons, unless they think better of it. A gift or an envoy may turn them.</p>`,
    options: [
      { id: 'gift', label: `Send a gift now (${GIFT_COST * 2} ◎)`, hint: 'Warms them a good deal.' },
      { id: 'wait', label: 'We will see', hint: 'Send an envoy from the Region page, or make ready.' },
    ],
  });
}

function plans(sim: Sim, n: Neighbour) {
  const s = sim.s, op = opinionOf(sim, n), t = n.leader.traits;
  if (n.plan) {
    if (op >= 25 || n.pacts.marriage) { news(sim, n, `${who(n)} thinks better of war with the town.`, true); n.plan = null; n.calm = s.season + 4; return; }
    if (n.plan.due > s.season) return;
    // Due: an army marches on the town (a small town sends riders with a demand instead).
    n.plan = null;
    n.calm = s.season + 6;
    if (soldiersOf(n) >= 6 && !s.war) { startWar(sim, n, 1); return; }
    const ask = Math.max(20, Math.round(n.pop * 0.6));
    sim.stopSkip(`${n.name} at the edge of town`);
    s.cards.push({
      id: `rg-demand-${n.id}`, kind: 'decision', title: `Riders from ${n.name}`,
      body: `<p>Men of ${n.name} come to the edge of the fields under ${who(n)}'s banner. They want <b>${ask} ◎</b>, or they will burn what they find.</p>`,
      options: [
        { id: `pay-${ask}`, label: `Pay ${ask} ◎`, hint: s.treasury >= ask ? 'They ride home.' : 'The treasury hasn\'t enough.' },
        { id: 'refuse', label: 'Refuse', hint: 'They raid: fire and theft.' },
      ],
    });
    return;
  }
  if (n.id === 'eastmere' && op >= 10) return; // Eastmere is a market town: it trades, it doesn't raid
  if (n.pacts.vassal) { vassalSeason(sim, n); return; }
  if (op < 25 && (t.includes('Cunning') || t.includes('Greedy')) && sim.rand() < 0.12) meddle(sim, n);
  const hostile = op < 15 && (t.includes('Warlike') || t.includes('Greedy') || n.food < 0.6);
  if (hostile && sim.rand() < 0.15) { planWar(sim, n); return; }
  // A greedy, strong neighbour demands tribute.
  if (t.includes('Greedy') && op < 35 && !n.pacts.tribute && (n.calm ?? 0) <= s.season && soldiersOf(n) >= levy(sim) * 1.2 && sim.rand() < 0.12) {
    n.calm = s.season + 4;
    const amt = Math.max(5, Math.round(n.pop * 0.2));
    s.cards.push({
      id: `rg-tribute-${n.id}-${amt}`, kind: 'decision', title: `${n.name} demands tribute`,
      body: `<p>${who(n)} sends word: the town lives under ${n.name}'s spears, and should pay for it. <b>${amt} ◎ a season</b> for two years.</p><p>${n.name} can field about ${soldiersOf(n)}; we could call up ${levy(sim)}.</p>`,
      options: [{ id: 'pay', label: `Pay ${amt} ◎ a season`, hint: 'They are satisfied, for now.' }, { id: 'refuse', label: 'Refuse', hint: 'They will not forget it.' }],
    });
    sim.stopSkip(`${n.name} demands tribute`);
  }
}

/** A hostile neighbour slips silver to a family in our town that is out of sorts with the leadership. */
function meddle(sim: Sim, n: Neighbour) {
  const s = sim.s;
  const fams = s.families.filter((f) => !f.backer && !f.origin && sim.present().some((v) => v.familyId === f.id && v.age >= 18));
  const f = fams.sort((a, b) => (a.favor ?? 0) - (b.favor ?? 0))[0];
  if (!f || (f.favor ?? 0) > 5) return;
  f.backer = n.id; f.backedTo = s.season + 8; f.purse += 15; f.favor = Math.max(-50, (f.favor ?? 0) - 10);
  sim.stopSkip(`${n.name}'s silver in the town`);
  s.cards.push({
    id: `rg-meddle-${n.id}-${f.id}`, kind: 'decision', title: `${n.name}'s silver in the town`,
    body: `<p>Word reaches the hall: men from ${n.name} have been seen at the ${f.name} house, and the ${f.name} family is spending freely. ${who(n)} is buying friends in the town, and stirring the family against its leadership.</p>`,
    options: [
      { id: 'expel', label: "Send ${n.name}'s men packing".replace('${n.name}', n.name), hint: `The meddling stops. The ${f.name} family is sullen; ${n.name} is affronted.` },
      { id: 'buy', label: 'Win the family back (15 ◎)', hint: s.treasury >= 15 ? `Silver for the ${f.name} family: their favour returns.` : "The treasury hasn't enough." },
      { id: 'let', label: 'Let it be', hint: 'The family stays restless, and unrest grows while the silver flows.' },
    ],
  });
}
/** A sworn town: it pays and sends men; it chafes, and when it can it throws off the oath. */
function vassalSeason(sim: Sim, n: Neighbour) {
  const s = sim.s;
  n.unrest += 4;
  if (n.pacts.vassal! <= s.season) { delete n.pacts.vassal; delete n.pacts.tribute; delete n.pacts.tributeTo; news(sim, n, `${n.name}'s oath to the town has run its course.`, true); return; }
  const strong = soldiersOf(n) > levy(sim) * 1.1;
  if ((n.unrest > 60 || strong || opinionOf(sim, n) < 8) && sim.rand() < 0.25) {
    delete n.pacts.vassal; delete n.pacts.tribute; delete n.pacts.tributeTo; n.grudge += 5;
    news(sim, n, `${n.name} throws off its oath to the town. ${who(n)} will pay no more.`, true);
    sim.stopSkip(`${n.name} renounces its oath`);
    if (n.leader.traits.includes('Warlike') || n.leader.traits.includes('Proud')) planWar(sim, n, true);
  }
}
/** The player's answer to meddling (card rg-meddle-<town>-<family>). */
function decideMeddle(sim: Sim, n: Neighbour, famId: number, option: string) {
  const s = sim.s, f = s.families.find((x) => x.id === famId);
  if (!f) return;
  if (option === 'expel') { f.backer = undefined; f.favor = Math.max(-50, (f.favor ?? 0) - 5); addOpinion(sim, n, -5); news(sim, n, `We sent ${n.name}'s agents out of the town.`, true); }
  else if (option === 'buy' && s.treasury >= 15) { s.treasury -= 15; f.purse += 15; f.favor = Math.min(50, (f.favor ?? 0) + 15); f.backer = undefined; sim.log(`The ${f.name} family takes the town's silver, and turns from ${n.name}.`, true); }
}
/** Unrest fed by a neighbour's silver in a family's purse (unrest.ts grievances). */
export function meddleUnrest(sim: Sim): [number, string] | null {
  const s = sim.s;
  for (const f of s.families) if (f.backer && (f.backedTo ?? 0) <= s.season) f.backer = undefined;
  const b = s.families.filter((f) => f.backer);
  return b.length ? [6 * b.length, `${town(sim, b[0].backer!).name}'s silver`] : null;
}

function events(sim: Sim, n: Neighbour) {
  const s = sim.s, op = opinionOf(sim, n), t = n.leader.traits, season = s.season % 4;
  // A friend's gift.
  if (season === 1 && op > 65 && (t.includes('Generous') || t.includes('Fair')) && sim.rand() < 0.3) {
    const r = sim.rand();
    let what: string;
    if (r < 0.35) { s.stock.wheat += 30; what = '30 wheat'; }
    else if (r < 0.6) { s.stock.veg += 30; what = '30 vegetables'; }
    else if (r < 0.8) { s.stock.tools[1] += 4; what = '4 fine tools'; }
    else { s.treasury += 10; s.flags.outsideSilver = Math.round((((s.flags.outsideSilver as number) ?? 0) + 10) * 10) / 10; what = '10 ◎'; }
    news(sim, n, `${who(n)} sends the town a gift: ${what}.`, true);
  }
  // A match offered.
  if (op > 55 && !n.pacts.marriage && sim.rand() < 0.1) {
    const groom = single(sim);
    if (groom) {
      const f = sim.s.families.find((x) => x.id === groom.familyId);
      s.cards.push({
        id: `rg-match-${n.id}-${groom.id}`, kind: 'decision', title: `${n.name} offers a match`, people: [groom.id],
        body: `<p>${who(n)} offers a marriage: one of the ${n.families[0]} family for <b>${sim.fullName(groom)}</b> (${groom.age}) of the ${f?.name ?? ''} family. The newcomer would come to live in the town.</p><p>A marriage binds the towns: ${n.name} would not make war on us while it holds.</p>`,
        options: [{ id: 'yes', label: 'Accept the match', hint: `${n.name} thinks warmly of us.` }, { id: 'no', label: 'Decline politely', hint: 'A small slight.' }],
      });
    }
  }
}

function famine(sim: Sim, n: Neighbour) {
  const s = sim.s;
  s.cards.push({
    id: `rg-plea-${n.id}`, kind: 'decision', title: `${n.name} is starving`,
    body: `<p>The harvest failed in ${n.name}. ${who(n)} begs the town for grain to see them through the winter.</p>`,
    options: [
      { id: 'wheat', label: 'Send 30 wheat', hint: s.stock.wheat >= 30 ? `${n.name} will remember it.` : `We have ${Math.floor(s.stock.wheat)}.` },
      { id: 'bread', label: 'Send 20 bread', hint: s.stock.bread[0] >= 20 ? 'Crude bread, but bread.' : `We have ${s.stock.bread[0]} crude.` },
      { id: 'no', label: 'We have none to spare', hint: 'They will remember that too.' },
    ],
  });
  // A family may give up on home and ask to settle here.
  if (sim.rand() < 0.35) s.cards.push({
    id: `rg-refugees-${n.id}`, kind: 'decision', title: `A family from ${n.name}`,
    body: `<p>A hungry family from ${n.name} comes along the road with what they can carry, and asks to settle in the town.</p>`,
    options: [{ id: 'yes', label: 'Take them in', hint: 'More hands, more mouths.' }, { id: 'no', label: 'Turn them away', hint: 'The town is full.' }],
  });
  sim.stopSkip(`Famine in ${n.name}`);
}

/** An unmarried adult of the town to marry into a neighbour's family (or be offered a match). */
function single(sim: Sim) {
  const inCard = new Set(sim.s.cards.flatMap((c) => c.people ?? []));
  return sim.present().filter((v) => v.age >= 18 && v.age <= 32 && v.spouseId == null && !v.away && v.job !== 'envoy' && v.job !== 'trader' && v.job !== 'priest' && !inCard.has(v.id))
    .sort((a, b) => a.age - b.age)[0];
}

/** A spouse from a neighbour comes to marry one of ours. */
function spouseArrives(sim: Sim, n: Neighbour, v: Villager) {
  const s = sim.s;
  const sp = sim.makeVillager(s.nextId++, pick(sim, v.male ? WOMEN : MEN), v.familyId, !v.male, Math.max(17, v.age - 2 + Math.floor(sim.rand() * 5)), v.homeId);
  sp.x = EAST_EDGE.x; sp.z = EAST_EDGE.z;
  const home = sim.bById(v.homeId);
  if (home) sp.plan = [sim.walkB(home)];
  sp.spouseId = v.id; v.spouseId = sp.id;
  sp.traits = [pick(sim, ['Charming', 'Steady', 'Kind', 'Shrewd', 'Devout', 'Cheerful'])];
  n.pacts.marriage = true;
  sim.log(`${sp.name} of ${n.name} marries ${sim.fullName(v)} and comes to live in the town. The towns are bound by it.`, true);
  sim.moment({ v: sp.id }, `${sp.name} arrives from ${n.name}`, 'family', 'joy');
}

// ------------------------------------------------------------------ envoys
const SCORE: Record<string, number> = { Charming: 30, Shrewd: 20, Clever: 12, Kind: 6, Cheerful: 6, Steady: 4, Gruff: -15, Stubborn: -8 };
function envoyScore(v: Villager, n?: Neighbour) {
  let k = v.traits.reduce((a, t) => a + (SCORE[t] ?? 0), 0) + (v.age >= 25 && v.age <= 55 ? 5 : 0);
  if (n?.leader.traits.includes('Pious') && v.traits.includes('Devout')) k += 12;
  return k;
}
export function envoyCandidates(sim: Sim) {
  const inCard = new Set(sim.s.cards.flatMap((c) => c.people ?? []));
  return sim.present().filter((v) => v.age >= 18 && v.age <= 62 && v.sick <= 0 && !v.away && v.job !== 'envoy' && v.job !== 'trader' && v.job !== 'priest' && !inCard.has(v.id))
    .sort((a, b) => envoyScore(b) - envoyScore(a) || b.age - a.age).slice(0, 3);
}

function odds(sim: Sim, n: Neighbour, aim: EnvoyAim, v: Villager | null) {
  const op = opinionOf(sim, n), t = n.leader.traits, bonus = v ? Math.max(-0.1, envoyScore(v, n) / 200) : 0;
  let p = 1;
  if (aim === 'trade') p = 0.45 + (op - 35) / 80 + (t.includes('Greedy') ? 0.1 : 0);
  if (aim === 'marriage') p = 0.4 + (op - 50) / 70 + (t.includes('Proud') ? -0.1 : 0);
  if (aim === 'defence') p = 0.35 + (op - 60) / 60 + (t.includes('Warlike') ? 0.1 : 0) + (t.includes('Timid') ? -0.1 : 0);
  if (aim === 'tribute') p = 0.3 + (levy(sim) / Math.max(1, soldiersOf(n)) - 1.3) * 0.5 + (t.includes('Timid') ? 0.25 : 0) - (t.includes('Proud') ? 0.2 : 0) - (t.includes('Warlike') ? 0.15 : 0);
  if (aim === 'stir') p = 0.7 - (n.unrest < 20 ? 0.1 : 0);
  if (aim === 'pretender') p = 0.25 + (n.unrest - PRETENDER_UNREST) / 60 + (n.gov === 'tyrant' ? 0.15 : 0);
  return aim === 'gift' ? 1 : Math.max(0.05, Math.min(0.95, p + bonus));
}
/** How likely a meddling envoy is caught: a cunning envoy less, a cunning ruler more. */
function caughtOdds(n: Neighbour, aim: EnvoyAim, v: Villager | null) {
  if (aim !== 'stir' && aim !== 'pretender') return 0;
  return Math.max(0.05, (aim === 'pretender' ? 0.3 : 0.2) + (n.leader.traits.includes('Cunning') ? 0.15 : 0) - (v?.traits.includes('Cunning') ? 0.12 : 0) - (v?.traits.includes('Charming') ? 0.05 : 0));
}

function aimsFor(sim: Sim, n: Neighbour): AimView[] {
  const s = sim.s, op = opinionOf(sim, n), p = n.pacts;
  const busy = R(sim).envoys.some((e) => e.town === n.id);
  const lastGift = R(sim).lastGift?.[n.id] ?? -9;
  const best = envoyCandidates(sim)[0] ?? null;
  const word = (x: number) => (x >= 0.75 ? 'good chance' : x >= 0.45 ? 'fair chance' : x >= 0.2 ? 'poor chance' : 'little chance');
  const mk = (aim: EnvoyAim, label: string, block: string | null): AimView => ({ aim, label, ok: !block && !busy, why: busy ? 'An envoy is already on the way' : block ?? '', odds: block || aim === 'gift' ? undefined : word(odds(sim, n, aim, best)) + (aim === 'stir' || aim === 'pretender' ? `; ${caughtOdds(n, aim, best) >= 0.3 ? 'a real' : 'some'} risk of being caught` : '') });
  const need = (aim: EnvoyAim) => (op < NEEDS[aim] ? `They must think better of us first (${NEEDS[aim]}+; now ${Math.round(op)})` : null);
  return [
    mk('gift', `Bring a gift (${GIFT_COST} ◎)`, s.treasury < GIFT_COST ? 'Not enough silver' : lastGift >= s.season - 1 ? 'A gift went lately: wait a season' : null),
    mk('trade', 'Propose a trade pact', p.trade ? 'We have one' : need('trade')),
    mk('marriage', 'Seek a marriage alliance', p.marriage ? 'The towns are bound by marriage' : need('marriage') ?? (single(sim) ? null : 'Nobody unmarried, 18–32, to offer')),
    mk('defence', 'Propose a defence pact', p.defence ? 'We have one' : need('defence')),
    mk('tribute', 'Demand tribute', p.tribute ? 'Tribute is already paid' : p.vassal ? 'They are sworn to us' : levy(sim) < soldiersOf(n) * 1.3 ? `Our levy (${levy(sim)}) must clearly outnumber theirs (${soldiersOf(n)})` : null),
    mk('stir', `Stir up their commons (${STIR_COST} ◎)`, s.treasury < STIR_COST ? 'Not enough silver' : n.unrest >= 70 ? 'They are in turmoil already' : null),
    mk('pretender', `Back a rival for the seat (${PRETENDER_COST} ◎)`, s.treasury < PRETENDER_COST ? 'Not enough silver' : n.ours ? 'Its ruler is already our friend' : n.unrest < PRETENDER_UNREST ? `Only when ${n.name} is restless (${Math.round(n.unrest)} of ${PRETENDER_UNREST}): stir its commons first` : null),
  ];
}

/** The player sends an envoy. The outcome is settled now and learned when they come home (or don't). */
export function sendEnvoy(sim: Sim, id: TownId, aim: EnvoyAim, whoId: number) {
  const s = sim.s, n = town(sim, id), v = sim.vById(whoId);
  if (!v?.alive || v.gone || !envoyCandidates(sim).some((c) => c.id === v.id)) return;
  const a = aimsFor(sim, n).find((x) => x.aim === aim);
  if (!a?.ok) return;
  if (aim === 'gift') { s.treasury -= GIFT_COST; (R(sim).lastGift ??= {})[id] = s.season; }
  if (aim === 'stir') s.treasury -= STIR_COST;
  if (aim === 'pretender') s.treasury -= PRETENDER_COST;
  const op = opinionOf(sim, n), t = n.leader.traits;
  const caught = sim.rand() < caughtOdds(n, aim, v);
  const held = (aim !== 'gift' && op < 12 && sim.rand() < 0.25 + (t.includes('Warlike') || t.includes('Proud') ? 0.15 : 0)) || (caught && sim.rand() < 0.5);
  const won = !held && !caught && sim.rand() < odds(sim, n, aim, v);
  if (caught) caughtMeddling(sim, n, aim);
  R(sim).envoys.push({ town: id, aim, who: v.id, phase: held ? 'held' : 'out', result: held ? 'held' : caught ? 'caught' : won ? 'yes' : 'no', heldSince: held ? s.season : undefined });
  const home = sim.bById(v.homeId);
  if (v.inside && home) { const [x, z] = sim.door(home); v.x = x; v.z = z; }
  v.inside = false; v.job = 'envoy'; v.path = []; v.pathI = 0; v.stepT = 0;
  const [hx, hz] = home ? sim.door(home) : [0, 0];
  const away = n.days * DAY_SECS * 0.6;
  v.plan = held ? [sim.walkTo(EAST_EDGE.x, EAST_EDGE.z), { t: 'away', secs: 1e9 }] : [sim.walkTo(EAST_EDGE.x, EAST_EDGE.z), { t: 'away', secs: away }, sim.walkTo(hx, hz)];
  const AIM_WORD: Record<EnvoyAim, string> = { gift: 'a gift', trade: 'a trade pact', marriage: 'a marriage alliance', defence: 'a defence pact', tribute: 'a demand for tribute', stir: 'a purse of silver for the discontented', pretender: 'silver for a rival to the seat' };
  sim.log(`${sim.fullName(v)} sets out for ${n.name} with ${AIM_WORD[aim]}.`);
  sim.assignJobs();
}

/** An envoy's walk home is done (called when an envoy's plan runs out). */
export function envoyHome(sim: Sim, v: Villager) {
  const r = R(sim), e = r.envoys.find((x) => x.who === v.id && x.phase !== 'held');
  if (!e) return;
  r.envoys.splice(r.envoys.indexOf(e), 1);
  const s = sim.s, n = town(sim, e.town), name = sim.fullName(v);
  const won = e.result === 'yes';
  switch (e.aim) {
    case 'gift': {
      const gain = 10 + Math.max(0, Math.round(envoyScore(v, n) / 6));
      addOpinion(sim, n, gain); n.grudge = Math.max(0, n.grudge - 2);
      news(sim, n, `${name} brought ${n.name} a gift. ${titleOf(n)} ${n.leader.name} was pleased.`, true);
      break;
    }
    case 'trade':
      if (won) { n.pacts.trade = s.season + PACT_SEASONS.trade; addOpinion(sim, n, 5); news(sim, n, `${name} comes home with a trade pact with ${n.name}: three years of trade.`, true); }
      else { addOpinion(sim, n, -2); news(sim, n, `${n.name} would not agree a trade pact. ${name} comes home empty-handed.`, true); }
      break;
    case 'marriage': {
      const v2 = won ? single(sim) : null;
      if (v2) { spouseArrives(sim, n, v2); addOpinion(sim, n, 12); news(sim, n, `${name} arranged a marriage with ${n.name}.`); }
      else { addOpinion(sim, n, -3); news(sim, n, `${n.name} turned down a marriage alliance.`, true); }
      break;
    }
    case 'defence':
      if (won) { n.pacts.defence = s.season + PACT_SEASONS.defence; addOpinion(sim, n, 5); news(sim, n, `${name} sealed a defence pact with ${n.name}: each will stand by the other for four years.`, true); }
      else { addOpinion(sim, n, -2); news(sim, n, `${n.name} would not promise to stand by us.`, true); }
      break;
    case 'stir':
      if (e.result === 'caught') news(sim, n, `${name} comes home: our silver was found among ${n.name}'s discontented.`, true);
      else if (won) { n.unrest += 25 + Math.max(0, envoyScore(v, n) / 4); news(sim, n, `${name} comes home. Quiet silver is at work in ${n.name}: the commons there grow restless.`, true); }
      else news(sim, n, `${name} spread our silver in ${n.name}, but the commons there would not stir.`, true);
      break;
    case 'pretender':
      if (e.result === 'caught') news(sim, n, `${name} comes home in haste: our plot in ${n.name} was found out.`, true);
      else if (won) installFriend(sim, n);
      else { n.unrest += 10; news(sim, n, `The rival we backed in ${n.name} lost his nerve. Our silver is gone.`, true); }
      break;
    case 'tribute': {
      const amt = Math.max(4, Math.round(n.pop * 0.15));
      if (won) { n.pacts.tribute = amt; n.pacts.tributeTo = s.season + PACT_SEASONS.tribute; addOpinion(sim, n, -20); n.grudge += 10; news(sim, n, `${n.name} bows to our demand: ${amt} ◎ a season in tribute, for two years. They will not love us for it.`, true); }
      else { addOpinion(sim, n, -15); n.grudge += 5; news(sim, n, `${n.name} laughed at our demand for tribute.`, true); if (n.leader.traits.includes('Warlike') || n.leader.traits.includes('Proud')) planWar(sim, n, true); }
      break;
    }
  }
  sim.moment({ v: v.id }, `${v.name} is back from ${n.name}`, 'east', won || e.aim === 'gift' ? 'joy' : 'news');
}

/** Our envoy was caught meddling: they will not forget it. */
function caughtMeddling(sim: Sim, n: Neighbour, aim: EnvoyAim) {
  const hard = aim === 'pretender';
  addOpinion(sim, n, hard ? -30 : -18); n.grudge += hard ? 15 : 8;
  remember(sim, n, hard ? 'we plotted against their ruler' : 'we stirred up their commons', hard ? -20 : -10, hard ? 6 : 3);
  if (hard && (n.leader.traits.includes('Warlike') || n.leader.traits.includes('Proud') || sim.rand() < 0.4)) planWar(sim, n, true);
}
/** A pretender we backed takes the seat: a ruler who owes us. */
function installFriend(sim: Sim, n: Neighbour) {
  const old = who(n);
  n.leader = newRuler(sim, [sim.rand() < 0.5 ? 'Fair' : 'Generous'], n.leader.name);
  n.heir = n.gov === 'lord' || n.gov === 'tyrant' ? { ...newRuler(sim), age: 3 + Math.floor(sim.rand() * 12), traits: [pick(sim, TRAITS)] } : null;
  n.unrest = 25; n.plan = null; n.grudge = Math.max(0, n.grudge - 10); n.ours = true;
  setOpinion(sim, n, Math.max(opinionOf(sim, n), targetOpinion(sim, n), 60));
  news(sim, n, `${old} is thrown down in ${n.name}. The new ${titleOf(n).toLowerCase()}, ${n.leader.name}, took the seat with our silver, and knows it.`, true);
  sim.stopSkip(`Our man rules in ${n.name}`);
}

/** Daily: an envoy who was seized is found out once they would have arrived. */
export function regionDaily(sim: Sim) {
  for (const e of R(sim).envoys) {
    if (e.phase !== 'held' || e.result !== 'held') continue;
    const v = sim.vById(e.who);
    if (!v?.away) continue; // still walking to the edge of town
    e.result = 'known';
    const n = town(sim, e.town), ransom = Math.max(30, Math.round(n.pop * 0.8));
    news(sim, n, `${who(n)} has seized our envoy, ${sim.fullName(v)}.`, true);
    sim.stopSkip(`Our envoy is held in ${n.name}`);
    sim.s.cards.push({
      id: `rg-held-${n.id}-${ransom}`, kind: 'decision', title: `${v.name} is held in ${n.name}`, people: [v.id],
      body: `<p>${who(n)} would not hear our envoy, and has thrown ${sim.fullName(v)} in a cell. ${n.name} asks <b>${ransom} ◎</b> to let ${v.male ? 'him' : 'her'} go.</p>`,
      options: [{ id: 'pay', label: `Pay ${ransom} ◎`, hint: sim.s.treasury >= ransom ? 'They come home.' : 'The treasury hasn\'t enough.' }, { id: 'wait', label: 'Leave it', hint: 'They may be let go in time, or not.' }],
    });
  }
}

function free(sim: Sim, e: RegionState['envoys'][number]) {
  const v = sim.vById(e.who), r = R(sim);
  r.envoys.splice(r.envoys.indexOf(e), 1);
  if (!v?.alive) return;
  const home = sim.bById(v.homeId);
  v.plan = [{ t: 'away', secs: 0 }, ...(home ? [sim.walkB(home)] : [])];
  v.stepT = 0;
}

// ------------------------------------------------------------------ the player's answers
export function decideRegion(sim: Sim, cardId: string, option: string): boolean {
  if (!cardId.startsWith('rg-')) return false;
  const s = sim.s, [, kind, id, extra] = cardId.split('-');
  const n = town(sim, id as TownId);
  if (!n) return true;
  switch (kind) {
    case 'meddle': decideMeddle(sim, n, Number(extra), option); break;
    case 'threat':
      if (option === 'gift') {
        if (s.treasury < GIFT_COST * 2) { sim.log(`The treasury can't spare a gift for ${n.name}.`); break; }
        s.treasury -= GIFT_COST * 2; addOpinion(sim, n, 15); n.grudge = Math.max(0, n.grudge - 3);
        news(sim, n, `We sent ${n.name} a rich gift to turn ${titleOf(n).toLowerCase()} ${n.leader.name} from war.`, true);
      }
      break;
    case 'demand': {
      const ask = Number(option.split('-')[1]);
      if (option.startsWith('pay') && s.treasury >= ask) { s.treasury -= ask; n.wealth += ask; addOpinion(sim, n, 8); news(sim, n, `We paid ${n.name}'s riders ${ask} ◎. They ride home.`, true); }
      else raid(sim, n);
      break;
    }
    case 'tribute': {
      const amt = Number(extra);
      if (option === 'pay') { n.pacts.tribute = -amt; n.pacts.tributeTo = s.season + PACT_SEASONS.tribute; addOpinion(sim, n, 10); news(sim, n, `We agreed to pay ${n.name} ${amt} ◎ a season.`, true); }
      else { addOpinion(sim, n, -10); n.grudge += 4; news(sim, n, `We refused ${n.name}'s demand for tribute.`, true); if (sim.rand() < 0.5) planWar(sim, n, true); }
      break;
    }
    case 'match': {
      const v = sim.vById(Number(extra));
      if (option === 'yes' && v?.alive && !v.gone && v.spouseId == null) { spouseArrives(sim, n, v); addOpinion(sim, n, 12); }
      else { addOpinion(sim, n, -5); news(sim, n, `We declined a match from ${n.name}.`); }
      break;
    }
    case 'plea':
      if (option === 'wheat' && s.stock.wheat >= 30) { s.stock.wheat -= 30; addOpinion(sim, n, 15); n.grudge = Math.max(0, n.grudge - 5); n.food += 0.4; news(sim, n, `We sent 30 wheat to hungry ${n.name}.`, true); }
      else if (option === 'bread' && s.stock.bread[0] >= 20) { s.stock.bread[0] -= 20; addOpinion(sim, n, 12); n.grudge = Math.max(0, n.grudge - 4); n.food += 0.3; news(sim, n, `We sent 20 bread to hungry ${n.name}.`, true); }
      else { addOpinion(sim, n, -6); n.grudge += 3; news(sim, n, `We sent nothing to hungry ${n.name}.`); }
      break;
    case 'refugees':
      if (option === 'yes') { if (!familyComes(sim, `from hungry ${n.name}`)) sim.log(`There is no room in the town for the family from ${n.name}.`); }
      else sim.log(`We turned away a hungry family from ${n.name}.`);
      break;
    case 'held': {
      const e = R(sim).envoys.find((x) => x.town === n.id && x.phase === 'held');
      const ransom = Number(extra);
      if (e && option === 'pay' && s.treasury >= ransom) { s.treasury -= ransom; n.wealth += ransom; free(sim, e); news(sim, n, `We paid ${ransom} ◎ to free our envoy from ${n.name}.`, true); }
      break;
    }
  }
  return true;
}

/** The war is over (or turned aside): the news, and no threat left hanging. */
export function warEnded(sim: Sim, n: Neighbour, text: string) { n.plan = null; news(sim, n, text, true); }

/** Riders burn what they find at the edge of town and drive off with stores (an army that won: more of both). */
export function raidTown(sim: Sim, n: Neighbour, harsh = false) { raid(sim, n, harsh); }
function raid(sim: Sim, n: Neighbour, harsh = false) {
  const s = sim.s;
  const took: string[] = [];
  // Behind a finished palisade the stores are safe(ish): they take less, and burn only what lies outside.
  const cover = wallCover(sim), ring = palisade(sim)?.ring;
  const share = (harsh ? 0.4 : 0.25) * (cover.walled && !harsh ? 0.4 : 1);
  const out = (b: { x: number; z: number }) => !cover.walled || !ring || !inside(ring, b.x, b.z);
  const steal = (k: 'wheat' | 'veg' | 'flour') => { const x = Math.floor(s.stock[k] * share); if (x >= 3) { s.stock[k] -= x; took.push(`${x} ${k === 'veg' ? 'vegetables' : k}`); } };
  steal('wheat'); steal('veg'); steal('flour');
  const b0 = Math.floor(s.stock.bread[0] * share); if (b0 >= 3) { s.stock.bread[0] -= b0; took.push(`${b0} bread`); }
  // Fire on the outskirts: the building furthest from the middle of town (a field or house).
  const outer = s.buildings.filter((b) => b.built >= 1 && (b.kind === 'field' || b.kind === 'house') && (harsh || out(b))).sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z))[0];
  if (outer) R(sim).raidFx = { town: n.id, x: outer.x, z: outer.z, t: s.t };
  if (outer) burnFor(sim, outer, `Raiders from ${n.name} set fire to the ${outer.kind === 'field' ? 'field' : outer.name}!`);
  if (harsh) { const second = s.buildings.filter((b) => b.built >= 1 && b !== outer && (b.kind === 'field' || b.kind === 'house' || b.kind === 'storehouse')).sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z))[0]; if (second) burnFor(sim, second, `The men of ${n.name} fire the ${second.kind === 'field' ? 'field' : second.name}!`); }
  n.wealth += 20;
  addOpinion(sim, n, 5); // they got what they came for
  news(sim, n, `Raiders from ${n.name} struck the town${took.length ? ` and drove off ${took.join(', ')}` : ''}.`, true);
}

// ------------------------------------------------------------------ for the UI and the steward
const attitude = (op: number) => (op >= 75 ? 'friendly' : op >= 50 ? 'warm' : op >= 30 ? 'cool' : op >= 15 ? 'wary' : 'hostile');
export function regionView(sim: Sim): RegionView {
  const s = sim.s, r = R(sim);
  const towns: NeighbourView[] = r.towns.map((n) => {
    const op = opinionOf(sim, n), p = n.pacts;
    const pacts = [p.trade ? `Trade pact (${Math.ceil((p.trade - s.season) / 4)} yr)` : '', p.marriage ? 'Bound by marriage' : '', p.defence ? `Defence pact (${Math.ceil((p.defence - s.season) / 4)} yr)` : '',
      p.vassal ? `Sworn to us (${Math.ceil((p.vassal - s.season) / 4)} yr): sends men to our wars` : '', n.ours ? 'Its ruler owes us the seat' : '',
      p.tribute ? (p.tribute > 0 ? `Pays us ${p.tribute} ◎ a season` : `We pay ${-p.tribute} ◎ a season`) : ''].filter(Boolean);
    const e = r.envoys.find((x) => x.town === n.id), ev = e ? sim.vById(e.who) : undefined;
    const envoy = e && ev ? (e.phase === 'held' && e.result === 'known' ? `${sim.fullName(ev)} is held in ${n.name}` : `${sim.fullName(ev)} is on the road to ${n.name}`) : null;
    return {
      id: n.id, name: n.name, dir: n.dir, x: n.x, y: n.y, days: n.days, gov: GOV[n.gov].label, title: titleOf(n), leader: n.leader, heir: n.heir, families: n.families,
      pop: n.pop, soldiers: soldiersOf(n), food: n.food < 0.5 ? 'starving' : n.food < 1 ? 'lean' : n.food < 2 ? 'fed' : 'plenty',
      mood: n.unrest < 25 ? 'settled' : n.unrest < 55 ? 'restless' : 'in turmoil', opinion: Math.round(op), attitude: attitude(op), why: [...opinionParts(sim, n), [op - targetOpinion(sim, n), op > targetOpinion(sim, n) ? 'warmer than that, lately' : n.id === 'eastmere' ? 'little trade with us yet' : 'cooler than that, lately'] as [number, string]].filter(([d]) => Math.abs(d) >= 3).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).map(([d, t]) => [Math.round(d), t] as [number, string]),
      pacts, plan: n.plan ? `Considering war: expected in ${Math.max(0, n.plan.due - s.season)} season${n.plan.due - s.season === 1 ? '' : 's'}` : null,
      envoy, news: [...n.news].reverse(), aims: aimsFor(sim, n), war: canDeclare(sim, n),
    };
  });
  const w = s.war, wt = w?.phase === 'march' ? town(sim, w.town) : null;
  const march = w && wt && w.arrive != null && w.from != null ? { town: wt.id, frac: Math.min(1, (s.t - w.from) / Math.max(1, w.arrive - w.from)), days: Math.max(1, Math.ceil((w.arrive - s.t) / DAY_SECS)), men: marchMen(sim) } : undefined;
  const sw = w?.phase === 'siege' && w.siege ? w : null;
  const siege = sw ? { town: sw.town, day: sw.siege!.day, of: sw.siege!.of, men: marchMen(sim), ask: sw.ask, canPay: s.treasury >= sw.ask, ram: !!sw.siege!.ram, ladders: sw.siege!.ladders ?? 0 } : undefined;
  const wc = wallCover(sim), walls = palisade(sim) ? wc : null;
  const fx = r.raidFx, raid = fx && s.t - fx.t < 30 ? { town: fx.town, x: fx.x, z: fx.z, age: s.t - fx.t } : undefined;
  return { towns, levy: levy(sim), march, siege, walls, raid, envoys: envoyCandidates(sim).map((v) => ({ id: v.id, name: sim.fullName(v), traits: v.traits, score: envoyScore(v) })) };
}

export function regionIssues(sim: Sim): StewardIssue[] {
  const out: StewardIssue[] = [];
  for (const n of R(sim).towns) if (n.plan) out.push({ id: `war-${n.id}`, level: 'warn', text: `${n.name} is considering war`, why: `${titleOf(n)} ${n.leader.name} may come in ${Math.max(0, n.plan.due - sim.s.season)} season(s). An envoy with a gift may turn them; a marriage binds them.`, act: { kind: 'region', town: n.id } });
  const w = sim.s.war;
  if (w?.phase === 'siege') { const n = town(sim, w.town); out.push({ id: 'siege', level: 'warn', text: `${n.name} besieges the town`, why: `Day ${w.siege!.day} of the siege. They burn what lies outside the palisade and wait for us to starve. Sally out, pay them off, or hold.`, act: { kind: 'region', town: n.id } }); }
  if (w?.phase === 'march') { const n = town(sim, w.town); out.push({ id: 'march', level: 'warn', text: `${n.name}'s army is on the road`, why: `About ${marchMen(sim)} men, here in ${Math.max(1, Math.ceil(((w.arrive ?? 0) - sim.s.t) / DAY_SECS))} day(s). Hire sellswords when they come, pay them off, or meet them.`, act: { kind: 'region', town: n.id } }); }
  for (const e of R(sim).envoys) if (e.phase === 'held' && e.result === 'known') { const v = sim.vById(e.who); if (v) out.push({ id: `held-${e.who}`, level: 'warn', text: `${v.name} is held in ${town(sim, e.town).name}`, why: 'They may be let go in time, or not.', act: { kind: 'region', town: e.town } }); }
  return out;
}

/** Cards that ask about the region (so the summary card logic can leave them be). */
export const isRegionCard = (c: Card) => c.id.startsWith('rg-');
