// Progression: the settlement grows from a camp to a hamlet, a village and a town. Each stage unlocks buildings,
// laws and politics; its requirements are the steward's current aim, shown as a checklist.
import type { Sim } from './sim';
import type { Kind, PolicyKey, StewardAct } from './types';

export interface Check { text: string; done: boolean; act?: StewardAct }
interface StageDef {
  id: string; label: string; desc: string;
  kinds: Kind[]; laws: PolicyKey[];
  /** What it takes to reach the NEXT stage. */
  next?: { label: string; why: string; checks: (sim: Sim) => Check[] };
}

const people = (sim: Sim) => sim.present().length;
const built = (sim: Sim, k: Kind) => sim.s.buildings.some((b) => b.kind === k && b.built >= 1);
const inCamp = (sim: Sim) => { const c = sim.s.buildings.find((b) => b.kind === 'camp'); return c ? sim.present().filter((v) => v.homeId === c.id).length : 0; };
const outsideSilver = (sim: Sim) => (sim.s.flags.outsideSilver as number) ?? 0;

export const STAGES: StageDef[] = [
  {
    id: 'camp', label: 'Camp', desc: 'Tents by a cart.',
    kinds: ['field', 'woodcutter', 'bakehouse', 'well'], laws: ['wages', 'relief'], // and housing zones, always
    next: {
      label: 'Become a hamlet', why: 'Get every family under a roof (mark a housing zone: families build their own houses there), bread baking and a harvest in. Then the place has a name.',
      checks: (sim) => [
        { text: `A house for every family (${inCamp(sim) ? `${inCamp(sim)} still in tents` : 'done'})`, done: !inCamp(sim), act: { kind: 'zone' } },
        { text: 'A woodcutter cutting timber', done: built(sim, 'woodcutter'), act: { kind: 'build', what: 'woodcutter' } },
        { text: 'A bakehouse for Bren\'s ovens', done: built(sim, 'bakehouse'), act: { kind: 'build', what: 'bakehouse' } },
        { text: 'Bring in a harvest (plant a field in spring)', done: !!sim.s.flags.harvested, act: { kind: 'build', what: 'field' } },
      ],
    },
  },
  {
    id: 'hamlet', label: 'Hamlet', desc: 'A handful of houses with a name.',
    kinds: ['mill', 'storehouse', 'granary', 'firepost', 'cemetery', 'healer', 'shrine'], laws: ['tax', 'residence', 'inheritance'],
    next: {
      label: 'Become a village', why: 'A mill and a storehouse, and enough people to need them.',
      checks: (sim) => [
        { text: `20 people (${people(sim)})`, done: people(sim) >= 20, act: { kind: 'zone' } },
        { text: 'A mill grinding flour', done: built(sim, 'mill'), act: { kind: 'build', what: 'mill' } },
        { text: 'A storehouse', done: built(sim, 'storehouse'), act: { kind: 'build', what: 'storehouse' } },
        { text: 'Bury the dead properly (a cemetery)', done: built(sim, 'cemetery'), act: { kind: 'build', what: 'cemetery' } },
      ],
    },
  },
  {
    id: 'village', label: 'Village', desc: 'Families with trades, a council, a voice.',
    kinds: ['green', 'chapel', 'diggings', 'charcoal', 'bloomery', 'smithy', 'market', 'brewhouse', 'tavern', 'drillyard', 'palisade', 'watchtower'], laws: ['prices', 'toll'],
    next: {
      label: 'Become a town', why: 'A real town holds a market, trades with the world, makes its own tools and keeps its festivals.',
      checks: (sim) => [
        { text: `35 people (${people(sim)})`, done: people(sim) >= 35, act: { kind: 'zone' } },
        { text: `Bring in 100 ◎ of silver from outside (${Math.floor(outsideSilver(sim))})`, done: outsideSilver(sim) >= 100, act: { kind: 'trade' } },
        { text: 'A smithy making tools', done: built(sim, 'smithy'), act: { kind: 'build', what: 'smithy' } },
        { text: 'Hold a market day', done: !!sim.s.marketLast || !!sim.s.flags.firstMarket, act: { kind: 'build', what: 'market' } },
        { text: 'Keep a harvest festival', done: (sim.s.festival?.tradition ?? 0) > 0 || (sim.s.festival?.kept ?? 0) > 0, act: { kind: 'build', what: 'green' } },
      ],
    },
  },
  { id: 'town', label: 'Town', desc: 'A market town on the east road.', kinds: ['silvermine', 'barracks', 'quarry'], laws: [] },
];

export function stage(sim: Sim) { return sim.s.stage ?? STAGES.length - 1; }
export function kindUnlocked(sim: Sim, k: Kind) {
  const i = STAGES.findIndex((st) => st.kinds.includes(k));
  return i < 0 || i <= stage(sim);
}
export function lawUnlocked(sim: Sim, key: PolicyKey) {
  const i = STAGES.findIndex((st) => st.laws.includes(key));
  return i < 0 || i <= stage(sim);
}
/** Tax on wealth and changes of government wait for a town / a village. */
export const WEALTH_TITHE_STAGE = 3, POLITICS_STAGE = 2;
export function unlockStage(k: Kind) { const i = STAGES.findIndex((st) => st.kinds.includes(k)); return i < 0 ? 0 : i; }
export function lawStage(key: PolicyKey) { const i = STAGES.findIndex((st) => st.laws.includes(key)); return i < 0 ? 0 : i; }

/** The current stage's checklist toward the next one (the steward's aim), or null at the top. */
export function stageAim(sim: Sim) {
  const st = STAGES[stage(sim)];
  if (!st.next) return null;
  const checks = st.next.checks(sim);
  return { text: st.next.label, why: st.next.why, checks, progress: checks.filter((c) => c.done).length / checks.length, act: checks.find((c) => !c.done)?.act, n: stage(sim) + 1, of: STAGES.length - 1 };
}

/** Checked every season (and when something is finished): move up a stage when every requirement is met. */
export function progressCheck(sim: Sim) {
  const s = sim.s;
  if (s.stage == null || s.flags.settled === false) return;
  const st = STAGES[s.stage];
  if (!st.next || !st.next.checks(sim).every((c) => c.done)) return;
  s.stage++;
  const now = STAGES[s.stage];
  const names = now.kinds.map((k) => `<b>${labelOf(k)}</b>`).join(', ');
  const laws = now.laws.map((l) => LAW_TITLE[l]).filter(Boolean);
  const extra = s.stage === POLITICS_STAGE ? '<li>Politics: the families can now change how the town is governed.</li>' : s.stage === WEALTH_TITHE_STAGE ? '<li>A new tax: the tithe on wealth.</li>' : '';
  sim.log(`The ${st.label.toLowerCase()} has become a ${now.label.toLowerCase()}.`, true);
  s.cards.push({
    id: `stage-${s.stage}`, kind: 'info', title: `A ${now.label.toLowerCase()} now`,
    body: `<p>${now.desc}</p><p>New to build: ${names}.</p><ul>${laws.length ? `<li>New laws: ${laws.join(', ')}.</li>` : ''}${extra}</ul>`,
    options: [{ id: 'ok', label: 'Continue' }],
  });
}

const LABELS: Partial<Record<Kind, string>> = {
  mill: 'mill', storehouse: 'storehouse', granary: 'granary', firepost: 'fire watch', cemetery: 'cemetery', healer: "healer's hut", shrine: 'shrine', green: 'festival green', market: 'market', brewhouse: 'brewhouse', tavern: 'tavern', chapel: 'chapel', drillyard: 'training ground', palisade: 'palisade', watchtower: 'watchtower', barracks: 'barracks', quarry: 'stone quarry',
  diggings: 'iron diggings', charcoal: 'charcoal pile', bloomery: 'bloomery', smithy: 'smithy', silvermine: 'silver mine',
};
const labelOf = (k: Kind) => LABELS[k] ?? k;
const LAW_TITLE: Partial<Record<PolicyKey, string>> = { tax: 'taxes', residence: 'marriage customs', inheritance: 'inheritance', prices: 'prices at the town store', toll: 'the market toll' };
