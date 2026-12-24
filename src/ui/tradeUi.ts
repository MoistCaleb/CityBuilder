// Eastmere trade sheet (trade workstream). ui.ts calls tradeHtml inside the Eastmere panel.
// Buttons: data-act="trade" data-v="<good>" data-n="<qty to add, or 0 to clear>" (ui.ts sends {type:'trade'}).
import type { TradeRow, UIState } from '../sim/types';

const STEP = 10, MAX = 60;

// The panel's HTML is replaced whenever it changes, which would close the <details> every time stock moves.
// Remember whether the player opened it (toggle doesn't bubble, so listen in the capture phase).
// Same for the rows' scroll position (scroll doesn't bubble either).
let open = false, scrollTop = 0;
/** Open the trade list (the steward points here). */
export function openTrade() { open = true; }
if (typeof document !== 'undefined') {
  document.addEventListener('toggle', (e) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLDetailsElement && el.classList.contains('trade')) open = el.open;
  }, true);
  document.addEventListener('scroll', (e) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLElement && el.classList.contains('trows')) scrollTop = el.scrollTop;
  }, true);
}
/** ui.ts sets innerHTML right after tradeHtml returns; put the scroll back once it has. */
function restoreScroll() {
  if (!scrollTop || typeof document === 'undefined') return;
  queueMicrotask(() => {
    const el = document.querySelector('#east .trows');
    if (el && el.scrollTop !== scrollTop) el.scrollTop = scrollTop;
  });
}

const fmt = (n: number) => (n <= 0 ? '—' : n < 1 ? n.toFixed(2).replace(/^0/, '') : n < 10 ? n.toFixed(1) : String(Math.round(n)));

function row(r: TradeRow): string {
  const canBuy = r.buy > 0, canSell = r.sell > 0;
  const minus = r.order > -MAX && (r.order > 0 || canSell); // −10: sell more (or buy less)
  const plus = r.order < MAX && (r.order < 0 || canBuy); // +10: buy more (or sell less)
  const order = r.order > 0 ? `Buy ${r.order}` : r.order < 0 ? `Sell ${-r.order}` : '';
  const mid = order
    ? `<button class="ord ${r.order > 0 ? 'b' : 's'}" data-act="trade" data-v="${r.good}" data-n="0" title="Clear the order">${order} ✕</button>`
    : '<span class="ord none">—</span>';
  return `<div class="tr">
    <div class="tl"><span><b>${r.label}</b> <small class="dim">have ${r.have}</small>${r.mkt === 'high' ? ' <small class="good">short there</small>' : r.mkt === 'low' ? ' <small class="dim">a glut there</small>' : ''}</span><span class="pr">buy ${fmt(r.buy)} · sell ${fmt(r.sell)} ◎</span></div>
    <div class="tb">
      <button data-act="trade" data-v="${r.good}" data-n="-${STEP}" ${minus ? '' : 'disabled'} title="Sell 10 more">−10</button>
      ${mid}
      <button data-act="trade" data-v="${r.good}" data-n="${STEP}" ${plus ? '' : 'disabled'} title="Buy 10 more">+10</button>
    </div>
  </div>`;
}

export function tradeHtml(s: UIState): string {
  const tv = s.trade;
  if (!tv || !tv.rows.length) return '';
  const orders = tv.rows.filter((r) => r.order !== 0).length;
  if (open) restoreScroll();
  const sum = `Trade${tv.trader ? ' · 🚶' : orders ? ` · ${orders} order${orders > 1 ? 's' : ''}` : ''}`;
  return `<details class="trade"${open ? ' open' : ''}><summary>${sum}</summary>
    ${tv.trader ? `<div class="tnote">${tv.trader}.</div>` : ''}
    <div class="trows">${tv.rows.map(row).join('')}</div>
    <div class="tnote dim">${tv.note}</div>
  </details>`;
}
