// Desire paths (PATHS TEAM owns this file). Where people walk, the grass wears into a path and then a road;
// building across a path reroutes people, so the old path fades and a new one forms.
//
// Wear (grid.wear) is metres walked across a 1 m cell. It decays exponentially as grass grows back: fast in
// spring and summer, slower in autumn, not at all in winter. Busy cells settle where traffic and regrowth
// balance, so a cell's wear says how busy it has been lately. Levels (grid.trail) use hysteresis so a road
// doesn't flicker: a cell becomes a trodden path at PATH_ON and stops at PATH_OFF; a road at ROAD_ON, back at ROAD_OFF.
// A* prefers paths and roads, which reinforces them. Wear is capped (WMAX) so an old road fades in a year or so.
import type { Sim } from './sim';
import type { Villager } from './types';
import { N } from './grid';

/** Wear thresholds, in metres walked (see the header). */
export const WEAR = {
  PATH_ON: 15, PATH_OFF: 8, // playtest: paths should show sooner
  ROAD_ON: 80, ROAD_OFF: 42,
  WMAX: 300,
  /** Regrowth time constant (game seconds) by season: spring, summer, autumn, winter (0 = none). */
  TAU: [900, 900, 1800, 0], // playtest: paths should fade slower
  /** Packed road earth regrows this many times slower than a trodden path, so a road outlasts a quiet season. */
  ROAD_SLOW: 3,
};

/** Byte encoding of a cell (WearMsg data and the save): 0..127 grass or path, wear 0..ROAD_ON; 128..255 road, wear ROAD_OFF..WMAX. */
export const ROAD_BYTE = 128;
export const PATH_ON_BYTE = Math.round((127 * WEAR.PATH_ON) / WEAR.ROAD_ON);
export const PATH_OFF_BYTE = Math.round((127 * WEAR.PATH_OFF) / WEAR.ROAD_ON);

const SCAN_SECS = 1; // game seconds between decay/level passes
const POST_MS = 2500; // real time between wear posts (if anything changed)
const POST_SOON_MS = 400; // ... or sooner when a building went over a path

interface PathState { acc: number; lastPost: number; posted: Uint8Array | null; force: boolean }
const states = new WeakMap<Sim, PathState>();
function st(sim: Sim): PathState {
  let p = states.get(sim);
  if (!p) { p = { acc: 0, lastPost: -1e9, posted: null, force: true }; states.set(sim, p); }
  return p;
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function pathsNewGame(sim: Sim) {
  sim.s.wear = '';
  sim.grid.wear.fill(0);
  sim.grid.trail.fill(0);
  const p = st(sim);
  p.acc = 0; p.posted = null; p.force = true;
  post(sim, p); // clear any paths left on screen from the last game
}

export function pathsLoad(sim: Sim) {
  const g = sim.grid;
  g.wear.fill(0); g.trail.fill(0);
  const w = sim.s.wear ?? '';
  const raw = w.startsWith(RLE) ? fromBase64(w.slice(RLE.length)) : w ? fromBase64(w) : null;
  const bytes = raw && w.startsWith(RLE) ? unrle(raw) : raw;
  if (bytes && bytes.length === N * N) {
    for (let k = 0; k < N * N; k++) {
      const b = bytes[k];
      const wk = decode(b);
      g.wear[k] = wk;
      g.trail[k] = b >= ROAD_BYTE ? 2 : wk >= (WEAR.PATH_ON + WEAR.PATH_OFF) / 2 ? 1 : 0;
    }
  }
  const p = st(sim);
  p.acc = 0; p.posted = null; p.force = true;
  post(sim, p);
}

/** Called whenever a walking villager moves (old and new position). O(1): wear the cell they're now in (and a little either side). */
export function pathsStep(sim: Sim, v: Villager, x0: number, z0: number) {
  const dx = v.x - x0, dz = v.z - z0;
  const d = Math.abs(dx) + Math.abs(dz) - 0.586 * Math.min(Math.abs(dx), Math.abs(dz)); // ≈ hypot, cheaper
  if (d <= 0) return;
  // Trips between places make paths; shuffling about one spot (milling at the camp, pacing at work) barely does,
  // or every gathering place would wear into a bare patch.
  const trip = v.path.length >= 10;
  const f = trip ? 1 : 0.2;
  const g = sim.grid;
  const k = g.cell(v.z) * N + g.cell(v.x);
  // A person is wider than a line and never walks quite the same line twice: the cell gets the full wear and
  // its four neighbours a share, so parallel tracks merge into one path instead of a braid of thin ones.
  wearCell(g, k, d * f);
  const side = d * f * SIDE;
  wearCell(g, k - 1, side); wearCell(g, k + 1, side); wearCell(g, k - N, side); wearCell(g, k + N, side);
}
const SIDE = 0.25;
function wearCell(g: Sim['grid'], k: number, d: number) {
  if (k < 0 || k >= N * N || g.block[k] || g.field[k] || g.road[k] || (g.water[k] && g.water[k] !== 4)) return; // no path is worn across the river (but along its bank, yes)
  const w = g.wear[k] + d;
  g.wear[k] = w > WEAR.WMAX ? WEAR.WMAX : w;
}

/** Called every sim tick: decay, levels (with hysteresis), clearing under buildings, and posting a WearMsg now and then. */
export function pathsTick(sim: Sim, dt: number) {
  const p = st(sim);
  p.acc += dt;
  if (p.acc >= SCAN_SECS) {
    scan(sim, p, p.acc);
    p.acc = 0;
  }
  const t = now();
  if (t - p.lastPost >= (p.force ? POST_SOON_MS : POST_MS)) post(sim, p);
}

/** Called before a save: encode the wear grid into s.wear (run-length coded, base64). */
export function pathsBeforeSave(sim: Sim) {
  sim.s.wear = RLE + toBase64(rle(encodeAll(sim)));
}

/** Counts for tests and the UI: cells that are trodden paths and worn roads. */
export function pathsCounts(sim: Sim) {
  let path = 0, road = 0;
  const tr = sim.grid.trail;
  for (let k = 0; k < N * N; k++) { if (tr[k] === 1) path++; else if (tr[k] === 2) road++; }
  return { path, road };
}

// ---------------------------------------------------------------- internals
function scan(sim: Sim, p: PathState, secs: number) {
  const g = sim.grid, wear = g.wear, trail = g.trail, block = g.block, field = g.field, road = g.road;
  const tau = WEAR.TAU[sim.s.season % 4];
  const f = tau > 0 ? Math.exp(-secs / tau) : 1;
  const fRoad = tau > 0 ? Math.exp(-secs / (tau * WEAR.ROAD_SLOW)) : 1;
  const { PATH_ON, PATH_OFF, ROAD_ON, ROAD_OFF } = WEAR;
  for (let k = 0; k < N * N; k++) {
    let w = wear[k];
    if (w === 0) continue;
    if (block[k] || field[k] || road[k]) {
      // Built over (or laid as a road): the path under it is gone at once.
      wear[k] = 0;
      if (trail[k]) { trail[k] = 0; p.force = true; }
      continue;
    }
    w *= trail[k] === 2 ? fRoad : f;
    if (w < 0.05) w = 0;
    wear[k] = w;
    const t = trail[k];
    if (t === 2) { if (w < ROAD_OFF) trail[k] = w >= PATH_OFF ? 1 : 0; }
    else if (w >= ROAD_ON) trail[k] = 2;
    else if (t === 1) { if (w < PATH_OFF) trail[k] = 0; }
    else if (w >= PATH_ON) trail[k] = 1;
  }
}

function encode(w: number, t: number) {
  if (t === 2) return ROAD_BYTE + Math.max(0, Math.min(127, Math.round((127 * (w - WEAR.ROAD_OFF)) / (WEAR.WMAX - WEAR.ROAD_OFF))));
  return Math.min(127, Math.round((127 * w) / WEAR.ROAD_ON));
}
function decode(b: number) {
  return b >= ROAD_BYTE ? WEAR.ROAD_OFF + ((b - ROAD_BYTE) / 127) * (WEAR.WMAX - WEAR.ROAD_OFF) : (b / 127) * WEAR.ROAD_ON;
}
function encodeAll(sim: Sim) {
  const g = sim.grid, out = new Uint8Array(N * N);
  for (let k = 0; k < N * N; k++) if (g.wear[k] > 0) out[k] = encode(g.wear[k], g.trail[k]);
  return out;
}

/** Post the wear grid if it looks different from the last one sent (coarse compare: paths fade slowly). */
function post(sim: Sim, p: PathState) {
  const data = encodeAll(sim);
  p.lastPost = now();
  const last = p.posted;
  if (last && !p.force) {
    let changed = false;
    for (let k = 0; k < N * N; k++) {
      const a = data[k], b = last[k];
      if (a !== b && ((a >> 3) !== (b >> 3) || (a >= ROAD_BYTE) !== (b >= ROAD_BYTE))) { changed = true; break; }
    }
    if (!changed) return;
  }
  p.force = false;
  p.posted = data.slice();
  sim.postWear(data);
}

/** Saves: most of the map is unworn, so runs of zeros are stored as 0, run length (1..255). */
const RLE = 'r1:';
function rle(b: Uint8Array) {
  const out: number[] = [];
  for (let i = 0; i < b.length;) {
    if (b[i]) { out.push(b[i++]); continue; }
    let r = 0;
    while (i < b.length && !b[i] && r < 255) { r++; i++; }
    out.push(0, r);
  }
  return Uint8Array.from(out);
}
function unrle(b: Uint8Array) {
  const out = new Uint8Array(N * N);
  let o = 0;
  for (let i = 0; i < b.length && o < out.length; i++) {
    if (b[i]) out[o++] = b[i];
    else o += b[++i] ?? 0;
  }
  return out;
}

function toBase64(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x2000) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x2000)));
  return btoa(s);
}
function fromBase64(b64: string) {
  try {
    const s = atob(b64), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  } catch { return null; }
}
