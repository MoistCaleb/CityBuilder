// The game's icon set: small line drawings in one ink style (24 × 24, 1.7 stroke, round ends), drawn in currentColor.
// Every symbol in the interface comes from here; no emoji.
import type { Kind } from '../sim/types';

const P: Record<string, string> = {
  // ---- goods and the town's numbers
  wheat: '<path d="M12 21.5V7"/><path d="M12 7.5c-1-1.1-1-3.2 0-4.8 1 1.6 1 3.7 0 4.8z"/><path d="M12 11.5c-2.4-.2-3.9-1.8-4.1-4 2.3.2 3.9 1.7 4.1 4zM12 11.5c2.4-.2 3.9-1.8 4.1-4-2.3.2-3.9 1.7-4.1 4z"/><path d="M12 15.5c-2.4-.2-3.9-1.8-4.1-4 2.3.2 3.9 1.7 4.1 4zM12 15.5c2.4-.2 3.9-1.8 4.1-4-2.3.2-3.9 1.7-4.1 4z"/>',
  flour: '<path d="M8.2 7.2C6 9.6 5 13.6 5.6 17.4c.3 1.9 1.7 3.1 3.6 3.1h5.6c1.9 0 3.3-1.2 3.6-3.1.6-3.8-.4-7.8-2.6-10.2"/><path d="M8.2 7.2 7 4.2c1.6.6 3.3.8 5 .8s3.4-.2 5-.8l-1.2 3"/><path d="M8.4 7.4h7.2"/><path d="M9.5 13.5c1.2.8 3.8.8 5 0"/>',
  bread: '<path d="M3.5 15.5c0-4.6 3.8-8 8.5-8s8.5 3.4 8.5 8v2a1.2 1.2 0 0 1-1.2 1.2H4.7a1.2 1.2 0 0 1-1.2-1.2z"/><path d="M8 10.5l1.4 2.6M11.6 9.7l1.4 2.7M15.3 10.6l1.2 2.3"/>',
  veg: '<path d="M12 9.2c3.2 0 5.4 2.2 5.4 5.1 0 3.1-2.5 5.6-5.4 6.9-2.9-1.3-5.4-3.8-5.4-6.9 0-2.9 2.2-5.1 5.4-5.1z"/><path d="M12 9V3.8M12 8.4C10.6 6 8.6 5 6.8 5.4M12 8.4c1.4-2.4 3.4-3.4 5.2-3"/><path d="M10 13.5c.6.4 1.3.6 2 .6"/>',
  wood: '<ellipse cx="5.6" cy="8.5" rx="1.7" ry="2.6"/><path d="M5.6 5.9h11.6c1.1 0 1.8 1.2 1.8 2.6s-.7 2.6-1.8 2.6H5.6"/><ellipse cx="8.6" cy="16" rx="1.7" ry="2.6"/><path d="M8.6 13.4h10.6c1.1 0 1.8 1.2 1.8 2.6s-.7 2.6-1.8 2.6H8.6"/>',
  tools: '<path d="M10.8 6.9l3.6-3.6 3.2 3.2-3.6 3.6z"/><path d="M17.6 6.5l2.6 2.6-1.4 1.4"/><path d="M12.4 8.5 4.6 16.3a1.5 1.5 0 0 0 2.1 2.1l7.8-7.8"/>',
  ore: '<path d="M4 17l2.5-7 5-3 6 2 2.5 6-3.5 4H7z"/><path d="M11.5 7l1 5.5L19.5 15M12.5 12.5 7 19M6.5 10l6 2.5"/>',
  iron: '<path d="M3.5 17.5 6 11h12l2.5 6.5z"/><path d="M6 11l1.5-3.5h9L18 11"/>',
  charcoal: '<path d="M4 18.5c0-2.6 2-4.2 4-4.2.6-2 2.2-3.3 4.3-3.3 2.6 0 4.5 1.8 4.7 4.1 1.8.3 3 1.6 3 3.4z"/><path d="M12 8c-1-1.2-.2-2.5.4-3.5.8.9 1.3 2.2.6 3.5"/>',
  silver: '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="5.4"/><path d="M12 9.6v4.8M9.6 12h4.8"/>',
  coins: '<ellipse cx="12" cy="6.8" rx="6.5" ry="2.6"/><path d="M5.5 6.8v4.6c0 1.4 2.9 2.6 6.5 2.6s6.5-1.2 6.5-2.6V6.8"/><path d="M5.5 11.4v4.8c0 1.4 2.9 2.6 6.5 2.6s6.5-1.2 6.5-2.6v-4.8"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.4 19.5c.5-3.6 2.8-5.8 5.6-5.8s5.1 2.2 5.6 5.8"/><circle cx="16.6" cy="8.8" r="2.4"/><path d="M15.6 13.7c2.8-.3 4.8 1.7 5.1 5.1"/>',
  person: '<circle cx="12" cy="7.5" r="3.4"/><path d="M5.5 20.5c.6-4.2 3.2-6.6 6.5-6.6s5.9 2.4 6.5 6.6"/>',
  happy: '<circle cx="12" cy="12" r="8.5"/><path d="M9.3 10v.4M14.7 10v.4"/><path d="M8.6 14c.9 1.5 2 2.2 3.4 2.2s2.5-.7 3.4-2.2"/>',
  content: '<circle cx="12" cy="12" r="8.5"/><path d="M9.3 10v.4M14.7 10v.4"/><path d="M9 15h6"/>',
  sad: '<circle cx="12" cy="12" r="8.5"/><path d="M9.3 10v.4M14.7 10v.4"/><path d="M8.6 16.5c.9-1.4 2-2 3.4-2s2.5.6 3.4 2"/>',
  influence: '<path d="M12 3l1.9 7.1L21 12l-7.1 1.9L12 21l-1.9-7.1L3 12l7.1-1.9z"/>',
  unrest: '<path d="M12 21.5V9.5"/><path d="M7 3v4.2a5 5 0 0 0 10 0V3"/><path d="M12 3v6.5"/>',
  // ---- time
  pause: '<path d="M9 6v12M15 6v12"/>',
  play: '<path d="M8 5.6 18.2 12 8 18.4z"/>',
  skip: '<path d="M4 6.5 10.6 12 4 17.5zM11.2 6.5l6.6 5.5-6.6 5.5z"/><path d="M20.4 6v12"/>',
  sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>',
  moon: '<path d="M19 14.6A7.6 7.6 0 0 1 9.4 5a7.6 7.6 0 1 0 9.6 9.6z"/>',
  // ---- interface
  ledger: '<path d="M3.5 5.6C6.2 4.4 9.3 4.5 12 6.2c2.7-1.7 5.8-1.8 8.5-.6v13.2c-2.7-1.2-5.8-1.1-8.5.6-2.7-1.7-5.8-1.8-8.5-.6z"/><path d="M12 6.2v13.2"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  rotL: '<path d="M5.2 12.5a6.9 6.9 0 1 0 2.2-5.6"/><path d="M5.6 3.6v3.8h3.8"/>',
  rotR: '<path d="M18.8 12.5a6.9 6.9 0 1 1-2.2-5.6"/><path d="M18.4 3.6v3.8h-3.8"/>',
  check: '<path d="M5 12.6l4.4 4.4L19 7.4"/>',
  box: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  boxCheck: '<rect x="5" y="5" width="14" height="14" rx="1.5"/><path d="M8.3 12.2l2.6 2.6 5-5.4"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.5"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
  arrow: '<path d="M5 12h13M13 7l5 5-5 5"/>',
  back: '<path d="M19 12H6M11 7l-5 5 5 5"/>',
  chev: '<path d="M9.5 6l6 6-6 6"/>',
  chevDown: '<path d="M6 9.5l6 6 6-6"/>',
  up: '<path d="M6.5 14.5 12 9l5.5 5.5"/>',
  down: '<path d="M6.5 9.5 12 15l5.5-5.5"/>',
  plus: '<path d="M12 6v12M6 12h12"/>',
  minus: '<path d="M6 12h12"/>',
  pin: '<path d="M12 15.5V21"/><path d="M8.5 3.5h7l-1 5.5 3 3V14h-11v-2l3-3z"/>',
  eye: '<path d="M2.5 12S6 5.8 12 5.8 21.5 12 21.5 12 18 18.2 12 18.2 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.7"/>',
  crown: '<path d="M4.2 17.2 3 7.8l5 4 4-6.3 4 6.3 5-4-1.2 9.4z"/><path d="M4.5 20.2h15"/>',
  star: '<path d="M12 3.6l2.6 5.3 5.8.9-4.2 4.1 1 5.8L12 17l-5.2 2.7 1-5.8-4.2-4.1 5.8-.9z"/>',
  grave: '<path d="M12 3v18M7.5 8h9"/>',
  fire: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.4-5.4 3.6-8.3.6 1.7 1.6 2.7 2.6 3.1-.1-2.7 1-5.1 3-6.6-.2 2.7 1 4.6 2.4 6.4 1 1.4 1.4 2.8 1.4 4.6C18.5 18.4 15.9 21 12 21z"/><path d="M12 21c-1.6 0-2.7-1.1-2.7-2.6 0-1.6 1.2-2.5 1.9-3.9.5 1.1 1.2 1.6 1.9 1.8.1-.9.5-1.6 1-2.1.4 1 1.3 1.9 1.3 3.4 0 2-1.6 3.4-3.4 3.4z"/>',
  granary: '<path d="M4 11.5 12 5l8 6.5"/><path d="M5.5 10.5v6.5h13v-6.5"/><path d="M10.5 17v-3.5h3V17"/><path d="M7 17v3M12 17v3M17 17v3M5.5 20h2.5M10.8 20h2.5M15.8 20h2.5"/>',
  firepost: '<path d="M7 21V5M7 5h6"/><path d="M11 5v1.5"/><path d="M9 11.5c0-1.8.9-3 2-3s2 1.2 2 3v.5H9z"/><path d="M10.6 12.6a.5.5 0 0 0 .8 0"/><path d="M15.5 21l1.2-8h2.6l1.2 8M16 17.5h3.8"/>',
  heart: '<path d="M12 19.5s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 7.6a3.9 3.9 0 0 1 7 2.3c0 5.2-7 9.6-7 9.6z"/>',
  baby: '<circle cx="12" cy="8" r="3.2"/><path d="M6.5 20c0-4 2.4-6.6 5.5-6.6s5.5 2.6 5.5 6.6z"/><path d="M10.6 7.9h.1M13.3 7.9h.1"/>',
  sick: '<path d="M12 3.5c2.8 3.6 5 6.6 5 9.6a5 5 0 0 1-10 0c0-3 2.2-6 5-9.6z"/><path d="M10 13.5h4M12 11.5v4"/>',
  cold: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="M10 4.6 12 6l2-1.4M10 19.4 12 18l2 1.4"/>',
  report: '<path d="M7 3h7.5L19 7.5V21H7z"/><path d="M14.5 3v4.5H19"/><path d="M10 12h6M10 15.5h6M10 9h2"/>',
  family: '<path d="M12 3.2l7 2.8v5.2c0 4.8-3 8.3-7 9.8-4-1.5-7-5-7-9.8V6z"/><path d="M12 3.2v17.8M5 11.5h14"/>',
  work: '<path d="M12 3v10.5"/><path d="M9 13.5h6v3.5a3 3 0 0 1-6 0z"/><path d="M10 3h4"/>',
  laws: '<path d="M6 3h9l3.5 3.5V21H6z"/><path d="M9 8.5h6M9 12h6M9 15.5h3"/><circle cx="15.3" cy="17.2" r="1.7"/>',
  east: '<path d="M12 21.5V2.5"/><path d="M12 4.5h6.5l2.2 2.6-2.2 2.6H12"/><path d="M12 12H5.5l-2.2 2.6 2.2 2.6H12"/>',
  quill: '<path d="M19.8 4.2C13.6 4.8 9.1 9 7.6 16.3"/><path d="M19.8 4.2c-.4 5.5-3.8 9.6-9.4 11.4"/><path d="M7.6 16.3 5 21"/><path d="M11.8 10.6l-1.4 5"/>',
  ear: '<path d="M8 4.5h8M9 4.5v3l-3.5 6.8a3.5 3.5 0 0 0 3.1 5.2h6.8a3.5 3.5 0 0 0 3.1-5.2L15 7.5v-3"/>',
  // ---- buildings
  house: '<path d="M3.8 11 12 4.4l8.2 6.6"/><path d="M6 9.4V20h12V9.4"/><path d="M10 20v-5h4v5"/>',
  field: '<path d="M2.5 19.5h19"/><path d="M3.5 19.5 7.4 6M9 19.5l1-13.5M15 19.5l-1-13.5M20.5 19.5 16.6 6"/><path d="M6 6h12"/>',
  mill: '<path d="M9 21l1.4-9.6h3.2L15 21"/><circle cx="12" cy="9" r="1.1"/><path d="M11.2 8.2 5.5 2.6M12.8 8.2l5.7-5.6M11.2 9.8 6 15M12.8 9.8 18 15"/><path d="M5.5 2.6 3.8 4.4l3.6 3.4M18.5 2.6l1.7 1.8-3.6 3.4"/>',
  bakehouse: '<path d="M2.8 19.8h18.4"/><path d="M4.8 19.8v-4.2a7.2 7.2 0 0 1 14.4 0v4.2"/><path d="M9.4 19.8v-2.6a2.6 2.6 0 0 1 5.2 0v2.6"/><path d="M16.8 7.2c-1-1.1-.3-2.3.3-3.4"/>',
  storehouse: '<path d="M3 10.2 12 5l9 5.2V20H3z"/><path d="M8 20v-6.2h8V20M8 13.8l8 6.2M16 13.8l-8 6.2"/>',
  woodcutter: '<path d="M5.8 20.2 15.2 6"/><path d="M13.4 4.2c2.6-1.3 5.6-.2 6.8 2.3l-4.6 3.1z"/>',
  diggings: '<path d="M2.8 20c2-3.1 5.1-4.6 9.2-4.6s7.2 1.5 9.2 4.6"/><path d="M13.8 15.5 16.6 4"/><path d="M14.6 3.4l4 1.1"/>',
  bloomery: '<path d="M6.8 21l1.6-11.6h7.2L17.2 21z"/><path d="M9.6 9.4 10 4h4l.4 5.4"/><path d="M10.5 21v-3.6h3V21"/><path d="M12 2.8V1.6"/>',
  smithy: '<path d="M3 7.2h13.2c.4 1.9 2 2.9 5 2.9-1 1.5-3 2.1-5.5 2.1H9.2C7 12.2 4.8 10.6 3 7.2z"/><path d="M9.5 12.2v4M14.5 12.2v4M7 16.2h10V20H7z"/>',
  silvermine: '<path d="M3 20.5h18"/><path d="M5.5 20.5V9h13v11.5"/><path d="M3.8 9h16.4"/><path d="M9 20.5v-7.2h6v7.2"/>',
  well: '<path d="M5 11.2h14"/><path d="M6.2 11.2V19.5h11.6v-8.3"/><path d="M7.2 11.2V5.2h9.6v6"/><path d="M5 5.2h14"/><path d="M12 5.2v3.2"/><path d="M10.6 8.4h2.8v2h-2.8z"/>',
  cemetery: '<path d="M3.5 20.5h17"/><path d="M6.5 20.5v-7.5a3.2 3.2 0 0 1 6.4 0v7.5"/><path d="M17 20.5V8.5M14.4 11.2h5.2"/>',
  healer: '<path d="M4 11h16c0 4.6-3.6 8.2-8 8.2S4 15.6 4 11z"/><path d="M9.2 19.2l-.9 1.8h7.4l-.9-1.8"/><path d="M13 11l5-7"/>',
  shrine: '<path d="M6.8 9.2 12 5l5.2 4.2"/><path d="M8.4 9.2v6h7.2v-6"/><path d="M12 15.2v5.6M9 20.8h6"/><path d="M12 10.4v3"/>',
  chapel: '<path d="M3 21v-8.6l5-4 5 4V21z"/><path d="M13 21h8v-8.6l-4-3.4-4 3.4"/><path d="M8 8.4V3.4M6.4 5h3.2"/><path d="M7 21v-4h2v4"/>',
  quarry: '<path d="M3 20h18M4 20v-5h5v-4h5v-4h6v13"/><path d="M9 15h5M14 11h6"/>',
  barracks: '<path d="M3 20V10l9-5 9 5v10z"/><circle cx="9" cy="14.5" r="2.2"/><circle cx="15" cy="14.5" r="2.2"/><path d="M12 20v-3"/>',
  palisade: '<path d="M4 21V8l1.5-2L7 8v13M10.5 21V6l1.5-2 1.5 2v15M17 21V8l1.5-2L20 8v13"/><path d="M3 12h18M3 17h18"/>',
  watchtower: '<path d="M8 21l1.5-12h5L16 21"/><path d="M6.5 9h11M7 9V6.5h10V9"/><path d="M6 6.5 12 3l6 3.5"/><path d="M9 15h6"/>',
  drillyard: '<circle cx="11" cy="13" r="7.5"/><circle cx="11" cy="13" r="4"/><circle cx="11" cy="13" r="0.8"/><path d="M11 13 20.5 3.5M17.5 3.5h3v3"/>',
  market: '<path d="M3.5 9.5 5 4.5h14l1.5 5"/><path d="M3.5 9.5c0 1.4 1.1 2.2 2.4 2.2s2.4-.8 2.4-2.2c0 1.4 1.2 2.2 2.4 2.2h.6c1.2 0 2.4-.8 2.4-2.2 0 1.4 1.1 2.2 2.4 2.2s2.4-.8 2.4-2.2"/><path d="M5.5 12v8.5M18.5 12v8.5M4 20.5h16M8.5 4.5 8 9.5M12 4.5v5M15.5 4.5l.5 5"/><path d="M8 16.5h8"/>',
  brewhouse: '<path d="M4 20.5V10l8-5.5 8 5.5v10.5"/><path d="M2.5 11 12 4.5l9.5 6.5"/><ellipse cx="12" cy="15.5" rx="3.2" ry="1.4"/><path d="M8.8 15.5v3.2c0 .8 1.4 1.4 3.2 1.4s3.2-.6 3.2-1.4v-3.2"/>',
  tavern: '<path d="M6 8.5h9v11.2a1.3 1.3 0 0 1-1.3 1.3H7.3A1.3 1.3 0 0 1 6 19.7z"/><path d="M15 11h1.7a2.3 2.3 0 0 1 2.3 2.3v1.4a2.3 2.3 0 0 1-2.3 2.3H15"/><path d="M6 8.5c0-2.2 1.3-3.6 3-3.6.7-1.2 1.8-1.9 3-1.9 2 0 3.3 1.5 3 4.1"/><path d="M9 12v6M12 12v6"/>',
    green: '<path d="M12 21V3.5"/><path d="M12 3.8 6.2 12M12 3.8l5.8 8.2M12 3.8 9.2 15M12 3.8 14.8 15"/><path d="M8 21h8"/>',
  camp: '<path d="M2.5 19.5h19"/><path d="M4.4 19.5 12 6.4l7.6 13.1"/><path d="M12 6.4 10.4 3.6M12 6.4l1.6-2.8"/><path d="M9.6 19.5 12 15l2.4 4.5"/>',
  zone: '<path d="M4 7V4h3M10 4h4M17 4h3v3M20 10v4M20 17v3h-3M14 20h-4M7 20H4v-3M4 14v-4"/><path d="M9 16v-3.6l3-2.6 3 2.6V16z"/>',
  demolish: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/><path d="M10.5 10.5v6M13.5 10.5v6"/>',
};

/** An inline SVG icon. `cls` adds classes (e.g. 'lg'). */
export function icon(name: string, cls = ''): string {
  const d = P[name] ?? P.box;
  return `<svg class="ic${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
}

/** The icon drawn for a building kind. */
export const kindIcon = (k: Kind, cls = '') => icon(P[k] ? k : 'house', cls);

/** Sim-written text uses ◎ for silver and ✦ for influence: draw them with the game's icons. */
export function glyphs(html: string): string {
  return html.replace(/◎/g, icon('silver', 'g')).replace(/✦/g, icon('influence', 'g'));
}

/** The title screen picture: a town on its hill, drawn in the same line. */
export const TITLE_ART = `<svg class="titleart" viewBox="0 0 360 110" aria-hidden="true">
  <path d="M0 96c40-6 70-14 112-14 46 0 74 10 118 10 46 0 78-12 130-8"/>
  <path d="M40 92V74l14-11 14 11v18M48 92v-9h12v9"/>
  <path d="M84 88V64l18-14 18 14v24M98 88V76h8v12"/>
  <path d="M132 86V58l14-11 14 11v28"/>
  <path d="M160 86V44l12-10 12 10v42M172 34V16M165 22h14M168 86v-12h8v12"/>
  <path d="M184 86V60l20-15 20 15v26M196 86V72h8v14"/>
  <path d="M244 90l4-30h8l4 30"/><circle cx="252" cy="54" r="2.4"/>
  <path d="M250 52 232 36M254 52l18-16M250 56l-16 16M254 56l16 16"/>
  <path d="M290 92l10-22 10 22M300 70V92"/><path d="M320 94l8-18 8 18M328 76v18"/>
  <path d="M12 96l7-16 7 16M19 80v16"/>
</svg>`;
