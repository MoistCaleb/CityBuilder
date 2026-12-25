// Main thread: draws the town, handles touch input and the UI. The simulation runs in a worker.
import { askPersist, backUp, backupSave, exportSave, mainSave, pickSaveFile, restoreBackup, SAVE_KEY, writeSave } from './ui/saves';
import { Stands } from './render/stands';
import { MINE_ORE, ORE_MIN, oreWord, siteOre } from './sim/geology';
import { Bubbles } from './ui/bubbles';
import { CheckIn } from './ui/checkin';
import * as THREE from 'three';
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/im-fell-english/latin-400-italic.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-500.css';
import '@fontsource/alegreya-sans/latin-700.css';
import { DAY_SECS, DEFS, MAP_HALF, SEASON_SECS, START_ROADS, ROT_STEP, feetOverlap, footprint, insideFoot, isQuarter, snapRot, sunT, toLocalAt, toWorldAt } from './sim/data';
import { segDist } from './sim/grid';
import { footOnWater } from './sim/terrain';
import type { FromSim, Kind, ToSim, UIState } from './sim/types';
import { createWorld } from './render/world';
import { TownView } from './render/town';
import { ZonesView, type ZoneRect } from './render/zones';
import { UI } from './ui/ui';
import { LayersView } from './render/layers';
import { LayersControl } from './ui/layers';
import { BattleView } from './ui/battle';
import { ringAt, ringLength } from './sim/walls';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
// Home Screen app: the status pill floats over the top-right corner, so the UI keeps clear of it (?pill forces it for testing).
const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches || location.search.includes('pill');
document.documentElement.classList.toggle('standalone', standalone);

// Keep trees off the road east (buildings clear their own ground as they appear).
const avoid = (x: number, z: number) =>
  START_ROADS.slice(0, 1).some((r) => { for (let i = 0; i + 3 < r.length; i += 2) if (segDist(x, z, r[i], r[i + 1], r[i + 2], r[i + 3]) < 3) return true; return false; });
const world = createWorld(canvas, avoid);
const stands = new Stands(world.veg);
world.scene.add(stands.group);
const town = new TownView(world.scene, (b) => {
  if (b.kind === 'palisade' && b.ring) { const L = ringLength(b.ring); for (let d = 0; d < L; d += 1.5) { const [x, z] = ringAt(b.ring, d); world.clearTrees(x, z, 3, 3); } return; } // the line of stakes
  const [w, d] = footprint(b.kind, b.rot); world.clearTrees(b.x, b.z, w, d);
});
const zones = new ZonesView(world.scene);
const layers = new LayersView(world.scene);
const battle = new BattleView((act, id, v) => send({ type: 'war', act: act as 'fight', id, v }));
town.army.onCamp = (x, z) => world.clearTrees(x, z, 22, 22);
const layersUi = new LayersControl((id) => { layers.layer = id === 'zones' ? null : id; });
const TOUCHES = { ...world.controls.touches }, MOUSE = { ...world.controls.mouseButtons };

const worker = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
const send = (m: ToSim) => worker.postMessage(m);

let state: UIState | null = null;
let simT = 0, simTAt = 0;
let speed = 1;
let cardOpen = false;
const checkin = new CheckIn();
const bubbles = new Bubbles(document.body, town.positions, (id) => { town.selected = id; ui.following = null; ui.selectVillager(id); });

// ------------------------------------------------------------------ input modes
/** Zone tool drag: drawing a new rectangle or a corner (from a fixed anchor), or moving it. */
type ZoneDrag = { kind: 'anchor'; ax: number; az: number } | { kind: 'move'; ox: number; oz: number };
type Mode = { kind: 'none' }
  | { kind: 'place'; what: Kind; rot: number; x: number; z: number; ok: boolean }
  | { kind: 'zone'; rot: number; draft: ZoneRect | null; drag: ZoneDrag | null };
let mode: Mode = { kind: 'none' };
const ZONE_MIN = 6, ZONE_MAX = 60;

const ui = new UI({
  speed: (v) => { speed = v; send({ type: 'speed', value: v }); },
  skip: () => send({ type: 'skip', on: !state?.skipping }),
  stoneWalls: () => { closeInfo(); send({ type: 'palisade', stone: true }); },
  freeFamily: (id) => send({ type: 'freeFamily', id }),
  build: (k) => {
    closeInfo();
    if (k === 'palisade') { send({ type: 'palisade' }); return; } // the town plans the ring itself
    if (mode.kind === 'zone') endMode();
    mode = { kind: 'place', what: k, rot: 0, x: 0, z: 0, ok: false };
    ui.setMode('place', { what: k });
  },
  zone: () => startZone(),
  unzone: (id) => send({ type: 'unzone', id }),
  decide: (card, option) => {
    send({ type: 'decide', card, option });
    if (card === 'end' && option === 'new') { backUp(); localStorage.removeItem(SAVE_KEY); }
  },
  quota: (id, delta) => send({ type: 'quota', id, delta }),
  sendBread: () => send({ type: 'sendBread' }),
  envoy: (town, aim, who) => send({ type: 'envoy', town, aim, who }),
  declare: (town) => send({ type: 'war', act: 'declare', town }),
  warAct: (act) => send({ type: 'war', act }),
  follow: (id) => { ui.following = id; ui.render(); },
  closeInfo: () => closeInfo(),
  placeConfirm: () => {
    if (mode.kind === 'zone') {
      const r = mode.draft;
      if (!r || !zoneOk(r)) { ui.toast(`Mark at least ${ZONE_MIN} × ${ZONE_MIN} m of open land.`); return; }
      send({ type: 'zone', x: r.x, z: r.z, w: r.w, d: r.d, rot: r.rot });
      endMode();
      return;
    }
    if (mode.kind !== 'place') return;
    if (!mode.ok) { ui.toast(state && state.stock.wood < DEFS[mode.what].cost ? 'Not enough wood.' : "Can't build there: something is in the way."); return; }
    send({ type: 'place', kind: mode.what, x: mode.x, z: mode.z, rot: mode.rot });
    endMode();
  },
  placeRotate: (dir) => {
    if (mode.kind === 'place') { mode.rot = snapRot(mode.rot + dir * ROT_STEP); ui.setRotLabel(Math.round(mode.rot * 90) % 360); }
    else if (mode.kind === 'zone') {
      mode.rot = snapRot(mode.rot + dir * ROT_STEP);
      if (mode.draft) mode.draft.rot = mode.rot;
      ui.setRotLabel(Math.round(mode.rot * 90) % 360);
      showDraft();
    }
  },
  modeCancel: () => { if (!state?.settling) endMode(); },
  toTitle: () => { send({ type: 'saveNow' }); setTimeout(() => location.reload(), 400); },
  newGame: () => { backUp(); localStorage.removeItem(SAVE_KEY); startGame(null); }, // the old town stays in the backup slot
  restoreBackup: () => { restoreBackup(); showTitle(); ui.toast('The backup is now the town to continue. The other is kept as the backup.'); },
  loadFile: async () => {
    const r = await pickSaveFile();
    if (typeof r === 'string') { if (r) ui.toast(r); return; }
    backUp(); writeSave(r); ui.toast(`Loaded ${r.label}. The town you had is kept as the backup.`); showTitle();
  },
  saveFile: async () => { send({ type: 'saveNow' }); await new Promise((ok) => setTimeout(ok, 300)); const msg = await exportSave(); if (msg) ui.toast(msg); },
  continueGame: () => startGame(localStorage.getItem(SAVE_KEY)),
  pin: (id) => send({ type: 'pin', id }),
  policy: (key, value) => send({ type: 'policy', key, value }),
  gov: (act) => send({ type: 'gov', act }),
  jobOrder: (order) => send({ type: 'jobOrder', order }),
  keepOne: (job, on) => send({ type: 'keepOne', job, on }),
  trade: (good, qty) => send({ type: 'trade', good, qty }),
  selected: (id) => { town.selected = id; },
  demolish: (id) => send({ type: 'demolish', id }),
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
  world.controls.touches = { ...TOUCHES };
  world.controls.mouseButtons = { ...MOUSE };
  town.showGhost(null);
  layers.ghost(null);
  zones.setDraft(null);
  ui.setMode('none');
}
function closeInfo() {
  ui.following = null;
  town.selected = null;
  zones.selected = null;
  if (state) zones.sync(state.zones, state.housing);
  ui.selectVillager(null);
}

/** The zone tool: one finger draws, resizes or moves the rectangle; two fingers still move the map. */
function startZone() {
  closeInfo();
  if (mode.kind !== 'none') endMode();
  const g = groundAt(canvas.clientWidth / 2, canvas.clientHeight / 2);
  const draft = g ? { x: Math.round(g.x), z: Math.round(g.z), w: 16, d: 12, rot: 0 } : null;
  mode = { kind: 'zone', rot: 0, draft, drag: null };
  world.controls.touches = { ONE: -1 as unknown as THREE.TOUCH, TWO: THREE.TOUCH.DOLLY_PAN };
  world.controls.mouseButtons = { ...MOUSE, LEFT: -1 as unknown as THREE.MOUSE };
  ui.setMode('zone');
  showDraft();
}
function zoneOk(r: ZoneRect) {
  if (r.w < ZONE_MIN || r.d < ZONE_MIN) return false;
  const a = (r.rot * Math.PI) / 2, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const hw = (r.w * c + r.d * s) / 2, hd = (r.w * s + r.d * c) / 2;
  return Math.abs(r.x) + hw < MAP_HALF - 2 && Math.abs(r.z) + hd < MAP_HALF - 2;
}
function showDraft() {
  if (mode.kind !== 'zone') return;
  const r = mode.draft, ok = !!r && zoneOk(r);
  zones.setDraft(r, ok);
  ui.setZoneDraft(r?.w ?? 0, r?.d ?? 0, ok, r && !ok ? (r.w < ZONE_MIN || r.d < ZONE_MIN ? 'Too small' : 'Too close to the edge of the map') : '');
}
/** A rectangle with one corner fixed at the anchor and the opposite corner at p, in the zone's turned frame. */
function rectFrom(ax: number, az: number, px: number, pz: number, rot: number): ZoneRect {
  const [lx, lz] = toLocalAt(ax, az, rot, px, pz);
  const w = Math.min(ZONE_MAX, Math.round(Math.abs(lx))), d = Math.min(ZONE_MAX, Math.round(Math.abs(lz)));
  const [x, z] = toWorldAt(ax, az, rot, (Math.sign(lx) || 1) * w / 2, (Math.sign(lz) || 1) * d / 2);
  return { x, z, w, d, rot };
}
function zoneDown(cx: number, cy: number) {
  if (mode.kind !== 'zone') return;
  const p = groundAt(cx, cy);
  if (!p) return;
  const r = mode.draft;
  if (r) {
    const [lx, lz] = toLocalAt(r.x, r.z, r.rot, p.x, p.z);
    const reach = Math.max(1.8, world.camera.position.distanceTo(world.controls.target) * 0.045); // about a finger's width
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      if (Math.hypot(lx - (sx * r.w) / 2, lz - (sz * r.d) / 2) < reach) {
        const [ax, az] = toWorldAt(r.x, r.z, r.rot, (-sx * r.w) / 2, (-sz * r.d) / 2);
        mode.drag = { kind: 'anchor', ax, az };
        return;
      }
    }
    if (Math.abs(lx) <= r.w / 2 && Math.abs(lz) <= r.d / 2) { mode.drag = { kind: 'move', ox: p.x - r.x, oz: p.z - r.z }; return; }
  }
  mode.drag = { kind: 'anchor', ax: Math.round(p.x), az: Math.round(p.z) };
}
function zoneMove(cx: number, cy: number) {
  if (mode.kind !== 'zone' || !mode.drag) return;
  const p = groundAt(cx, cy);
  if (!p) return;
  const dg = mode.drag;
  if (dg.kind === 'move' && mode.draft) { mode.draft.x = Math.round((p.x - dg.ox) * 2) / 2; mode.draft.z = Math.round((p.z - dg.oz) * 2) / 2; }
  else if (dg.kind === 'anchor') mode.draft = rectFrom(dg.ax, dg.az, p.x, p.z, mode.rot);
  showDraft();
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
    case 'war': battle.set(m.war); break;
    case 'state':
      state = m.state;
      speed = state.speed;
      town.setFamilies(state.families);
      town.setVillagerFamilies(state.villagers);
      town.hearths = { lived: new Set(state.villagers.map((v) => v.homeId)), cold: state.stock.wood <= 0 };
      bubbles.setState(state);
      town.fires = new Map((state.fires ?? []).map((f) => [f.b, f.heat]));
      town.syncBuildings(state.buildings, state.families, state.t);
      stands.sync(state.buildings);
      town.syncRoads(state.roads);
      town.army.set(state);
      zones.selected = ui.selZone;
      town.selected = ui.selVillager; // the ring follows the UI: closing or switching panels clears it
      zones.sync(state.zones ?? [], state.housing);
      ui.render(state);
      checkin.setState(state);
      layers.sync(state);
      layersUi.render(state);
      // A new game: once the intro is read, the player places the camp.
      if (state.settling && !cardOpen && mode.kind === 'none') {
        mode = { kind: 'place', what: 'camp', rot: 0, x: 0, z: 0, ok: false };
        ui.setMode('place', { what: 'camp', settle: true });
      } else if (!state.settling && mode.kind === 'place' && mode.what === 'camp') endMode();
      break;
    case 'card':
      cardOpen = !!m.card;
      ui.showCard(m.card);
      checkin.setCard(m.card);
      break;
    case 'save':
      writeSave({ data: m.data, label: m.label });
      break;
    case 'toast':
      ui.toast(m.text);
      break;
    case 'moments':
      bubbles.add(m.list);
      break;
    case 'wear': // desire paths (paths team renders them)
      town.setWear(m.n, m.data);
      break;
  }
};

// ------------------------------------------------------------------ picking & drawing
const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function groundAt(cx: number, cy: number): THREE.Vector3 | null {
  const ndc = new THREE.Vector2((cx / canvas.clientWidth) * 2 - 1, -(cy / canvas.clientHeight) * 2 + 1);
  ray.setFromCamera(ndc, world.camera);
  const p = new THREE.Vector3();
  return ray.ray.intersectPlane(groundPlane, p) ? p : null;
}

let down: { x: number; y: number; t: number; id: number } | null = null;
let pointers = 0;
canvas.addEventListener('pointerdown', (e) => {
  pointers++;
  down = pointers === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
  if (mode.kind === 'zone') {
    if (pointers === 1) zoneDown(e.clientX, e.clientY);
    else mode.drag = null; // a second finger: the map moves instead
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (mode.kind === 'zone' && pointers === 1) zoneMove(e.clientX, e.clientY);
});
const endPointer = (e: PointerEvent) => {
  pointers = Math.max(0, pointers - 1);
  if (mode.kind === 'zone') mode.drag = null;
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
    const sx = (v3.x + 1) / 2 * canvas.clientWidth, sy = (1 - v3.y) / 2 * canvas.clientHeight;
    const d = Math.hypot(sx - cx, sy - cy);
    if (d < bd) { bd = d; best = id; }
  }
  if (best != null) { town.selected = best; ui.following = null; ui.selectVillager(best); return; }
  const g = groundAt(cx, cy);
  if (g) {
    const b = state.buildings.find((b) => insideFoot(b.kind, b.x, b.z, b.rot, g.x, g.z, 0.5));
    if (b) { town.selected = null; ui.following = null; zones.selected = null; ui.selectBuilding(b.id); return; }
    const z = zones.group.visible && (state.zones ?? []).find((z) => { const [lx, lz] = toLocalAt(z.x, z.z, z.rot, g.x, g.z); return Math.abs(lx) <= z.w / 2 && Math.abs(lz) <= z.d / 2; });
    if (z) { town.selected = null; ui.following = null; ui.selectZone(z.id); zones.selected = z.id; zones.sync(state.zones, state.housing); return; }
  }
  closeInfo();
}

function placementOk(kind: Kind, x: number, z: number, rot: number) {
  if (!state) return false;
  const [w, d] = footprint(kind, rot);
  if (Math.abs(x) + w / 2 > MAP_HALF - 2 || Math.abs(z) + d / 2 > MAP_HALF - 2) return false;
  if (state.stock.wood < DEFS[kind].cost) return false;
  if (footOnWater(x, z, DEFS[kind].w, DEFS[kind].d, rot)) return false; // not in the river or on its bank
  if (MINE_ORE[kind] && siteOre(kind, x, z, rot) < ORE_MIN) return false; // a mine needs ore under it
  // Quarter-turned neighbours fit flush; anything at an angle keeps half a metre clear (the grid rounds diagonals outward).
  // Not on a road (sampled along each road every metre).
  for (const r of state.roads.slice(0, 1)) { // only the road east blocks building; paths and worn roads reroute instead
    const p = r.pts;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const len = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      for (let t = 0; t <= len; t += 1) {
        const f = len ? t / len : 0;
        if (insideFoot(kind, x, z, rot, p[i] + (p[i + 2] - p[i]) * f, p[i + 1] + (p[i + 3] - p[i + 1]) * f, 1.4)) return false; // the sim's road cells reach 1.3 m out
      }
    }
  }
  return !state.buildings.some((b) => feetOverlap(kind, x, z, rot, b.kind, b.x, b.z, b.rot, isQuarter(rot) && isQuarter(b.rot) ? 0 : 1));
}

// ------------------------------------------------------------------ loop
window.addEventListener('resize', world.resize);
window.addEventListener('orientationchange', () => { setTimeout(world.resize, 300); setTimeout(world.resize, 1000); });
new ResizeObserver(() => world.resize()).observe(canvas);
window.visualViewport?.addEventListener('resize', world.resize);
world.resize();

function frame(now: number) {
  const rate = state?.skipping ? 60 : speed;
  const running = !cardOpen && rate > 0;
  const t = simT + (running ? Math.min(0.1, (now - simTAt) / 1000) * rate : 0);
  // While skipping ahead a day passes every second: hold the light at midday instead of strobing.
  world.update(t, t / SEASON_SECS, state?.skipping ? 0.5 : sunT((t % DAY_SECS) / DAY_SECS));
  world.controls.update();
  town.updateVillagers(now, world.camera);
  bubbles.update(world.camera, world.controls.target, canvas.clientWidth, canvas.clientHeight, cardOpen);
  if (state) { town.syncBuildings(state.buildings, state.families, t); stands.sync(state.buildings); }

  if (ui.following != null) {
    const p = town.positions.get(ui.following);
    if (p && p.y > -1) {
      const dx = (p.x - world.controls.target.x) * 0.08, dz = (p.z - world.controls.target.z) * 0.08;
      world.controls.target.x += dx; world.controls.target.z += dz;
      world.camera.position.x += dx; world.camera.position.z += dz;
    }
  }
  if (mode.kind === 'place') {
    const g = groundAt(canvas.clientWidth / 2, canvas.clientHeight / 2);
    if (g) {
      if (isQuarter(mode.rot)) {
        const [w, d] = footprint(mode.what, mode.rot);
        mode.x = Math.round(g.x - w / 2) + w / 2;
        mode.z = Math.round(g.z - d / 2) + d / 2;
      } else { mode.x = Math.round(g.x * 2) / 2; mode.z = Math.round(g.z * 2) / 2; }
      mode.ok = placementOk(mode.what, mode.x, mode.z, mode.rot);
      town.showGhost(mode.what, mode.x, mode.z, mode.rot, mode.ok);
      layers.ghost(mode.what, mode.x, mode.z); // a well shows the water layer and its reach under the cross
      const ore = MINE_ORE[mode.what];
      if (ore) {
        const v = siteOre(mode.what, mode.x, mode.z, mode.rot), w = oreWord(v);
        ui.setPlaceInfo(w === 'none' ? `<span class="bad strong">No ${ore === 'silver' ? 'silver' : 'bog iron'} here.</span> Find the ${ore === 'silver' ? 'pale blue veins' : 'rust-red wet ground'} on the map.`
          : `Ground: <span class="strong ${w === 'poor' ? 'bad' : ''}">${w}</span> (${Math.round(v * 100)}%): works at ×${(0.3 + v).toFixed(1)}${ore === 'silver' ? `, about ${Math.round(1200 * (0.4 + 0.86 * v))} ore in the vein` : ''}.`);
      }
    }
  }
  layers.update(now);
  town.cullGrass(world.camera, world.controls.target);
  if (town.selected != null && ui.selVillager !== town.selected) town.selected = null; // the card closed some other way
  // Zones show on their layer, while drawing or editing one, while placing a house, or while one is selected.
  zones.group.visible = layersUi.shown === 'zones' || mode.kind === 'zone' || (mode.kind === 'place' && mode.what === 'house') || zones.selected != null;
  if (!checkin.open && !battle.open) world.renderer.render(world.scene, world.camera); // folded: the check-in covers the map, save the battery
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ------------------------------------------------------------------ start
// Safari may kill a hidden page without warning: save the moment it's hidden.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send({ type: 'saveNow' }); });
window.addEventListener('pagehide', () => send({ type: 'saveNow' }));
function showTitle() { ui.title(mainSave()?.label ?? null, backupSave()?.label ?? null); }
showTitle();
askPersist();
// Folded (or upright): there is no title screen in portrait. With a saved town, open it straight into the check-in;
// without one, ask to turn sideways to found a town.
const portrait = window.matchMedia('(orientation: portrait)');
const openFolded = () => { const sv = localStorage.getItem(SAVE_KEY); if (portrait.matches && document.body.classList.contains('attitle') && sv) startGame(sv); };
openFolded();
portrait.addEventListener('change', openFolded);

// Test hook: lets automated playtests find villagers on screen.
if (location.hash === '#debug') Object.assign(window, { __dbg: { town, world, ui, send, zones, layers, layersUi } });
