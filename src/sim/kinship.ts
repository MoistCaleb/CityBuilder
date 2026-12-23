// Ties between families: marriages make alliances (and carry dowries), risings and lost seats make feuds.
import type { Sim } from './sim';
import type { Family } from './types';
import { familyTier } from './economy';

/** A tie at or above this is an alliance; at or below −this, a feud. */
export const ALLY = 40;
/** Tie gained by a marriage between two families, and by a branch with its parent family. */
export const MARRIAGE_TIE = 45, BRANCH_TIE = 60;
/** Dowry: share of the joining spouse's family purse that goes with them (at most DOWRY_MAX). */
const DOWRY_SHARE = 0.15, DOWRY_MAX = 30;

const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const r1 = (n: number) => Math.round(n * 10) / 10;
const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');

export function tie(sim: Sim, a: number, b: number): number {
  return a === b ? 100 : sim.s.ties?.[key(a, b)] ?? 0;
}

export function addTie(sim: Sim, a: number, b: number, d: number) {
  if (a === b) return;
  const t = (sim.s.ties ??= {});
  const k = key(a, b);
  const before = t[k] ?? 0;
  t[k] = Math.max(-100, Math.min(100, Math.round(before + d)));
  if (t[k] === 0) delete t[k];
  const fa = sim.s.families.find((f) => f.id === a), fb = sim.s.families.find((f) => f.id === b);
  if (!fa || !fb) return;
  const after = t[k] ?? 0;
  if (before < ALLY && after >= ALLY) sim.log(`The ${plural(fa.name)} and the ${plural(fb.name)} are now allies.`);
  if (before > -ALLY && after <= -ALLY) sim.log(`A feud begins between the ${plural(fa.name)} and the ${plural(fb.name)}.`, true);
  if (before <= -ALLY && after > -ALLY) sim.log(`The feud between the ${plural(fa.name)} and the ${plural(fb.name)} is over.`);
}

/** Living families allied with / feuding with this one. */
export function allies(sim: Sim, f: Family): Family[] {
  return sim.s.families.filter((o) => o !== f && tie(sim, f.id, o.id) >= ALLY && sim.present().some((v) => v.familyId === o.id));
}
export function feuds(sim: Sim, f: Family): Family[] {
  return sim.s.families.filter((o) => o !== f && tie(sim, f.id, o.id) <= -ALLY && sim.present().some((v) => v.familyId === o.id));
}

/** Once a year: old ties fade a little. */
export function fadeTies(sim: Sim) {
  const t = sim.s.ties;
  if (!t) return;
  for (const k of Object.keys(t)) { t[k] = Math.round(t[k] * 0.95); if (Math.abs(t[k]) < 3) delete t[k]; }
}

const TIER = { poor: 0, comfortable: 1, rich: 2 } as const;
/** How far apart two families stand in wealth: 0 same class, 1 or 2 classes apart. */
export function classGap(sim: Sim, a: number, b: number): number {
  const fa = sim.s.families.find((f) => f.id === a), fb = sim.s.families.find((f) => f.id === b);
  if (!fa || !fb) return 0;
  return Math.abs(TIER[familyTier(sim, fa)] - TIER[familyTier(sim, fb)]);
}

/** The dowry a joining spouse's family would send with them. */
export function dowryFor(sim: Sim, fromFamily: number, toFamily: number): number {
  if (fromFamily === toFamily) return 0;
  const f = sim.s.families.find((x) => x.id === fromFamily);
  return f ? Math.round(Math.min(Math.max(0, f.purse) * DOWRY_SHARE, DOWRY_MAX)) : 0;
}

/** A marriage joins two families: the dowry is paid and the families grow closer. Returns the dowry. */
export function marriageTies(sim: Sim, fromFamily: number, toFamily: number): number {
  if (fromFamily === toFamily) return 0;
  const from = sim.s.families.find((x) => x.id === fromFamily), to = sim.s.families.find((x) => x.id === toFamily);
  if (!from || !to) return 0;
  const d = dowryFor(sim, fromFamily, toFamily);
  if (d > 0) {
    from.purse = r1(from.purse - d); from.spent = r1(from.spent + d);
    to.purse = r1(to.purse + d); to.earned = r1(to.earned + d);
  }
  addTie(sim, fromFamily, toFamily, MARRIAGE_TIE);
  return d;
}
