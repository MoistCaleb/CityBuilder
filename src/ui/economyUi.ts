// Money UI pieces (economy workstream). ui.ts calls these; return HTML strings.
import type { Building, FamilyView, UIState, VillagerView } from '../sim/types';

/** Top bar: treasury. */
export function economyTopItem(s: UIState): string { return `<span title="Treasury">◎ ${Math.floor(s.treasury)}</span>`; }
/** Extra rows on a building card (storehouse: prices). */
export function economyBuildingLines(_b: Building, _s: UIState): string[] { return []; }
/** Villager card row: wage. */
export function wageLine(_v: VillagerView): string { return ''; }
/** Families tab: purse and tier chips for one family. */
export function familyWealthHtml(_f: FamilyView): string { return ''; }
