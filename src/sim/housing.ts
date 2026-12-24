// Housing zones (HOUSING TEAM owns this file). The player marks zones; families decide where their houses go
// inside them and build, buy, rent or take over homes. Stubs: the contract the rest of the game calls.
import type { Sim } from './sim';
import type { HousingView, Zone } from './types';

export function housingNewGame(sim: Sim) { sim.s.zones = []; }
export function housingLoad(sim: Sim) { sim.s.zones ??= []; }
/** Player marked a zone (world centre, size, rotation in quarter turns). */
export function placeZone(sim: Sim, x: number, z: number, w: number, d: number, rot: number) {
  const s = sim.s;
  s.zones ??= [];
  const zone: Zone = { id: s.nextId++, x, z, w, d, rot };
  s.zones.push(zone);
}
export function removeZone(sim: Sim, id: number) { sim.s.zones = (sim.s.zones ?? []).filter((z) => z.id !== id); }
/** Called every sim tick (dt game seconds). */
export function housingTick(_sim: Sim, _dt: number) { /* housing team */ }
/** Called once at the end of each season, before property and moods. */
export function housingSeason(_sim: Sim) { /* housing team */ }
export function housingView(sim: Sim): HousingView { return { seeking: [], plots: [], note: (sim.s.zones ?? []).length ? '' : 'Mark a housing zone: families build their own homes there.' }; }
