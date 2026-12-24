// Ambitions and requests: each family's head wants something; families ask the town for concrete things.
import type { Sim } from './sim';
import type { Family, FamilyAsk, Kind, PolicyKey } from './types';
import { familyTier } from './economy';
import { crowded, LAWS } from './people';
import { gainInfluence } from './gov';
import { kindUnlocked, lawUnlocked } from './progress';

export type Ambition = 'wealth' | 'power' | 'craft' | 'kin';
export const AMBITION_LABEL: Record<Ambition, string> = { wealth: 'silver', power: 'a say in the town', craft: 'their craft', kin: 'their kin' };
/** Head traits that set a family's ambition. */
const BY_TRAIT: Record<string, Ambition> = {
  Shrewd: 'wealth', Hardworking: 'wealth', Stubborn: 'power', Charming: 'power', Gruff: 'craft', Clever: 'craft', Steady: 'craft', Strong: 'craft',
  Kind: 'kin', Cheerful: 'kin', Devout: 'kin', Frail: 'kin',
};
/** Years a family gives the town to keep a promise. */
const PROMISE_YEARS = 2;
/** Favor: a kept promise, a refusal, a broken promise. */
const KEPT = 20, REFUSED = -10, BROKEN = -25;
/** What each trade wants built. */
const TRADE_BUILDING: Partial<Record<string, Kind>> = { baker: 'bakehouse', miller: 'mill', farmer: 'field', woodcutter: 'woodcutter', smith: 'smithy' };

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
function members(sim: Sim, f: Family) { return sim.present().filter((v) => v.familyId === f.id); }
const builtCount = (sim: Sim, k: Kind) => sim.s.buildings.filter((b) => b.kind === k && b.built >= 1).length;

/** The family's ambition, from its head's traits, else from where it stands. */
export function ambitionOf(sim: Sim, f: Family): Ambition {
  const head = sim.vById(f.headId);
  for (const t of head?.traits ?? []) if (BY_TRAIT[t]) return BY_TRAIT[t];
  const tier = familyTier(sim, f);
  return tier === 'rich' ? 'power' : tier === 'poor' ? 'wealth' : TRADE_BUILDING[f.trade] ? 'craft' : 'kin';
}

/** What this family would ask for now, if anything (most pressing first). */
function wantOf(sim: Sim, f: Family): Omit<FamilyAsk, 'id' | 'familyId' | 'until'> | null {
  const s = sim.s;
  const homes = s.buildings.filter((b) => b.kind === 'house' && b.familyId === f.id);
  const amb = ambitionOf(sim, f);
  const sick = members(sim, f).some((v) => v.sick > 0);
  const opts: Omit<FamilyAsk, 'id' | 'familyId' | 'until'>[] = [];
  if (sick && !builtCount(sim, 'healer')) opts.push({ kind: 'build', target: 'healer', count: 0, label: "a healer's hut" });
  if (!builtCount(sim, 'chapel') && members(sim, f).some((v) => v.traits.includes('Devout'))) opts.push({ kind: 'build', target: 'chapel', count: 0, label: 'a chapel' });
  const dry = homes.find((b) => b.water === false);
  if (dry) opts.push({ kind: 'well', target: String(dry.id), count: 0, label: `a well near the ${dry.name}` });
  if (homes.some((b) => crowded(sim, b.id))) opts.push({ kind: 'house', target: '', count: homes.length, label: 'a new house: theirs is crowded' });
  if (amb === 'craft') {
    const k = TRADE_BUILDING[f.trade];
    if (k) opts.push({ kind: 'build', target: k, count: builtCount(sim, k), label: `another ${k === 'field' ? 'field' : k === 'woodcutter' ? "woodcutter's hut" : k} for their trade` });
  }
  if (amb === 'wealth' || amb === 'power') {
    const law: [PolicyKey, string] | null = s.policies.tax !== 'none' ? ['tax', s.policies.tax === 'high' ? 'low' : 'none']
      : s.policies.wages === 'low' ? ['wages', 'fair'] : null;
    if (law) opts.push({ kind: 'law', target: `${law[0]}:${law[1]}`, count: 0, label: (LAWS[law[0]] as Record<string, { label: string }>)[law[1]].label.toLowerCase() });
  }
  if (amb === 'kin' && s.policies.relief === 'no') opts.push({ kind: 'law', target: 'relief:yes', count: 0, label: 'poor relief' });
  // Only ask for what the town can give at its stage: no chapel promises in a hamlet that can't build one.
  const can = (o: (typeof opts)[number]) => o.kind === 'build' ? kindUnlocked(sim, o.target as Kind)
    : o.kind === 'well' ? kindUnlocked(sim, 'well')
    : o.kind === 'law' ? lawUnlocked(sim, o.target.split(':')[0] as PolicyKey) : true;
  return opts.find(can) ?? null;
}

/** Is the request met? */
function met(sim: Sim, a: FamilyAsk): boolean {
  const s = sim.s;
  switch (a.kind) {
    case 'well': return s.buildings.find((b) => b.id === Number(a.target))?.water !== false;
    case 'house': return s.buildings.filter((b) => b.kind === 'house' && b.familyId === a.familyId).length > a.count
      || !s.buildings.some((b) => b.kind === 'house' && b.familyId === a.familyId && crowded(sim, b.id));
    case 'build': return builtCount(sim, a.target as Kind) > a.count;
    case 'law': { const [k, v] = a.target.split(':'); return (s.policies as unknown as Record<string, string>)[k] === v; }
  }
  return false;
}

function favor(f: Family, d: number) { f.favor = Math.max(-50, Math.min(50, (f.favor ?? 0) + d)); }

/** End of each season: promises kept or broken; in spring, one family may bring a new request. */
export function asksSeason(sim: Sim) {
  const s = sim.s;
  s.asks ??= [];
  for (const a of [...s.asks]) {
    const f = s.families.find((x) => x.id === a.familyId);
    if (!f || !members(sim, f).length) { s.asks.splice(s.asks.indexOf(a), 1); continue; }
    if (met(sim, a)) {
      s.asks.splice(s.asks.indexOf(a), 1);
      favor(f, KEPT);
      gainInfluence(sim, 4);
      f.renown = (f.renown ?? 0) + 3;
      sim.log(`The town kept its word to the ${plural(f.name)}: ${a.label}. They are grateful.`, true);
    } else if (s.season >= a.until && a.kind === 'build' && !kindUnlocked(sim, a.target as Kind)) {
      // Promised before stages existed (old saves): the town couldn't build it, so it lapses without blame.
      s.asks.splice(s.asks.indexOf(a), 1);
      sim.log(`The ${plural(f.name)} understand ${a.label} must wait until the town is bigger.`);
    } else if (s.season >= a.until) {
      s.asks.splice(s.asks.indexOf(a), 1);
      favor(f, BROKEN);
      gainInfluence(sim, -6);
      sim.log(`The town broke its promise to the ${plural(f.name)} (${a.label}). They will not forget it.`, true);
      s.stats.notes.push(`Promise broken: the ${plural(f.name)} asked for ${a.label}.`);
    }
  }
  if (s.season % 4 !== 0 || s.cards.some((c) => c.id.startsWith('ask-')) || sim.rand() > 0.6) return;
  const asking = new Set(s.asks.map((a) => a.familyId));
  const fams = s.families.filter((f) => !asking.has(f.id) && (sim.vById(f.headId)?.age ?? 0) >= 16 && members(sim, f).length)
    .sort(() => sim.rand() - 0.5);
  for (const f of fams) {
    const w = wantOf(sim, f);
    if (!w) continue;
    const ask: FamilyAsk = { ...w, id: s.nextId++, familyId: f.id, until: s.season + PROMISE_YEARS * 4 };
    const head = sim.vById(f.headId)!;
    s.cards.push({
      id: `ask-${ask.id}`, kind: 'decision', title: `The ${plural(f.name)} ask for ${w.label.split(':')[0]}`,
      body: `<p>${sim.fullName(head)}, head of the ${plural(f.name)}, comes to ask for <b>${w.label}</b>.</p><p>The ${plural(f.name)} care most for ${AMBITION_LABEL[ambitionOf(sim, f)]}.</p>`,
      options: [
        { id: 'promise', label: 'Promise it', hint: `Within ${PROMISE_YEARS} years. Keeping it wins their favor; breaking it costs more than refusing.` },
        { id: 'refuse', label: 'Refuse', hint: 'They are disappointed.' },
      ],
      people: [head.id],
    });
    s.flags[`ask${ask.id}`] = JSON.stringify(ask);
    return;
  }
}

/** Handles request cards; returns false if the card is not one of ours. */
export function decideAsk(sim: Sim, id: string, option: string): boolean {
  if (!id.startsWith('ask-')) return false;
  const s = sim.s;
  const raw = s.flags[`ask${id.slice(4)}`];
  delete s.flags[`ask${id.slice(4)}`];
  if (typeof raw !== 'string') return true;
  const ask = JSON.parse(raw) as FamilyAsk;
  const f = s.families.find((x) => x.id === ask.familyId);
  if (!f) return true;
  if (option === 'promise') {
    (s.asks ??= []).push(ask);
    sim.log(`The town promises the ${plural(f.name)} ${ask.label}.`);
  } else {
    favor(f, REFUSED);
    sim.log(`The town refuses the ${plural(f.name)}.`);
  }
  return true;
}

/** Open promises, for the Families tab: family id → [label, seasons left]. */
export function promisesFor(sim: Sim, familyId: number): [string, number][] {
  return (sim.s.asks ?? []).filter((a) => a.familyId === familyId).map((a) => [a.label, a.until - sim.s.season]);
}
