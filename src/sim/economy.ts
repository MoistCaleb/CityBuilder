// Money: wages, prices, what families buy, taxes, poor relief, market day, wealth (GAME_DESIGN 11.10.3).
// Owned by the economy workstream. sim.ts calls only the exported hooks below.
import type { Sim } from './sim';
import type { Family, PriceGood, Villager } from './types';
import { EAT } from './data';

/** Base prices in silver (starting values to tune). */
export const BASE_PRICE: Record<PriceGood, number> = {
  wheat: 0.2, flour: 0.3, veg: 1, wood: 0.5, ore: 0.5, charcoal: 0.5, iron: 3,
  bread0: 1, bread1: 2, bread2: 4, tool0: 8, tool1: 16, tool2: 30,
};

/** New game: treasury, family purses, prices. */
export function economyNewGame(sim: Sim) {
  const s = sim.s;
  s.treasury = 150;
  s.prices = { ...BASE_PRICE };
  s.ledger = { wages: 0, food: 0, firewood: 0, tools: 0, tax: 0, relief: 0, market: 0, trade: 0 };
  s.unpaid = 0;
  for (const f of s.families) { f.purse = 30; f.garden = 0; f.earned = 0; f.spent = 0; }
}

export interface EatResult { hungry: Set<number>; qualityPts: number; breadEaten: number; vegEaten: number; notes: string[] }

/**
 * End of season: everyone eats. The economy decides who gets what (richer families buy better bread first;
 * families pay the treasury; poor relief). Stub: the old shared-store rule, nobody pays.
 * qualityPts: 0 per crude, 8 per fine, 15 per masterwork bread eaten (mood).
 */
export function eatSeason(sim: Sim, people: Villager[]): EatResult {
  const s = sim.s;
  const eaters = [...people].sort((a, c) => a.age - c.age);
  let qualityPts = 0, breadEaten = 0, vegEaten = 0;
  const hungry = new Set<number>();
  for (const v of eaters) {
    let need = v.age < 14 ? EAT.child : EAT.adult;
    const vegFirst = Math.min(need * EAT.vegShare, s.stock.veg);
    s.stock.veg -= vegFirst; need -= vegFirst; vegEaten += vegFirst;
    for (let q = 0; q < 3 && need > 0; q++) {
      const n = Math.min(need, s.stock.bread[q]);
      s.stock.bread[q] -= n; need -= n; breadEaten += n; qualityPts += n * [0, 8, 15][q];
    }
    if (need > 0) { const n = Math.min(need, s.stock.veg); s.stock.veg -= n; need -= n; vegEaten += n; }
    if (need > 0.01) hungry.add(v.id);
  }
  return { hungry, qualityPts, breadEaten, vegEaten, notes: [] };
}

/**
 * End of season, after eating and before moods: wages, firewood (winter), hearth tax, market day
 * (families sell f.garden at piece rates; reset it), prices, unpaid wages, wealth notes into s.stats.notes.
 */
export function economySeason(_sim: Sim, _winterWood: number) {}

/** Mood from money for one villager this season (wealth tier, unpaid wages, couldn't afford food...). */
export function economyMood(_sim: Sim, _v: Villager): number { return 0; }

/** Birth chance multiplier (poor families have fewer children). */
export function birthFactor(_sim: Sim, _mother: Villager): number { return 1; }

/** True if this worker refuses to work (unpaid too long). They stay home. */
export function striking(_sim: Sim, _v: Villager): boolean { return false; }

/** A worker took a spare tool from the store (q = quality): their family pays for it. */
export function onToolTaken(_sim: Sim, _v: Villager, _q: 0 | 1 | 2) {}

/** Wealth tier for the Families tab and key people. */
export function familyTier(_sim: Sim, _f: Family): 'poor' | 'comfortable' | 'rich' { return 'comfortable'; }

/** Next season's wage bill at today's staffing and wage law (top bar turns red when the treasury can't cover it). */
export function wagesDue(_sim: Sim): number { return 0; }
