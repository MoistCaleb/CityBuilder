// Eastmere trade sheet (trade workstream). ui.ts calls tradeHtml inside the Eastmere panel.
// Buttons: data-act="trade" data-v="<good>" data-n="<qty to add, or 0 to clear>" (ui.ts sends {type:'trade'}).
import type { UIState } from '../sim/types';

export function tradeHtml(_s: UIState): string { return ''; }
