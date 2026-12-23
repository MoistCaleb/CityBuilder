// Trade with Eastmere: standing orders, prices by opinion, trader trips on foot (GAME_DESIGN 11.10.3).
// Owned by the trade workstream. sim.ts calls only the exported hooks below.
import type { Sim } from './sim';
import type { TradeGood, TradeView, Villager } from './types';

export function tradeNewGame(sim: Sim) {
  sim.s.trade = { orders: [], traderId: null, nextTrip: 0, log: [] };
}

/** Player changes a standing order (qty added; 0 clears it). */
export function tradeOrder(_sim: Sim, _good: TradeGood, _qty: number) {}

/** Every tick: send a trader when there are orders and nobody is on the road. */
export function tradeTick(_sim: Sim) {}

/** A trader's plan has finished (they're home): settle goods and silver, free them. */
export function tradeArrived(_sim: Sim, _v: Villager) {}

/** For the Eastmere panel. */
export function tradeView(_sim: Sim): TradeView { return { rows: [], trader: null, note: '' }; }
