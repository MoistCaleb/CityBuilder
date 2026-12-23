// Government and influence: who rules and how; the player's political voice (influence, ✦) and what it costs to use it.
import type { Sim } from './sim';
import type { Family, GovType, PolicyKey } from './types';
import { council, influence as familyInfluence, onLawChange, stance } from './power';
import { LAWS } from './people';

export const GOV: Record<GovType, { label: string; desc: string; earn: number; lawCost: number; veto: number; propose: number }> = {
  chieftain: { label: 'Chieftain', desc: 'The strongest family leads. It proposes laws now and then; a stronger rival can take the seat.', earn: 1, lawCost: 10, veto: 10, propose: 0.3 },
  lord: { label: 'Hereditary lord', desc: 'The seat passes down the lord\'s family. The lord proposes laws often and takes a share of the treasury. Your voice costs more.', earn: 0.5, lawCost: 25, veto: 25, propose: 0.7 },
  council: { label: 'Council of elders', desc: 'The council votes on every law. A law it favors passes freely; influence can sway the vote. Cautious and stable.', earn: 1, lawCost: 15, veto: 0, propose: 0 },
  commune: { label: 'Commune', desc: 'No ruling family. Every family votes; no rent, no loans; high spirits. Hunger strains it, and it may fall to a council.', earn: 1.5, lawCost: 8, veto: 0, propose: 0 },
};
/** Influence caps and fades above this, so it gets used. */
const CAP = 100, FADE_ABOVE = 40;
/** Influence costs of the player's other actions. */
export const CALM_COST = 15, REFORM_COST = 50;

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const r1 = (n: number) => Math.round(n * 10) / 10;
function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
const lawLabel = (key: PolicyKey, value: string) => (LAWS[key] as Record<string, { label: string }>)[value].label.toLowerCase();

export function govType(sim: Sim): GovType { return sim.s.gov?.type ?? 'chieftain'; }

export function govNewGame(sim: Sim) {
  sim.s.gov = { type: 'chieftain', since: 0 };
  sim.s.influence = 20;
}

/** Families that vote on laws: all families in a commune, the council otherwise. */
export function voters(sim: Sim): Family[] {
  if (govType(sim) === 'commune') return sim.s.families.filter((f) => members(sim, f).some((v) => v.age >= 16));
  return council(sim);
}

/** Would the voters pass this law on their own? (council and commune) */
export function votePasses(sim: Sim, key: PolicyKey, value: string): boolean {
  const cur = sim.s.policies[key] as string;
  const vs = voters(sim);
  const yes = vs.filter((f) => stance(sim, f, key, value) > stance(sim, f, key, cur)).length;
  const no = vs.filter((f) => stance(sim, f, key, value) < stance(sim, f, key, cur)).length;
  return yes > no;
}

/** What changing this law costs the player in influence right now. */
export function lawCost(sim: Sim, key: PolicyKey, value: string): number {
  const t = govType(sim);
  if ((t === 'council' || t === 'commune') && votePasses(sim, key, value)) return 0;
  return GOV[t].lawCost;
}

export function gainInfluence(sim: Sim, n: number) {
  const s = sim.s;
  const d = n > 0 ? n * GOV[govType(sim)].earn : n;
  s.influence = r1(Math.max(0, Math.min(CAP, (s.influence ?? 0) + d)));
}

/** Player changes a law: pay its influence cost first. Returns false if it can't be afforded. */
export function payForLaw(sim: Sim, key: PolicyKey, value: string): boolean {
  const s = sim.s;
  const cost = lawCost(sim, key, value);
  if ((s.influence ?? 0) < cost) {
    sim.toast(`Changing that law takes ${cost} ✦ influence under a ${GOV[govType(sim)].label.toLowerCase()}. The town has ${Math.floor(s.influence ?? 0)}.`);
    return false;
  }
  s.influence = r1((s.influence ?? 0) - cost);
  if (cost === 0) sim.log(`The ${govType(sim) === 'commune' ? 'families vote' : 'council votes'} for ${lawLabel(key, value)}.`);
  return true;
}

/** Spend influence to calm the commons. */
export function calmCommons(sim: Sim) {
  const s = sim.s;
  if ((s.influence ?? 0) < CALM_COST || !s.unrest) { sim.toast(`Calming the commons takes ${CALM_COST} ✦.`); return; }
  s.influence = r1((s.influence ?? 0) - CALM_COST);
  s.unrest.level = Math.max(0, s.unrest.level - 20);
  sim.log('The town speaks for the commons and hears them out. Tempers cool.');
}

/** Spend influence to call a council of elders (from chieftain or lord). */
export function callCouncil(sim: Sim) {
  const s = sim.s;
  const t = govType(sim);
  if (t === 'council' || t === 'commune') return;
  if ((s.influence ?? 0) < REFORM_COST) { sim.toast(`Calling a council of elders takes ${REFORM_COST} ✦.`); return; }
  s.influence = r1((s.influence ?? 0) - REFORM_COST);
  const ruler = s.families.find((f) => f.id === s.power?.rulerId);
  if (ruler) ruler.favor = Math.max(-50, (ruler.favor ?? 0) - 30);
  changeGov(sim, 'council', `The town calls a council of elders${ruler ? `; the ${plural(ruler.name)} must share power` : ''}.`);
}

export function changeGov(sim: Sim, to: GovType, why: string) {
  const s = sim.s;
  s.gov = { type: to, since: sim.year };
  if (to === 'commune') s.power = { rulerId: null, since: sim.year };
  sim.log(`${why} The town is now governed as a ${GOV[to].label.toLowerCase()}.`, true);
  s.stats.notes.push(`New government: ${GOV[to].label}.`);
}

/** Mood: a commune lifts spirits; under a lord, families outside the lord's are a little worse off. */
export function govMood(sim: Sim, familyId: number): number {
  const t = govType(sim);
  if (t === 'commune') return 4;
  if (t === 'lord' && familyId !== sim.s.power?.rulerId) return -2;
  return 0;
}

/** End of each season: influence earned and faded; the lord skims; the ruler proposes; governments shift. */
export function govSeason(sim: Sim) {
  const s = sim.s;
  s.gov ??= { type: 'chieftain', since: 0 };
  s.influence ??= 20;
  const t = govType(sim);
  const people = sim.present();
  const mood = people.length ? people.reduce((a, v) => a + v.mood, 0) / people.length : 50;
  const hungry = people.filter((v) => v.hungry > 0).length;
  // Influence: a content, fed town speaks loudly for the player.
  gainInfluence(sim, Math.max(-2, Math.min(3, (mood - 45) / 8)) + (hungry ? -1 : 1));
  if ((s.influence ?? 0) > FADE_ABOVE) s.influence = r1(s.influence! - (s.influence! - FADE_ABOVE) * 0.08);

  const ruler = s.families.find((f) => f.id === s.power?.rulerId);
  // The lord's household takes its share.
  if (t === 'lord' && ruler && s.treasury > 20) {
    const skim = r1(s.treasury * 0.04);
    s.treasury = r1(s.treasury - skim); ruler.purse = r1(ruler.purse + skim); ruler.earned = r1(ruler.earned + skim);
    s.ledger.gifts = r1((s.ledger.gifts ?? 0) - skim);
    if (s.season % 4 === 3) sim.log(`The lord's household, the ${plural(ruler.name)}, take their share of the treasury.`);
  }

  // A commune strained by hunger falls back to a council of elders.
  if (t === 'commune') {
    s.flags.communeHunger = hungry ? ((s.flags.communeHunger as number) ?? 0) + 1 : 0;
    if ((s.flags.communeHunger as number) >= 3) { s.flags.communeHunger = 0; changeGov(sim, 'council', 'Hungry and quarrelling, the commune breaks down. The eldest heads take charge.'); return; }
  }

  if (s.season % 4 !== 0 || s.cards.some((c) => c.id.startsWith('gov-'))) return;
  // Spring: a mighty chieftain family claims a hereditary title.
  if (t === 'chieftain' && ruler && sim.year - (s.power?.since ?? 0) >= 5) {
    const others = s.families.filter((f) => f !== ruler && members(sim, f).length).map((f) => familyInfluence(sim, f)).sort((a, b) => b - a);
    if (familyInfluence(sim, ruler) >= 1.6 * (others[0] ?? 0) && sim.rand() < 0.5) { lordCard(sim, ruler); return; }
  }
  // Spring: the ruler proposes a law that suits them.
  if (ruler && sim.rand() < GOV[t].propose) proposeCard(sim, ruler);
}

function lordCard(sim: Sim, ruler: Family) {
  const head = sim.vById(ruler.headId);
  sim.s.cards.push({
    id: `gov-lord-${ruler.id}`, kind: 'decision', title: `The ${plural(ruler.name)} claim a title`,
    body: `<p>The ${plural(ruler.name)} have led the town for years, and no family comes close. ${head ? sim.fullName(head) : 'Their head'} would make the seat theirs by right: <b>a hereditary lord</b>.</p><p>A lord rules more and listens less: laws cost more influence to change, and the lord's household takes a share of the treasury.</p>`,
    options: [
      { id: 'allow', label: 'Let them take the title', hint: 'The town becomes a lordship.' },
      { id: 'oppose', label: `Oppose it (${GOV.chieftain.veto * 2} ✦)`, hint: `The ${plural(ruler.name)} stay chieftains, and resent it.` },
      { id: 'council', label: `Call a council of elders instead (${REFORM_COST} ✦)`, hint: 'Power is shared among the leading families.' },
    ],
    people: head ? [head.id] : [],
  });
}

function proposeCard(sim: Sim, ruler: Family) {
  const s = sim.s;
  let best: { key: PolicyKey; value: string; d: number } | null = null;
  for (const key of ['tax', 'wages', 'relief', 'inheritance'] as PolicyKey[]) {
    const cur = s.policies[key] as string;
    for (const value of Object.keys(LAWS[key])) {
      if (value === cur) continue;
      const d = stance(sim, ruler, key, value) - stance(sim, ruler, key, cur);
      if (d > 0 && (!best || d > best.d)) best = { key, value, d };
    }
  }
  if (!best) return;
  const t = govType(sim);
  const head = sim.vById(ruler.headId);
  s.cards.push({
    id: `gov-propose-${best.key}-${best.value}`, kind: 'decision', title: `${t === 'lord' ? 'The lord' : `The ${plural(ruler.name)}`} propose${t === 'lord' ? 's' : ''} a law`,
    body: `<p>${head ? sim.fullName(head) : `The ${plural(ruler.name)}`}, who lead${head ? 's' : ''} the town, would have <b>${lawLabel(best.key, best.value)}</b>.</p>`,
    options: [
      { id: 'pass', label: 'Let it pass', hint: 'The law changes.' },
      { id: 'veto', label: `Veto it (${GOV[t].veto} ✦)`, hint: `The ${plural(ruler.name)} resent being blocked.` },
    ],
    people: head ? [head.id] : [],
  });
}

/** Handles government cards; returns false if the card is not one of ours. */
export function decideGov(sim: Sim, id: string, option: string): boolean {
  if (!id.startsWith('gov-')) return false;
  const s = sim.s;
  const ruler = s.families.find((f) => f.id === s.power?.rulerId);
  const pay = (n: number) => { if ((s.influence ?? 0) < n) return false; s.influence = r1((s.influence ?? 0) - n); return true; };
  if (id.startsWith('gov-lord-')) {
    if (!ruler) return true;
    if (option === 'oppose' && pay(GOV.chieftain.veto * 2)) {
      ruler.favor = Math.max(-50, (ruler.favor ?? 0) - 25);
      sim.log(`The town will not have a lord. The ${plural(ruler.name)} remain chieftains, and are bitter about it.`, true);
    } else if (option === 'council' && pay(REFORM_COST)) {
      ruler.favor = Math.max(-50, (ruler.favor ?? 0) - 30);
      changeGov(sim, 'council', `The town answers the ${plural(ruler.name)}' claim by calling a council of elders.`);
    } else {
      if (option !== 'allow') sim.log('The town has too little influence to stand in their way.');
      ruler.favor = Math.min(50, (ruler.favor ?? 0) + 15);
      changeGov(sim, 'lord', `The ${plural(ruler.name)} take a hereditary title.`);
    }
    return true;
  }
  if (id.startsWith('gov-propose-')) {
    const [, , key, value] = id.split('-') as [string, string, PolicyKey, string];
    const t = govType(sim);
    if (option === 'veto' && pay(GOV[t].veto)) {
      if (ruler) ruler.favor = Math.max(-50, (ruler.favor ?? 0) - 15);
      sim.log(`The town blocks the ${ruler ? plural(ruler.name) : 'leaders'}' law (${lawLabel(key, value)}).`);
    } else {
      if (option === 'veto') sim.log('The town has too little influence to block the law.');
      onLawChange(sim, key, value);
      (s.policies as unknown as Record<string, string>)[key] = value;
      sim.log(`New law from the ${ruler ? plural(ruler.name) : 'leaders'}: ${lawLabel(key, value)}.`, true);
    }
    return true;
  }
  return true;
}
