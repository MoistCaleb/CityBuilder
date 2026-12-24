// Desire paths (PATHS TEAM owns this file). Where people walk, the grass wears into a path and then a road;
// building across a path reroutes people, so the old path fades and a new one forms. Stubs: the contract.
import type { Sim } from './sim';
import type { Villager } from './types';

export function pathsNewGame(sim: Sim) { sim.s.wear = ''; }
export function pathsLoad(_sim: Sim) { /* paths team: decode s.wear into the grid */ }
/** Called whenever a walking villager moves (old and new position). */
export function pathsStep(_sim: Sim, _v: Villager, _x0: number, _z0: number) { /* paths team */ }
/** Called every sim tick: decay, turning worn paths into roads, and posting a WearMsg now and then. */
export function pathsTick(_sim: Sim, _dt: number) { /* paths team */ }
/** Called before a save: encode the wear grid into s.wear. */
export function pathsBeforeSave(_sim: Sim) { /* paths team */ }
