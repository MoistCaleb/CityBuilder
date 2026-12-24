// Government and influence: who rules and how; the player's political voice (influence, ✦) and what it costs to use it.
import { POLITICS_STAGE, stage } from './progress';
import type { Sim } from './sim';
import type { Family, GovType, PolicyKey } from './types';
import { council, influence as familyInfluence, onLawChange, stance } from './power';
import { LAWS } from './people';
import { theocracyOffer, theocracyRuler } from './faith';

export const GOV: Record<GovType, { label: string; desc: string; earn: number; lawCost: number; veto: number; propose: number }> = {
  chieftain: { label: 'Chieftain', desc: 'The strongest family leads. It proposes laws now and then; a stronger rival can take the seat.', earn: 1, lawCost: 10, veto: 10, propose: 0.3 },
  lord: { label: 'Hereditary lord', desc: 'The seat passes down the lord\'s family. The lord proposes laws often and takes a share of the treasury. Your voice costs more.', earn: 0.5, lawCost: 25, veto: 25, propose: 0.7 },
  council: { label: 'Council of elders', desc: 'The council votes on every law. A law it favors passes freely; influence can sway the vote. Cautious and stable.', earn: 1, lawCost: 15, veto: 0, propose: 0 },
  commune: { label: 'Commune', desc: 'No ruling family. Every family votes; no rent, no loans; high spirits. Hunger strains it, and it may fall to a council.', earn: 1.5, lawCost: 8, veto: 0, propose: 0 },
  tyrant: { label: 'Tyrant', desc: 'One family rules by fear. It proposes laws often and blocking it costs dearly. Unrest grows every season until it breaks.', earn: 0.3, lawCost: 40, veto: 40, propose: 0.8 },
  guild: { label: 'Guild council', desc: 'Seats go to the families of the best masters of each trade. The council votes on laws; power follows skill.', earn: 1, lawCost: 15, veto: 0, propose: 0 },
  oligarchy: { label: 'Merchant oligarchy', desc: 'The richest families rule together. Eastmere trades on better terms, but the council takes its cut of the treasury.', earn: 0.8, lawCost: 20, veto: 15, propose: 0.4 },
  assembly: { label: 'Town assembly', desc: 'Every household votes. Your voice is cheap here, but every law is debated for a season before it passes.', earn: 1.5, lawCost: 5, veto: 0, propose: 0 },
  theocracy: { label: 'Theocracy', desc: 'The priest\'s family leads, and faith sets the tone. The devout are glad; families with no devout adult are looked at sideways. Festivals mean more. When the priest goes, the next priest\'s family leads.', earn: 0.8, lawCost: 30, veto: 20, propose: 0.6 },
  elected: { label: 'Elected lord', desc: 'The council chooses a lord for life from its families. A lord\'s steadiness, with council politics when the lord dies.', earn: 0.8, lawCost: 18, veto: 18, propose: 0.5 },
};
/** Governments where the seat is held, not won by standing: no overtaking. */
export const HELD: GovType[] = ['lord', 'tyrant', 'elected', 'theocracy'];
/** Governments where every family votes and nobody rules. */
export const OPEN: GovType[] = ['commune', 'assembly'];
/** Governments where laws pass by vote (free if most voters favor them). */
const VOTING: GovType[] = ['council', 'commune', 'guild', 'assembly'];
/** Influence caps and fades above this, so it gets used. */
const CAP = 100, FADE_ABOVE = 40;
/** Influence costs of the player's other actions. */
export const CALM_COST = 15, REFORM_COST = 50, ASSEMBLY_COST = 60;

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
  if (OPEN.includes(govType(sim))) return sim.s.families.filter((f) => members(sim, f).some((v) => v.age >= 16));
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
  if (VOTING.includes(t) && votePasses(sim, key, value)) return 0;
  return GOV[t].lawCost;
}

export function gainInfluence(sim: Sim, n: number) {
  const s = sim.s;
  const d = n > 0 ? n * GOV[govType(sim)].earn : n;
  s.influence = r1(Math.max(0, Math.min(CAP, (s.influence ?? 0) + d)));
}

/** Player changes a law: pay its influence cost first. Returns false if it can't be afforded or must wait (assembly debate). */
export function payForLaw(sim: Sim, key: PolicyKey, value: string): boolean {
  const s = sim.s;
  if (govType(sim) === 'assembly') {
    if (s.gov!.pending) { sim.toast('The assembly is already debating a law.'); return false; }
    const cost = lawCost(sim, key, value);
    if ((s.influence ?? 0) < cost) { sim.toast(`Swaying the assembly takes ${cost} ✦. The town has ${Math.floor(s.influence ?? 0)}.`); return false; }
    s.influence = r1((s.influence ?? 0) - cost);
    s.gov!.pending = { key, value, season: s.season };
    s.policies.changedYear = sim.year;
    sim.log(`The town assembly will debate ${lawLabel(key, value)} this season.`);
    return false;
  }
  const cost = lawCost(sim, key, value);
  if ((s.influence ?? 0) < cost) {
    sim.toast(`Changing that law takes ${cost} ✦ influence under a ${GOV[govType(sim)].label.toLowerCase()}. The town has ${Math.floor(s.influence ?? 0)}.`);
    return false;
  }
  s.influence = r1((s.influence ?? 0) - cost);
  if (cost === 0) sim.log(`The ${govType(sim) === 'commune' ? 'families vote' : govType(sim) === 'guild' ? 'guild council votes' : 'council votes'} for ${lawLabel(key, value)}.`);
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
  if (VOTING.includes(t)) return;
  if ((s.influence ?? 0) < REFORM_COST) { sim.toast(`Calling a council of elders takes ${REFORM_COST} ✦.`); return; }
  s.influence = r1((s.influence ?? 0) - REFORM_COST);
  const ruler = s.families.find((f) => f.id === s.power?.rulerId);
  if (ruler) ruler.favor = Math.max(-50, (ruler.favor ?? 0) - 30);
  changeGov(sim, 'council', `The town calls a council of elders${ruler ? `; the ${plural(ruler.name)} must share power` : ''}.`);
}

/** Spend influence to call a town assembly. */
export function callAssembly(sim: Sim) {
  const s = sim.s;
  const t = govType(sim);
  if (t === 'assembly' || t === 'tyrant') return;
  if ((s.influence ?? 0) < ASSEMBLY_COST) { sim.toast(`Calling a town assembly takes ${ASSEMBLY_COST} ✦.`); return; }
  s.influence = r1((s.influence ?? 0) - ASSEMBLY_COST);
  const ruler = s.families.find((f) => f.id === s.power?.rulerId);
  if (ruler) ruler.favor = Math.max(-50, (ruler.favor ?? 0) - 30);
  changeGov(sim, 'assembly', 'The town calls every household to an assembly.');
}

export function changeGov(sim: Sim, to: GovType, why: string) {
  const s = sim.s;
  s.gov = { type: to, since: sim.year };
  if (OPEN.includes(to)) s.power = { rulerId: null, since: sim.year };
  if (to === 'elected') electLord(sim);
  if (to === 'theocracy') theocracyRuler(sim);
  sim.log(`${why} The town is now governed as a ${GOV[to].label.toLowerCase()}.`, true);
  s.stats.notes.push(`New government: ${GOV[to].label}.`);
}

/** Mood: a commune lifts spirits; under a lord, families outside the lord's are a little worse off. */
export function govMood(sim: Sim, familyId: number): number {
  const t = govType(sim);
  const ruler = sim.s.power?.rulerId;
  if (t === 'commune') return 4;
  if (t === 'assembly') return 2;
  if (t === 'lord' && familyId !== ruler) return -2;
  if (t === 'tyrant' && familyId !== ruler) return -4;
  if (t === 'oligarchy' && !council(sim).some((f) => f.id === familyId)) return -1;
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

  // The oligarchs take their cut.
  if (t === 'oligarchy' && s.treasury > 20) {
    const seats = council(sim);
    const cut = r1(s.treasury * 0.03);
    s.treasury = r1(s.treasury - cut); s.ledger.gifts = r1((s.ledger.gifts ?? 0) - cut);
    for (const f of seats) { const a = r1(cut / seats.length); f.purse = r1(f.purse + a); f.earned = r1(f.earned + a); }
    if (s.season % 4 === 3 && seats.length) sim.log(`The ruling merchants take their cut of the treasury.`);
  }
  // The assembly ends its debate.
  const p = s.gov!.pending;
  if (t === 'assembly' && p && s.season > p.season) {
    delete s.gov!.pending;
    onLawChange(sim, p.key, p.value);
    (s.policies as unknown as Record<string, string>)[p.key] = p.value;
    sim.log(`After a season of debate, the assembly passes ${lawLabel(p.key, p.value)}.`, true);
  }
  // An elected lord rules for life; when the lord dies, the council chooses again.
  if (t === 'elected') {
    const r = s.families.find((f) => f.id === s.power?.rulerId);
    if (!r || r.headId == null || r.headId !== s.gov!.lordHead) electLord(sim);
  }

  // A commune strained by hunger falls back to a council of elders.
  if (t === 'commune') {
    s.flags.communeHunger = hungry ? ((s.flags.communeHunger as number) ?? 0) + 1 : 0;
    if ((s.flags.communeHunger as number) >= 3) { s.flags.communeHunger = 0; changeGov(sim, 'council', 'Hungry and quarrelling, the commune breaks down. The eldest heads take charge.'); return; }
  }

  if (s.season % 4 !== 0 || s.cards.some((c) => c.id.startsWith('gov-'))) return;
  const politics = stage(sim) >= POLITICS_STAGE; // a camp or hamlet doesn't change its government yet
  if (politics && transitionCard(sim)) return;
  // Spring: a mighty chieftain family claims a hereditary title.
  if (politics && t === 'chieftain' && ruler && sim.year - (s.power?.since ?? 0) >= 5) {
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
  for (const key of ['tax', 'wages', 'prices', 'toll', 'relief', 'inheritance'] as PolicyKey[]) {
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
  if (id.startsWith('gov-shift-')) {
    const to = id.slice(10) as GovType;
    if (option === 'oppose' && pay(20)) {
      for (const f of shiftBackers(sim, to)) f.favor = Math.max(-50, (f.favor ?? 0) - 20);
      sim.log(`The town will not have a ${GOV[to].label.toLowerCase()}. Those who wanted it are bitter.`, true);
    } else if (option === 'refuse') {
      for (const f of shiftBackers(sim, to)) f.favor = Math.max(-50, (f.favor ?? 0) - 15);
      sim.log(`The council will not choose a lord.`);
    } else {
      if (option === 'oppose') sim.log('The town has too little influence to stand in the way.');
      for (const f of shiftBackers(sim, to)) f.favor = Math.min(50, (f.favor ?? 0) + 10);
      changeGov(sim, to, SHIFT_WHY[to] ?? '');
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

const SHIFT_WHY: Partial<Record<GovType, string>> = {
  guild: 'The masters of the trades take their seats.',
  oligarchy: 'The richest families agree to rule together.',
  elected: 'The council chooses a lord for life.',
  theocracy: 'The town puts itself in the hands of its priest.',
};

/** Families that push for a change of government (they gain or lose favor with the outcome). */
function shiftBackers(sim: Sim, to: GovType): Family[] {
  if (to === 'guild') return masterFamilies(sim);
  if (to === 'oligarchy') return richest(sim);
  if (to === 'theocracy') { const o = theocracyOffer(sim); const f = o && sim.s.families.find((x) => x.id === o.familyId); return f ? [f] : []; }
  return council(sim);
}

/** Families of the best adult in each craft that has a master (skill 75+), best first. */
export function masterFamilies(sim: Sim): Family[] {
  const best = new Map<number, number>();
  for (const t of ['baking', 'milling', 'farming', 'woodcutting', 'smithing', 'healing'] as const) {
    const top = sim.present().filter((v) => v.age >= 16).sort((a, b) => b.skills[t] - a.skills[t])[0];
    if (top && top.skills[t] >= 75) best.set(top.familyId, Math.max(best.get(top.familyId) ?? 0, top.skills[t]));
  }
  return [...best.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => sim.s.families.find((f) => f.id === id)!).filter(Boolean);
}

/** The three richest families by silver. */
export function richest(sim: Sim): Family[] {
  return sim.s.families.filter((f) => members(sim, f).some((v) => v.age >= 16)).sort((a, b) => b.purse - a.purse).slice(0, 3);
}

/** The council elects a lord for life: the family on it with the most influence. */
function electLord(sim: Sim) {
  const s = sim.s;
  const seats = council(sim).filter((f) => f.headId != null);
  const pick = [...seats].sort((a, b) => familyInfluence(sim, b) - familyInfluence(sim, a))[0];
  if (!pick) return;
  const old = s.families.find((f) => f.id === s.power?.rulerId);
  s.power = { rulerId: pick.id, since: sim.year };
  s.gov!.lordHead = pick.headId!;
  const head = sim.vById(pick.headId);
  if (old && old !== pick) sim.log(`The council elects ${head ? sim.fullName(head) : `the head of the ${plural(pick.name)}`} lord for life.`, true);
  else if (!old || old === pick) sim.log(`${head ? sim.fullName(head) : `The head of the ${plural(pick.name)}`} is lord for life.`);
}

/** Spring: crises and pressures that push toward a new government. Returns true if a card was shown. */
function transitionCard(sim: Sim): boolean {
  const s = sim.s;
  const t = govType(sim);
  const card = (to: GovType, title: string, body: string, opts: { id: string; label: string; hint: string }[]) => {
    s.cards.push({ id: `gov-shift-${to}`, kind: 'decision', title, body, options: opts });
    return true;
  };
  if (sim.year - (s.gov?.since ?? 0) < 5) return false; // a government holds a while before the next change
  const seatIds = new Set(council(sim).map((f) => f.id));
  // Masters outside the council demand seats: guild council.
  if ((t === 'council' || t === 'chieftain' || t === 'oligarchy') && sim.rand() < 0.3) {
    const masters = masterFamilies(sim).filter((f) => !seatIds.has(f.id));
    if (masters.length >= 2) return card('guild', 'The masters demand seats',
      `<p>The best craftsmen in town, ${masters.slice(0, 2).map((f) => `the ${plural(f.name)}`).join(' and ')}, hold no seat. They say the town should be run by those who keep it fed and clothed: <b>a guild council</b>.</p>`,
      [{ id: 'allow', label: 'Seat the masters', hint: 'Seats go to the families of the best masters of each trade.' },
       { id: 'oppose', label: 'Refuse them (20 ✦)', hint: 'The masters resent it.' }]);
  }
  // The rich hold most of the silver: merchant oligarchy.
  if ((t === 'council' || t === 'chieftain' || t === 'elected' || t === 'guild') && sim.rand() < 0.3) {
    const total = s.families.reduce((a, f) => a + Math.max(0, f.purse), 0);
    const top = richest(sim);
    const held = top.reduce((a, f) => a + Math.max(0, f.purse), 0);
    if (total > 120 && held / total > 0.6) return card('oligarchy', 'The rich families would rule together',
      `<p>${top.map((f) => `The ${plural(f.name)}`).join(', ')} hold most of the town's silver. They offer to govern together as <b>a merchant oligarchy</b>: better trade with Eastmere, and a cut of the treasury for their trouble.</p>`,
      [{ id: 'allow', label: 'Let the rich rule', hint: 'Better terms with Eastmere; the council takes 3% of the treasury each season.' },
       { id: 'oppose', label: 'Refuse (20 ✦)', hint: 'The rich families resent it.' }]);
  }
  // A troubled town turns to its priest.
  const offer = theocracyOffer(sim);
  if (offer && sim.rand() < 0.3) {
    const f = s.families.find((x) => x.id === offer.familyId);
    return card('theocracy', 'The priest would lead',
      `<p>In hard times the town has leaned on its chapel. Many now say ${sim.fullName(offer.priest)}${f ? `, and the ${plural(f.name)} with them,` : ''} should lead it: <b>a theocracy</b>.</p><p>The devout would be glad and festivals would mean more; families with no devout adult would be looked at sideways. Laws cost more to change.</p>`,
      [{ id: 'allow', label: 'Let the priest lead', hint: 'The priest\'s family rules while a priest of theirs serves.' },
       { id: 'oppose', label: 'Refuse (20 ✦)', hint: 'The faithful are disappointed.' }]);
  }
  // A long-sitting council chooses a lord for life.
  if ((t === 'council' || t === 'guild' || t === 'oligarchy') && sim.year - (s.gov?.since ?? 0) >= 6 && sim.rand() < 0.25) return card('elected', 'The council would choose a lord',
    `<p>The council has argued for years. Its families propose to choose one of them as <b>lord for life</b>, and to choose again when that lord dies.</p>`,
    [{ id: 'allow', label: 'Let them choose a lord', hint: 'Steadier rule; the lord proposes laws and costs more to block.' },
     { id: 'refuse', label: 'Keep the council', hint: 'The council families are disappointed.' }]);
  return false;
}
