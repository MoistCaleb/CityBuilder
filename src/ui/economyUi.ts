// Money UI pieces (economy workstream). ui.ts calls these; return HTML strings.
import { BASE_PRICE } from '../sim/economy';
import type { Building, FamilyView, PriceGood, UIState, VillagerView } from '../sim/types';

const fmt = (n: number) => (n >= 10 ? Math.round(n).toString() : n.toFixed(1));
/** A price with ↑/↓ against its base (more than 10% off). */
function price(s: UIState, g: PriceGood) {
  const p = s.prices?.[g] ?? BASE_PRICE[g], b = BASE_PRICE[g];
  const arrow = p > b * 1.1 ? '<span class="low">↑</span>' : p < b * 0.9 ? '<span class="dim">↓</span>' : '';
  return `${fmt(p)}${arrow}`;
}

/** Top bar: treasury (red when it can't cover next season's wages). */
export function economyTopItem(s: UIState): string {
  const low = s.treasury < s.wagesDue;
  return `<span${low ? ' class="low"' : ''} title="Treasury · next season's wages ≈ ${Math.round(s.wagesDue)} ◎">◎ ${Math.floor(s.treasury)}</span>`;
}

/** Extra rows on a building card (storehouse: today's prices, the treasury). */
export function economyBuildingLines(b: Building, s: UIState): string[] {
  if (b.kind !== 'storehouse' || b.built < 1) return [];
  return [
    `<span class="dim">Prices ◎:</span> Bread ${price(s, 'bread0')} / ${price(s, 'bread1')} / ${price(s, 'bread2')} · Veg ${price(s, 'veg')}`,
    `Wood ${price(s, 'wood')} · Wheat ${price(s, 'wheat')} · Flour ${price(s, 'flour')} · Tools ${price(s, 'tool0')} / ${price(s, 'tool1')} / ${price(s, 'tool2')}`,
    `<span class="dim">Treasury ◎ ${Math.floor(s.treasury)} · wages ≈ ${Math.round(s.wagesDue)} a season</span>`,
  ];
}

/** Villager card row: wage. */
export function wageLine(v: VillagerView): string {
  return v.wage > 0 ? `Wage last season: <b>${fmt(v.wage)} ◎</b>` : '';
}

/** Families tab: purse, tier and last season's net. */
export function familyWealthHtml(f: FamilyView): string {
  const tier = f.tier === 'rich' ? '<span class="chip role">Rich</span>' : f.tier === 'poor' ? '<span class="low">Poor</span>' : '<span class="dim">Comfortable</span>';
  const net = f.net ? ` <span class="${f.net < 0 ? 'low' : 'dim'}">${f.net > 0 ? '+' : '−'}${Math.abs(f.net)} last season</span>` : '';
  return `<div>◎ ${f.purse} ${tier}${net}</div>`;
}
