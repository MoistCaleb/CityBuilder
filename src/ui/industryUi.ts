// UI lines for the tools chain. (Owned by the tools-chain work.)
import { veinSize } from '../sim/industry';
import { oreWord, orePace, richOf } from '../sim/geology';
import type { Building, Tool, UIState } from '../sim/types';
import { icon } from './icons';

const QN = ['crude', 'fine', 'masterwork'];
const n = (x: number | undefined) => Math.floor(x ?? 0);
const spare = (s: UIState) => s.stock.tools[0] + s.stock.tools[1] + s.stock.tools[2];

/** How rich the ground under a mine is, and what that does to the pace. */
function ground(b: Building) {
  const r = richOf(b), w = oreWord(r);
  return `Ground: <b class="${w === 'poor' ? 'low' : ''}">${w}</b> <span class="dim">(${Math.round(r * 100)}% · works at ×${orePace(b).toFixed(1)})</span>`;
}

/** Extra rows for a tools-chain building's info card (HTML strings, one per row). */
export function industryBuildingLines(b: Building, s: UIState): string[] {
  if (b.built < 1) return [];
  const g = b.out.goods ?? {};
  const st = s.stock;
  switch (b.kind) {
    case 'diggings':
      return [`Digs ore → store <span class="dim">(store: ${n(st.ore)} ore)</span>`, ground(b)];
    case 'charcoal':
      return [`Wood ${n(b.inp.wood)} → Charcoal ${n(g.charcoal)} <span class="dim">(store: ${n(st.charcoal)})</span>`];
    case 'silvermine': {
      const size = veinSize(b), left = Math.max(0, size - b.made);
      return [
        ground(b),
        `Ore ${n(b.inp.ore)} · Charcoal ${n(b.inp.charcoal)} → silver for the treasury`,
        `Vein: <b>${Math.round((left / size) * 100)}%</b> left of ${size} ore${left < size / 4 ? ' <span class="low">(running out)</span>' : ''} · ${n(b.made)} ore dug`,
      ];
    }
    case 'bloomery':
      return [`Ore ${n(b.inp.ore)} · Charcoal ${n(b.inp.charcoal)} → Iron ${n(g.iron)} <span class="dim">(store: ${n(st.iron)})</span>`];
    case 'smithy': {
      const t = b.out.tools ?? [0, 0, 0];
      const workers = s.villagers.filter((v) => v.age >= 14).length;
      const want = Math.max(3, Math.ceil(workers / 3));
      return [
        `Iron ${n(b.inp.iron)} · Wood ${n(b.inp.wood)} → Tools ${t[0]}·${t[1]}·${t[2]}`,
        `Spare tools in store: <b>${spare(s)}</b> <span class="dim">(${st.tools[0]}·${st.tools[1]}·${st.tools[2]}, wanted ${want})</span>`,
      ];
    }
  }
  return [];
}

/** One row for a villager's card describing their tool, or '' for none. Children (age < 14) don't use tools. */
export function toolLine(tool: Tool | null, age = 99): string {
  if (age < 14) return '';
  if (!tool) return '<span class="bad">No tool: works slowly</span>';
  return `Tool: ${QN[tool.q]}, ${Math.round(tool.wear * 100)}% worn`;
}

/** A compact top-bar item for tools/iron (HTML), or '' to show nothing. */
export function industryTopItem(s: UIState): string {
  const t = s.stock.tools;
  const total = spare(s);
  return `<button class="stk${total < 3 ? ' low' : ''}" data-act="tip" data-tip="Spare tools: ${t[0]} crude, ${t[1]} fine, ${t[2]} masterwork. Workers without a tool work slowly.">${icon('tools')}${total}</button>`;
}
