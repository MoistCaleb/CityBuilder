// Services: well (water coverage for nearby houses), cemetery (burials, graves that grow), healer's hut
// (sick recover, safer births). (Owned by the services work. sim.ts calls these hooks.)
import type { Fill, Sim } from './sim';
import type { Building, Villager, WorkOp } from './types';

/** Called once at the end of newGame. */
export function servicesNewGame(sim: Sim) { void sim; }

/** Plan the next steps for gravediggers and healers. Return true if v.plan was set. */
export function planService(sim: Sim, v: Villager, b: Building | undefined): boolean { void sim; void v; void b; return false; }

/** Finish a work step with a services op. Return true if handled. */
export function serviceWork(sim: Sim, v: Villager, op: WorkOp, b: Building | undefined): boolean { void sim; void v; void op; void b; return false; }

/** Staff service buildings (called by assignJobs before leftover people become gardeners). */
export function assignServices(sim: Sim, fill: Fill) { void sim; void fill; }

/** End of season, before moods are computed: water coverage, unburied dead, etc. */
export function servicesSeason(sim: Sim) { void sim; }

/** Added to a villager's mood target each season (e.g. no water nearby: negative). */
export function serviceMood(sim: Sim, v: Villager): number { void sim; void v; return 0; }

/** Multiplier on the chance of dying of sickness or as an infant (healer nearby: below 1). */
export function healthFactor(sim: Sim, v: Villager): number { void sim; void v; return 1; }

/** Called when anyone dies (queue a burial, add a grave...). */
export function onDeathServices(sim: Sim, v: Villager) { void sim; void v; }
