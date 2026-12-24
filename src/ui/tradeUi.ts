// Eastmere trade sheet. The ledger's Eastmere page shows it.
// Buttons: data-act="trade" data-v="<good>" data-n="<qty to add, or 0 to clear>" (ui.ts sends {type:'trade'}).
import type { TradeRow, UIState } from '../sim/types';
import { icon } from './icons';

const STEP = 10, MAX = 60;

const fmt = (n: number) => (n <= 0 ? '—' : n < 1 ? n.toFixed(2).replace(/^0/, '') : n < 10 ? n.toFixed(1) : String(Math.round(n)));

function row(r: TradeRow): string {
  const canBuy = r.buy > 0, canSell = r.sell > 0;
  const minus = r.order > -MAX && (r.order > 0 || canSell); // −10: sell more (or buy less)
  const plus = r.order < MAX && (r.order < 0 || canBuy); // +10: buy more (or sell less)
  const order = r.order > 0 ? `Buy ${r.order}` : r.order < 0 ? `Sell ${-r.order}` : '';
  const mid = order
    ? `<button class="ord ${r.order > 0 ? 'b' : 's'}" data-act="trade" data-v="${r.good}" data-n="0" title="Clear the order">${order} ${icon('close', 'sm')}</button>`
    : '<span class="ord none">—</span>';
  return `<div class="tr">
    <div class="tl"><b>${r.label}</b> <small class="dim">have ${r.have}</small>${r.mkt === 'high' ? ' <small>· short there</small>' : r.mkt === 'low' ? ' <small class="dim">· a glut there</small>' : ''}</div>
    <div class="tb">
      <button data-act="trade" data-v="${r.good}" data-n="-${STEP}" ${minus ? '' : 'disabled'} title="Sell 10 more">−10</button>
      ${mid}
      <button data-act="trade" data-v="${r.good}" data-n="${STEP}" ${plus ? '' : 'disabled'} title="Buy 10 more">+10</button>
    </div>
    <div class="pr">buy ${fmt(r.buy)} · sell ${fmt(r.sell)} ${icon('silver', 'g')}</div>
  </div>`;
}

export function tradeHtml(s: UIState): string {
  const tv = s.trade;
  if (!tv || !tv.rows.length) return '';
  return `<div class="sec"><h3>Trade</h3><span class="dim">standing orders, carried on the next trip</span></div>
    ${tv.trader ? `<div class="tnote">${tv.trader}.</div>` : ''}
    ${tv.rows.map(row).join('')}
    <div class="tnote dim">${tv.note}</div>`;
}
