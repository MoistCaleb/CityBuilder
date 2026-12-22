// The tools chain: bog iron diggings → ore; charcoal pile: wood → charcoal; bloomery: ore + charcoal → iron;
// smithy: iron + wood → tools. Every worker carries a tool that wears out; quality sets work speed.
// (Owned by the tools-chain work. sim.ts calls these hooks.)
import type { Fill, Sim } from './sim';
import type { Building, Villager, WorkOp } from './types';

/** Called once at the end of newGame (e.g. hand out starting tools). */
export function industryNewGame(sim: Sim) { void sim; }

/** Plan the next steps for digger/burner/smelter/smith (and fetching a new tool). Return true if v.plan was set. */
export function planIndustry(sim: Sim, v: Villager, b: Building | undefined): boolean { void sim; void v; void b; return false; }

/** Finish a work step with an op from this chain. Return true if handled. */
export function industryWork(sim: Sim, v: Villager, op: WorkOp, b: Building | undefined): boolean { void sim; void v; void op; void b; return false; }

/** Staff this chain's buildings (called by assignJobs before leftover people become gardeners). */
export function assignIndustry(sim: Sim, fill: Fill) { void sim; void fill; }

/** End of season: tool wear, etc. */
export function industrySeason(sim: Sim) { void sim; }

/** Work speed multiplier from the villager's tool. */
export function toolFactor(sim: Sim, v: Villager): number { void sim; void v; return 1; }
