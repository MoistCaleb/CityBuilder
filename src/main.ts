// Main thread: draws the town, handles touch input and the UI. The simulation runs in a worker.
import * as THREE from 'three';
import { DAY_SECS, DEFS, MAP_HALF, SEASON_SECS, START_BUILDINGS, START_ROADS, footprint, sunT } from './sim/data';
import { segDist } from './sim/grid';
import type { FromSim, Kind, ToSim, UIState } from './sim/types';
import { createWorld } from './render/world';
import { TownView } from './render/town';
import { UI } from './ui/ui';

const SAVE_KEY = 'citybuilder-proto-5';
const canvas = document.getElementById('scene') as HTMLCanvasElement;

// Keep trees off the starting buildings and roads.
const avoid = (x: number, z: number) =>
  START_BUILDINGS.some((b) => { const [w, d] = footprint(b.kind, b.rot); return Math.abs(x - b.x) < w / 2 + 2 && Math.abs(z - b.z) < d / 2 + 2; }) ||
  START_ROADS.some((r) => { for (let i = 0; i + 3 < r.length; i += 2) if (segDist(x, z, r[i], r[i + 1], r[i + 2], r[i + 3]) < 3) return true; return false; });
const world = createWorld(canvas, avoid);
const town = new TownView(world.scene, (b) => { const [w, d] = footprint(b.kind, b.rot); world.clearTrees(b.x, b.z, w, d); });

const worker = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
const send = (m: ToSim) => worker.postMessage(m);

let state: UIState | null = null;
let simT = 0, simTAt = 0;
let speed = 1;
let cardOpen = false;

// ------------------------------------------------------------------ input modes
type Mode = { kind: 'none' } | { kind: 'place'; what: Kind; rot: number; x: number; z: number; ok: boolean } | { kind: 'road'; pts: number[] | null };
let mode: Mode = { kind: 'none' };

const ui = new UI({
  speed: (v) => { speed = v; send({ type: 'speed', value: v }); },
  skip: () => send({ type: 'skip', on: !state?.skipping }),
  build: (k) => {
    if (k === 'road') { mode = { kind: 'road', pts: null }; world.controls.enabled = false; ui.setMode('road'); }
    else { mode = { kind: 'place', what: k, rot: 0, x: 0, z: 0, ok: false }; ui.setMode('place', `${DEFS[k].label}: move the map to position it.`); }
    closeInfo();
  },
  decide: (card, option) => {
    send({ type: 'decide', card, option });
    if (card === 'end' && option === 'new') localStorage.removeItem(SAVE_KEY);
  },
  quota: (id, delta) => send({ type: 'quota', id, delta }),
  sendBread: () => send({ type: 'sendBread' }),
  follow: (id) => { ui.following = id; ui.render(); },
  closeInfo: () => closeInfo(),
  placeConfirm: () => {
    if (mode.kind !== 'place') return;
    if (!mode.ok) { ui.toast("Can't build there."); return; }
    send({ type: 'place', kind: mode.what, x: mode.x, z: mode.z, rot: mode.rot });
    endMode();
  },
  placeRotate: () => { if (mode.kind === 'place') mode.rot = (mode.rot + 1) % 4; },
  modeCancel: () => endMode(),
  roadUndo: () => send({ type: 'undoRoad' }),
  newGame: () => { localStorage.removeItem(SAVE_KEY); startGame(null); },
  continueGame: () => startGame(localStorage.getItem(SAVE_KEY)),
  pin: (id) => send({ type: 'pin', id }),
  policy: (key, value) => send({ type: 'policy', key, value }),
  gov: (act) => send({ type: 'gov', act }),
  jobOrder: (order) => send({ type: 'jobOrder', order }),
  trade: (good, qty) => send({ type: 'trade', good, qty }),
  selected: (id) => { town.selected = id; },
  look: (id) => {
    const b = state?.buildings.find((x) => x.id === id);
    if (!b) return;
    const dx = b.x - world.controls.target.x, dz = b.z - world.controls.target.z;
    world.controls.target.x += dx; world.controls.target.z += dz;
    world.camera.position.x += dx; world.camera.position.z += dz;
    town.selected = null; ui.following = null; ui.selectBuilding(id);
  },
});

function endMode() {
  mode = { kind: 'none' };
  world.controls.enabled = true;
  town.showGhost(null);
  town.showRoadPreview(null);
  ui.setMode('none');
}
function closeInfo() {
  ui.following = null;
  town.selected = null;
  ui.selectVillager(null);
}

function startGame(save: string | null) {
  ui.hideTitle();
  send({ type: 'start', save: save ? (JSON.parse(save) as { data: string }).data : null });
  send({ type: 'speed', value: speed });
}

// ------------------------------------------------------------------ worker messages
worker.onmessage = (e: MessageEvent<FromSim>) => {
  const m = e.data;
  switch (m.type) {
    case 'frame':
      simT = m.t; simTAt = performance.now();
      town.onFrame(m.ids, m.pos);
      break;
    case 'state':
      state = m.state;
      speed = state.speed;
      town.setFamilies(state.families);
      town.setVillagerFamilies(state.villagers);
      town.syncBuildings(state.buildings, state.families, state.t);
      town.syncRoads(state.roads);
      ui.render(state);
      break;
    case 'card':
      cardOpen = !!m.card;
      ui.showCard(m.card);
      break;
    case 'save':
      try { localStorage.setItem(SAVE_KEY, JSON.stringify({ data: m.data, label: m.label })); } catch { /* storage full */ }
      break;
    case 'toast':
      ui.toast(m.text);
      break;
  }
};

// ------------------------------------------------------------------ picking & drawing
const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundAt(cx: number, cy: number): THREE.Vector3 | null {
  const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, world.camera);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(groundPlane, p) ? p : null;
}

let down: { x: number; y: number; t: number; id: number } | null = null;
let pointers = 0;
canvas.addEventListener('pointerdown', (e) => {
  pointers++;
  down = pointers === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  if (mode.kind === 'road' && pointers === 1) {
    const p = groundAt(e.clientX, e.clientY);
    if (p) mode.pts = [p.x, p.z];
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (mode.kind === 'road' && mode.pts && pointers === 1) {
    const p = groundAt(e.clientX, e.clientY);
    if (!p) return;
    const n = mode.pts.length;
    if (Math.hypot(p.x - mode.pts[n - 2], p.z - mode.pts[n - 1]) >= 1.5) {
      mode.pts.push(clampMap(p.x), clampMap(p.z));
      town.showRoadPreview(mode.pts);
    }
  }
});
const endPointer = (e: PointerEvent) => {
  pointers = Math.max(0, pointers - 1);
  if (mode.kind === 'road' && mode.pts) {
    if (mode.pts.length >= 4) send({ type: 'road', pts: simplify(mode.pts) });
    mode.pts = null;
    town.showRoadPreview(null);
  }
  if (down && down.id === e.pointerId && mode.kind === 'none') {
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (moved < 10 && performance.now() - down.t < 450) pick(e.clientX, e.clientY);
  }
  down = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

function pick(cx: number, cy: number) {
  if (!state) return;
  // Villagers first: nearest on screen within a finger's width.
  let best: number | null = null, bd = 30;
  const v3 = new THREE.Vector3();
  for (const [id, p] of town.positions) {
    if (p.y < -1) continue;
    v3.set(p.x, 1, p.z).project(world.camera);
    const sx = (v3.x + 1) / 2 * window.innerWidth, sy = (1 - v3.y) / 2 * window.innerHeight;
    const d = Math.hypot(sx - cx, sy - cy);
    if (d < bd) { bd = d; best = id; }
  }
  if (best != null) { town.selected = best; ui.following = null; ui.selectVillager(best); return; }
  const g = groundAt(cx, cy);
  if (g) {
    const b = state.buildings.find((b) => { const [w, d] = footprint(b.kind, b.rot); return Math.abs(g.x - b.x) < w / 2 + 0.5 && Math.abs(g.z - b.z) < d / 2 + 0.5; });
    if (b) { town.selected = null; ui.following = null; ui.selectBuilding(b.id); return; }
  }
  closeInfo();
}

function clampMap(v: number) { return Math.max(-MAP_HALF + 2, Math.min(MAP_HALF - 2, v)); }
function simplify(pts: number[]) {
  const out = [pts[0], pts[1]];
  for (let i = 2; i + 1 < pts.length; i += 2) {
    const n = out.length;
    if (Math.hypot(pts[i] - out[n - 2], pts[i + 1] - out[n - 1]) >= 3 || i + 2 >= pts.length) out.push(pts[i], pts[i + 1]);
  }
  return out;
}

function placementOk(kind: Kind, x: number, z: number, rot: number) {
  if (!state) return false;
  const [w, d] = footprint(kind, rot);
  if (Math.abs(x) + w / 2 > MAP_HALF - 2 || Math.abs(z) + d / 2 > MAP_HALF - 2) return false;
  if (state.stock.wood < DEFS[kind].cost) return false;
  return !state.buildings.some((b) => {
    const [bw, bd] = footprint(b.kind, b.rot);
    return Math.abs(b.x - x) < (bw + w) / 2 && Math.abs(b.z - z) < (bd + d) / 2;
  });
}

// ------------------------------------------------------------------ loop
window.addEventListener('resize', world.resize);
window.visualViewport?.addEventListener('resize', world.resize);
world.resize();

function frame(now: number) {
  const rate = state?.skipping ? 60 : speed;
  const running = !cardOpen && rate > 0;
  const t = simT + (running ? Math.min(0.1, (now - simTAt) / 1000) * rate : 0);
  // While skipping ahead a day passes every second: hold the light at midday instead of strobing.
  world.update(t, t / SEASON_SECS, state?.skipping ? 0.5 : sunT((t % DAY_SECS) / DAY_SECS));
  world.controls.update();
  town.updateVillagers(now);
  if (state) town.syncBuildings(state.buildings, state.families, t);

  if (ui.following != null) {
    const p = town.positions.get(ui.following);
    if (p && p.y > -1) {
      const dx = (p.x - world.controls.target.x) * 0.08, dz = (p.z - world.controls.target.z) * 0.08;
      world.controls.target.x += dx; world.controls.target.z += dz;
      world.camera.position.x += dx; world.camera.position.z += dz;
    }
  }
  if (mode.kind === 'place') {
    const g = groundAt(window.innerWidth / 2, window.innerHeight / 2);
    if (g) {
      const [w, d] = footprint(mode.what, mode.rot);
      mode.x = Math.round(g.x - w / 2) + w / 2;
      mode.z = Math.round(g.z - d / 2) + d / 2;
      mode.ok = placementOk(mode.what, mode.x, mode.z, mode.rot);
      town.showGhost(mode.what, mode.x, mode.z, mode.rot, mode.ok);
    }
  }
  world.renderer.render(world.scene, world.camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ start
const saved = localStorage.getItem(SAVE_KEY);
ui.title(saved ? (JSON.parse(saved) as { label: string }).label : null);

// Test hook: lets automated playtests find villagers on screen.
if (location.hash === '#debug') Object.assign(window, { __dbg: { town, world, ui, send } });
