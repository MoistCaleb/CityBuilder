// The tools chain: bog iron diggings → ore; charcoal pile: wood → charcoal; bloomery: ore + charcoal → iron;
// smithy: iron + wood → tools. Every worker carries a tool that wears out; quality sets work speed.
// (Owned by the tools-chain work. sim.ts calls these hooks.)
import { noteMade } from './market';
import { SHELF, carting, waitForCarter } from './carting';
import { tally } from './production';
import { orePace, richOf } from './geology';
import { groundHeight } from './terrain';
import { onToolTaken } from './economy';
import { CARRY_MAX, DEFS, LIFE, WINTER_WOOD_PER_HOUSE, toWorldAt } from './data';
import type { Fill, Sim } from './sim';
import type { BreadQ, Building, Good, Step, Villager, WorkOp } from './types';

// ------------------------------------------------------------------ tuning
/** Work speed by tool quality [crude, fine, masterwork]; no tool at all is slow. */
export const TOOL_SPEED = [1.0, 1.12, 1.25];
export const NO_TOOL_SPEED = 0.75;
/**
 * Wear per second of work (v.workT), by quality. A full-time worker logs about 120 s of work a season,
 * (measured in the headless balance run), so crude ≈ 1.5 years, fine ≈ 2.5, masterwork ≈ 4.
 */
const WORK_PER_SEASON = 120;
export const TOOL_LIFE_YEARS = [1.5, 2.5, 4];
const WEAR = TOOL_LIFE_YEARS.map((y) => 1 / (y * 4 * WORK_PER_SEASON));
/** Starting tools: everyone of working age has a crude one, part worn. */
const START_WEAR: [number, number] = [0.1, 0.6];
/** Extra spare crude tools in store at the start (on top of START_STOCK). */
const START_SPARE = 2;

export const DIG = { secs: 10, out: 3 }; // diggings: one dig = 3 ore
export const QUARRY = { secs: 14, out: 3 }; // quarry: one cut = 3 stone (heavier, slower than ore)
export const BURN = { wood: 4, out: 4, secs: 24 }; // charcoal pile: 4 wood → 4 charcoal (slow, outdoors)
export const SMELT = { ore: 4, charcoal: 3, out: 2, secs: 18 }; // bloomery: → 2 iron
export const FORGE = { iron: 2, wood: 1, secs: 16 }; // smithy: → 1 tool
/** Stop making a good when this much is waiting in store (the worker gardens instead). */
const ENOUGH = { ore: 30, charcoal: 24, iron: 12, stone: 240 };
/** Spare tools wanted in store: a third of the workers, at least this many. */
const MIN_SPARE = 3;
/** Wood the charcoal burner leaves in store (more before winter: houses need firewood). */
const WOOD_KEEP = 15;

const INSIDE: Step = { t: 'wait', secs: 1.5, hide: true };
const QN = ['crude', 'fine', 'masterwork'] as const;
const sum = (q: BreadQ | undefined) => (q ? q[0] + q[1] + q[2] : 0);
const CHAIN = new Set(['diggings', 'charcoal', 'bloomery', 'smithy', 'silvermine', 'quarry']);
/** Silver: a dig brings up ore (less as the vein runs out); ore + charcoal refined at the mine give silver for the treasury. */
export const MINE = { secs: 12, ore: 3, vein: 1200, pile: 30 };
export const REFINE = { ore: 6, charcoal: 2, silver: 6, secs: 16 };

const workers = (sim: Sim) => sim.present().filter((v) => v.age >= LIFE.adult);
/** How many spare tools the smiths aim to keep in store. */
export function spareTarget(sim: Sim) { return Math.max(MIN_SPARE, Math.ceil(workers(sim).length / 3)); }
/** A chain building with nothing to do (enough of its good in store): it lets its workers go. */
export function industryIdle(sim: Sim, b: Building): string | null {
  const st = sim.s.stock;
  if (b.kind === 'diggings' && st.ore >= ENOUGH.ore) return 'Enough ore in store';
  if (b.kind === 'quarry' && st.stone >= ENOUGH.stone) return 'Enough stone in store';
  if (b.kind === 'charcoal' && st.charcoal >= ENOUGH.charcoal && !b.inp.wood) return 'Enough charcoal in store';
  if (b.kind === 'bloomery' && st.iron >= ENOUGH.iron && !((b.inp.ore ?? 0) >= SMELT.ore && (b.inp.charcoal ?? 0) >= SMELT.charcoal)) return 'Enough iron in store';
  if (b.kind === 'smithy' && sum(st.tools) >= spareTarget(sim) && !((b.inp.iron ?? 0) >= FORGE.iron)) return 'Enough tools in store';
  if (b.kind === 'silvermine' && veinLeft(b) <= 0 && (b.inp.ore ?? 0) < REFINE.ore) return 'The vein is worked out';
  return null;
}
const goods = (b: Building) => (b.out.goods ??= {});
const outN = (b: Building, g: Good) => b.out.goods?.[g] ?? 0;

// ------------------------------------------------------------------ hooks
/** Called once at the end of newGame (e.g. hand out starting tools). */
export function industryNewGame(sim: Sim) {
  for (const v of workers(sim)) v.tool = { q: 0, wear: START_WEAR[0] + sim.rand() * (START_WEAR[1] - START_WEAR[0]) };
  sim.s.stock.tools[0] += START_SPARE;
}

/** Work speed multiplier from the villager's tool. */
export function toolFactor(sim: Sim, v: Villager): number {
  void sim;
  if (v.age < LIFE.adult) return 1;
  return v.tool ? TOOL_SPEED[v.tool.q] : NO_TOOL_SPEED;
}

/**
 * A worker without a tool fetches the best spare one from the storehouse before doing anything else.
 * Called at the top of plan() (after the night/sick/inside/carry checks). Returns true if v.plan was set.
 */
export function fetchTool(sim: Sim, v: Villager): boolean {
  if (v.tool || v.age < LIFE.adult || v.job === 'envoy' || v.job === 'child') return false;
  const s = sim.s;
  if (!sum(s.stock.tools)) return false;
  const store = sim.nearestStore(v.x, v.z);
  if (!store) return false;
  // The "forge" op at a storehouse means: pick up the best spare tool (done hidden, inside the door).
  v.plan = [sim.walkB(store), { t: 'work', b: store.id, secs: 1.5, op: 'forge' }];
  return true;
}

/** Plan the next steps for digger/burner/smelter/smith. Return true if v.plan was set. */
export function planIndustry(sim: Sim, v: Villager, b: Building | undefined): boolean {
  if (!b || b.built < 1 || !CHAIN.has(b.kind)) return false;
  switch (v.job) {
    case 'digger': case 'quarrier': return planDig(sim, v, b);
    case 'burner': return planBurn(sim, v, b);
    case 'smelter': return planSmelt(sim, v, b);
    case 'smith': return planForge(sim, v, b);
    case 'miner': return planMine(sim, v, b);
  }
  return false;
}

/** Finish a work step with an op from this chain. Return true if handled. */
export function industryWork(sim: Sim, v: Villager, op: WorkOp, b: Building | undefined): boolean {
  if (!b) return false;
  const s = sim.s;
  switch (op) {
    case 'digpile': { // with carters about: onto the pile by the diggings (or the quarry)
      const g = dug(b), n = digOf(b).out;
      goods(b)[g] = outN(b, g) + n;
      b.made += n; tally(s, b, g, n);
      return true;
    }
    case 'dig': {
      const g = dug(b), n = digOf(b).out;
      v.carry = { ...(v.carry ?? {}), [g]: (v.carry?.[g] ?? 0) + n };
      b.made += n; tally(s, b, g, n);
      return true;
    }
    case 'burn': {
      const wood = b.inp.wood;
      if (wood < BURN.wood) return true;
      b.inp.wood -= BURN.wood;
      goods(b).charcoal = outN(b, 'charcoal') + BURN.out;
      b.made += BURN.out; tally(s, b, 'charcoal', BURN.out);
      return true;
    }
    case 'smelt': {
      if ((b.inp.ore ?? 0) < SMELT.ore || (b.inp.charcoal ?? 0) < SMELT.charcoal) return true;
      b.inp.ore! -= SMELT.ore; b.inp.charcoal! -= SMELT.charcoal;
      goods(b).iron = outN(b, 'iron') + SMELT.out;
      b.made += SMELT.out; tally(s, b, 'iron', SMELT.out);
      return true;
    }
    case 'mine': {
      const n = Math.min(Math.max(1, Math.round(MINE.ore * Math.min(1, veinLeft(b) / (veinSize(b) * 0.3)))), veinLeft(b));
      b.inp.ore = (b.inp.ore ?? 0) + n;
      b.made += n;
      if (veinLeft(b) <= 0) sim.log(`The ${b.name.toLowerCase()} is worked out: the vein is gone.`, true);
      return true;
    }
    case 'refine': {
      if ((b.inp.ore ?? 0) < REFINE.ore || (b.inp.charcoal ?? 0) < REFINE.charcoal) return true;
      b.inp.ore! -= REFINE.ore; b.inp.charcoal! -= REFINE.charcoal;
      s.treasury = Math.round((s.treasury + REFINE.silver) * 10) / 10;
      s.ledger.mined = Math.round(((s.ledger.mined ?? 0) + REFINE.silver) * 10) / 10;
      tally(s, b, 'silver', REFINE.silver);
      s.flags[`silverWon${b.id}`] = ((s.flags[`silverWon${b.id}`] as number) ?? 0) + REFINE.silver; // for the card
      if (!s.flags.firstSilver) { s.flags.firstSilver = true; sim.log(`${sim.fullName(v)} refines the town's first silver. The treasury grows.`, true); }
      return true;
    }
    case 'forge': {
      if (b.kind === 'storehouse' || b.kind === 'camp') { equipBest(sim, v); return true; }
      if ((b.inp.iron ?? 0) < FORGE.iron || b.inp.wood < FORGE.wood) return true;
      b.inp.iron! -= FORGE.iron; b.inp.wood -= FORGE.wood;
      const q = sim.qualityOf(v.skills.smithing);
      (b.out.tools ??= [0, 0, 0])[q]++;
      if (q > 0) noteMade(sim, v, q === 1 ? 'tool1' : 'tool2', 1);
      b.made++; tally(s, b, 'tools', 1);
      if (q > 0 && !s.flags[`firstTool${q}`]) {
        s.flags[`firstTool${q}`] = true;
        sim.log(`${sim.fullName(v)} forges the town's first ${QN[q]} tool.`, q === 2);
      }
      return true;
    }
  }
  return false;
}

/** Staff this chain's buildings (called by assignJobs before leftover people become gardeners). */
export function assignIndustry(sim: Sim, fill: Fill) {
  const built = (k: string) => sim.s.buildings.filter((b) => b.kind === k && b.built >= 1);
  // Upstream last: a smith is the most valuable, so the smithy is staffed first.
  for (const b of built('smithy')) fill(b, 'smith', b.quota, bestSmith(sim));
  for (const b of built('bloomery')) fill(b, 'smelter', b.quota);
  for (const b of built('silvermine')) fill(b, 'miner', b.quota);
  for (const b of built('charcoal')) fill(b, 'burner', b.quota);
  for (const b of built('diggings')) fill(b, 'digger', b.quota);
  for (const b of built('quarry')) fill(b, 'quarrier', b.quota);
}

/** End of season: tool wear. (Runs before seasonLearning resets v.workT.) */
export function industrySeason(sim: Sim) {
  const s = sim.s;
  let broke = 0, without = 0;
  for (const v of sim.present()) {
    if (v.age < LIFE.adult) continue;
    if (!v.tool) { without++; continue; }
    v.tool.wear = Math.min(1, v.tool.wear + v.workT * WEAR[v.tool.q]);
    if (v.tool.wear >= 1) { v.tool = null; broke++; }
  }
  if (broke) s.stats.notes.push(`${broke} tool${broke > 1 ? 's' : ''} wore out.`);
  if (without) s.stats.notes.push(`${without} worker${without > 1 ? 's have' : ' has'} no tool and work${without > 1 ? '' : 's'} slowly.${s.buildings.some((b) => b.kind === 'smithy') ? '' : ' A smithy makes tools.'}`);
}

// ------------------------------------------------------------------ planning
function equipBest(sim: Sim, v: Villager) {
  const t = sim.s.stock.tools;
  if (v.tool) return;
  for (let q = 2 as 0 | 1 | 2; q >= 0; q--) {
    if (t[q] >= 1) {
      t[q]--;
      v.tool = { q, wear: 0 };
      onToolTaken(sim, v, q); // the family pays for it (economy.ts)
      // The last spare is gone: a toast, at most once a season (season notes count the toolless).
      const s = sim.s;
      if (!sum(t) && s.flags.toolsOutSeason !== s.season && !sim.skip) {
        s.flags.toolsOutSeason = s.season;
        sim.stopSkip('The last spare tool is taken. Tools wear out: a smithy makes more.');
      }
      return;
    }
  }
}

/** Someone who already knows smithing (Godric) is wanted at the smithy if nobody has taken them yet. */
export function bestSmith(sim: Sim): Villager[] {
  const best = workers(sim).filter((v) => v.skills.smithing >= 20 && v.masterId == null).sort((a, c) => c.skills.smithing - a.skills.smithing)[0];
  return best ? [best] : [];
}

/** Carry a building's finished goods to the store. */
function haul(sim: Sim, b: Building, want: Step & { t: 'take' }): Step[] {
  const store = sim.nearestStore(b.x, b.z);
  return [sim.walkB(b), INSIDE, want, sim.walkB(store), INSIDE, { t: 'put', to: 'stock' }];
}

/** A spot just outside a building's footprint (paths can't end inside a solid building). */
function besideB(sim: Sim, b: Building): [number, number] {
  const { w, d } = DEFS[b.kind];
  const side = Math.floor(sim.rand() * 3); // front, left, right (not the back)
  const along = sim.rand() - 0.5;
  if (side === 0) return toWorldAt(b.x, b.z, b.rot, along * (w - 1), d / 2 + 0.9);
  const sx = side === 1 ? -1 : 1;
  return toWorldAt(b.x, b.z, b.rot, sx * (w / 2 + 0.9), along * (d - 1));
}

/** What a pit yields: ore from the diggings, stone from the quarry. */
const dug = (b: Building): 'ore' | 'stone' => (b.kind === 'quarry' ? 'stone' : 'ore');
const digOf = (b: Building) => (b.kind === 'quarry' ? QUARRY : DIG);
/** How fast stone comes out: better on high, rocky ground (the low meadows are deep soil over it). */
export const quarryPace = (b: Building) => 0.75 + Math.min(0.6, Math.max(0, groundHeight(b.x, b.z)) / 5);
const pitPace = (b: Building) => (b.kind === 'quarry' ? quarryPace(b) : orePace(b));

function planDig(sim: Sim, v: Villager, b: Building): boolean {
  const s = sim.s, g = dug(b), what = g === 'stone' ? 'stone' : 'ore', verb = g === 'stone' ? 'Cutting stone' : 'Digging ore';
  const pile = outN(b, g), carted = carting(sim);
  if (pile >= MINE.pile || (pile > 0 && !carted)) { v.plan = haul(sim, b, { t: 'take', from: b.id, want: { [g]: CARRY_MAX } }); b.status = `Carrying ${what}`; return true; }
  if (s.stock[g] + pile >= ENOUGH[g]) { b.status = `Enough ${what} in store`; return false; }
  const store = sim.nearestStore(b.x, b.z);
  const [x, z] = besideB(sim, b);
  const secs = digOf(b).secs / (sim.speedFactor(v) * pitPace(b));
  if (carted) {
    v.plan = [sim.walkTo(x, z), { t: 'work', b: b.id, secs, op: 'digpile' }];
    b.status = `${verb} (the carters take it)`;
    return true;
  }
  v.plan = [sim.walkTo(x, z), { t: 'work', b: b.id, secs, op: 'dig' }, sim.walkB(store), INSIDE, { t: 'put', to: 'stock' }];
  b.status = verb;
  return true;
}

function planBurn(sim: Sim, v: Villager, b: Building): boolean {
  const s = sim.s;
  const out = outN(b, 'charcoal');
  const canBurn = b.inp.wood >= BURN.wood;
  const carted = carting(sim);
  if (carted ? out >= SHELF : out >= 6 || (out > 0 && !canBurn)) {
    v.plan = haul(sim, b, { t: 'take', from: b.id, want: { charcoal: CARRY_MAX } });
    b.status = 'Carrying charcoal';
    return true;
  }
  if (s.stock.charcoal >= ENOUGH.charcoal && !canBurn) { b.status = 'Enough charcoal in store'; return false; }
  if (canBurn) {
    const [x, z] = besideB(sim, b);
    v.plan = [sim.walkTo(x, z), { t: 'work', b: b.id, secs: BURN.secs / sim.speedFactor(v), op: 'burn' }];
    b.status = 'Burning';
    return true;
  }
  const keep = woodKeep(sim);
  if (s.stock.wood - BURN.wood * 2 >= keep) {
    const w = waitForCarter(sim, v, b, 'wood');
    if (w) { v.plan = w; return true; }
    const store = sim.nearestStore(b.x, b.z);
    v.plan = [sim.walkB(store), INSIDE, { t: 'take', from: 'stock', want: { wood: BURN.wood * 2 } }, sim.walkB(b), { t: 'put', to: b.id }];
    b.status = 'Fetching wood';
    return true;
  }
  b.status = 'Waiting for wood';
  return false;
}

/** Wood that should stay in store: firewood for the houses before winter. */
export function woodKeep(sim: Sim) {
  const season = sim.s.season % 4;
  if (season !== 2 && season !== 3) return WOOD_KEEP;
  const people = sim.present();
  const houses = sim.s.buildings.filter((h) => h.kind === 'house' && h.familyId != null && people.some((v) => v.homeId === h.id)).length;
  return Math.max(WOOD_KEEP, houses * WINTER_WOOD_PER_HOUSE + 5);
}

function planSmelt(sim: Sim, v: Villager, b: Building): boolean {
  const s = sim.s;
  const out = outN(b, 'iron');
  const canSmelt = (b.inp.ore ?? 0) >= SMELT.ore && (b.inp.charcoal ?? 0) >= SMELT.charcoal;
  if (carting(sim) ? out >= SHELF : out >= 4 || (out > 0 && !canSmelt)) {
    v.plan = haul(sim, b, { t: 'take', from: b.id, want: { iron: CARRY_MAX } });
    b.status = 'Carrying iron';
    return true;
  }
  if (s.stock.iron >= ENOUGH.iron && !canSmelt) { b.status = 'Enough iron in store'; return false; }
  if (canSmelt) {
    v.plan = [sim.walkB(b), { t: 'work', b: b.id, secs: SMELT.secs / sim.speedFactor(v), op: 'smelt' }];
    b.status = 'Smelting';
    return true;
  }
  const needOre = Math.max(0, SMELT.ore - (b.inp.ore ?? 0)), needChar = Math.max(0, SMELT.charcoal - (b.inp.charcoal ?? 0));
  if (s.stock.ore >= needOre && s.stock.charcoal >= needChar) {
    const w = waitForCarter(sim, v, b, 'ore and charcoal');
    if (w) { v.plan = w; return true; }
    const store = sim.nearestStore(b.x, b.z);
    v.plan = [sim.walkB(store), INSIDE, { t: 'take', from: 'stock', want: { ore: needOre, charcoal: needChar } }, sim.walkB(b), INSIDE, { t: 'put', to: b.id }];
    b.status = 'Fetching ore and charcoal';
    return true;
  }
  b.status = s.stock.ore < needOre ? 'Waiting for ore' : 'Waiting for charcoal';
  return false;
}

/** Ore still in the ground at a silver mine. */
export function veinLeft(b: Building) { return Math.max(0, veinSize(b) - b.made); }
/** How much ore the vein under a mine holds: a rich vein runs longer (fair ground: the old 1200). */
export function veinSize(b: Building) { return Math.round(MINE.vein * (0.4 + 0.86 * richOf(b))); }

function planMine(sim: Sim, v: Villager, b: Building): boolean {
  const s = sim.s;
  const ore = b.inp.ore ?? 0, char = b.inp.charcoal ?? 0;
  if (ore >= REFINE.ore && char >= REFINE.charcoal) {
    v.plan = [sim.walkB(b), { t: 'work', b: b.id, secs: REFINE.secs / sim.speedFactor(v), op: 'refine' }];
    b.status = 'Refining silver';
    return true;
  }
  if (ore >= REFINE.ore && s.stock.charcoal >= REFINE.charcoal && !(veinLeft(b) > 0 && ore < MINE.pile && carting(sim))) {
    const w = waitForCarter(sim, v, b, 'charcoal');
    if (w) { v.plan = w; return true; }
    const store = sim.nearestStore(b.x, b.z);
    const want = Math.min(s.stock.charcoal, REFINE.charcoal * 3);
    v.plan = [sim.walkB(store), INSIDE, { t: 'take', from: 'stock', want: { charcoal: want } }, sim.walkB(b), INSIDE, { t: 'put', to: b.id }];
    b.status = 'Fetching charcoal';
    return true;
  }
  if (veinLeft(b) > 0 && ore < MINE.pile) {
    const [x, z] = besideB(sim, b);
    v.plan = [sim.walkTo(x, z), { t: 'work', b: b.id, secs: MINE.secs / (sim.speedFactor(v) * orePace(b)), op: 'mine' }];
    b.status = ore >= REFINE.ore ? 'Digging ore (waiting for charcoal to refine)' : 'Digging silver ore';
    return true;
  }
  b.status = veinLeft(b) <= 0 ? 'The vein is worked out' : 'Waiting for charcoal';
  return false;
}

function planForge(sim: Sim, v: Villager, b: Building): boolean {
  const s = sim.s;
  const out = sum(b.out.tools);
  const canForge = (b.inp.iron ?? 0) >= FORGE.iron && b.inp.wood >= FORGE.wood;
  const enough = sum(s.stock.tools) + out >= spareTarget(sim);
  if (carting(sim) ? out >= SHELF / 3 || (out > 0 && enough) : out >= 2 || (out > 0 && (!canForge || enough))) {
    v.plan = haul(sim, b, { t: 'take', from: b.id, want: { tools: [CARRY_MAX, CARRY_MAX, CARRY_MAX] } });
    b.status = 'Carrying tools';
    return true;
  }
  if (enough) { b.status = 'Enough tools in store'; return false; }
  if (canForge) {
    v.plan = [sim.walkB(b), { t: 'work', b: b.id, secs: FORGE.secs / sim.speedFactor(v), op: 'forge' }];
    b.status = 'Forging';
    return true;
  }
  const needIron = Math.max(0, FORGE.iron * 2 - (b.inp.iron ?? 0)), needWood = Math.max(0, FORGE.wood * 2 - b.inp.wood);
  if (s.stock.iron >= FORGE.iron - (b.inp.iron ?? 0) && s.stock.wood >= FORGE.wood - b.inp.wood) {
    const w = waitForCarter(sim, v, b, 'iron');
    if (w) { v.plan = w; return true; }
    const store = sim.nearestStore(b.x, b.z);
    v.plan = [sim.walkB(store), INSIDE, { t: 'take', from: 'stock', want: { iron: needIron, wood: needWood } }, sim.walkB(b), INSIDE, { t: 'put', to: b.id }];
    b.status = 'Fetching iron';
    return true;
  }
  b.status = s.stock.iron < FORGE.iron ? 'Waiting for iron' : 'Waiting for wood';
  return false;
}
