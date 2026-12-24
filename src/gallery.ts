// Building gallery (gallery.html): every building the game can draw, side by side, under the game's own lighting,
// with switches for season, time of day, construction, work going on, fire and family colours. A workbench for
// redesigning the buildings: change a mesh, reload, compare it with its neighbours.
import * as THREE from 'three';
import '@fontsource/im-fell-english/latin-400.css';
import '@fontsource/alegreya-sans/latin-400.css';
import '@fontsource/alegreya-sans/latin-700.css';
import { DEFS, SEASON_SECS, footprint } from './sim/data';
import type { Building, Family, Kind } from './sim/types';
import { createWorld, snowUniform } from './render/world';
import { TownView } from './render/town';

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const KINDS = Object.keys(DEFS) as Kind[];
const COLS = 6, GAP = 20;
const pos = (i: number): [number, number] => [((i % COLS) - (COLS - 1) / 2) * GAP, (Math.floor(i / COLS) - 1) * GAP];
const rows = Math.ceil(KINDS.length / COLS);
const span = (COLS + 1) * GAP / 2;
const world = createWorld(canvas, (x, z) => Math.abs(x) < span && z > -2 * GAP && z < (rows + 0.5) * GAP);
const town = new TownView(world.scene, (b) => { const [w, d] = footprint(b.kind, b.rot); world.clearTrees(b.x, b.z, w, d); });

const fams: Family[] = [['Cobb', '#b04a32'], ['Fenwick', '#3a5f9a'], ['Harrow', '#c9a227'], ['Thorne', '#4f7a3a'], ['Ashford', '#8a4f8f'], ['Webb', '#3f8f8a']].map(([name, color], i) => ({ id: i + 1, name, color }) as Family);
const blds: Building[] = KINDS.map((kind, i) => {
  const [x, z] = pos(i);
  return {
    id: i + 1, kind, x, z, rot: 0, built: 1, name: DEFS[kind].label, history: '', familyId: null, quota: 1, lastWork: -99, made: 0, status: '',
    inp: { wheat: 0, flour: 0, wood: 0 }, out: { flour: 0, bread: [0, 0, 0] }, field: kind === 'field' ? { planted: 1, tended: 1, yieldTotal: 100, remaining: 100 } : null,
    graves: kind === 'cemetery' ? [] : undefined,
  } as unknown as Building;
});

// A row of houses, to see how they vary (each id gives a different cottage) and how family colours read.
const HOUSE_ROW = rows * GAP - GAP + 4;
for (let i = 0; i < 6; i++) {
  const b = structuredClone(blds[0]);
  b.id = 100 + i * 13; b.x = (i - 2.5) * 8; b.z = HOUSE_ROW; b.name = `House ${i + 1}`;
  (b as unknown as { famIdx: number }).famIdx = i + 1;
  blds.push(b);
}
const opt = { close: false, season: 1, time: 0.45, building: false, working: true, fire: false, families: true };
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];
const TIMES: [string, number][] = [['Morning', 0.3], ['Noon', 0.45], ['Dusk', 0.72], ['Night', 0.9]];
const bar = document.getElementById('gbar')!;
function drawBar() {
  const btn = (label: string, on: boolean, act: string) => `<button class="${on ? 'on' : ''}" data-a="${act}">${label}</button>`;
  bar.innerHTML = `<b>Buildings</b>${SEASONS.map((s, i) => btn(s, opt.season === i, `s${i}`)).join('')}<span style="width:8px"></span>${TIMES.map(([n, t]) => btn(n, opt.time === t, `t${t}`)).join('')}<span style="width:8px"></span>`
    + btn('Close up', opt.close, 'close') + btn('Going up', opt.building, 'building') + btn('Working', opt.working, 'working') + btn('On fire', opt.fire, 'fire') + btn('Family roofs', opt.families, 'families');
}
bar.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest('button')?.dataset.a;
  if (!a) return;
  if (a[0] === 's') opt.season = Number(a.slice(1));
  else if (a[0] === 't') opt.time = Number(a.slice(1));
  else (opt as unknown as Record<string, boolean>)[a] = !(opt as unknown as Record<string, boolean>)[a];
  if (a === 'close') {
    if (opt.close) { world.controls.target.set(0, 1.5, HOUSE_ROW); world.camera.position.set(10, 16, HOUSE_ROW + 24); }
    else { world.controls.target.set(0, 0, midZ); world.camera.position.set(0, 105, midZ + 78); }
  }
  drawBar();
});
drawBar();

// Labels over each building.
const labels = blds.map((b) => {
  const el = document.createElement('div');
  el.className = 'glabel';
  const [w, d] = [DEFS[b.kind].w, DEFS[b.kind].d];
  el.innerHTML = `${DEFS[b.kind].label}<small>${b.kind} · ${w} × ${d} m</small>`;
  document.body.appendChild(el);
  return el;
});

const midZ = ((rows - 1) / 2 - 1) * GAP;
world.controls.target.set(0, 0, midZ);
world.camera.position.set(0, 105, midZ + 78);
world.controls.update();
window.addEventListener('resize', world.resize);
world.resize();
// gallery.html#focus=mill : a close three-quarter view of one building (for redesign screenshots).
// window.__gal.focus(kind, angle) does the same from a script; angle turns the camera round the building (radians).
function focus(kind: string, angle = 0.5) {
  const b = blds.find((x) => x.kind === kind); if (!b) return;
  const r = Math.max(DEFS[b.kind].w, DEFS[b.kind].d) * 2.3 + 8;
  world.controls.target.set(b.x, 1.6, b.z);
  world.camera.position.set(b.x + Math.sin(angle) * r, r * 0.62, b.z + Math.cos(angle) * r);
  world.controls.update();
}
const fm = location.hash.match(/focus=(\w+)/); if (fm) focus(fm[1]);
(window as unknown as { __gal: unknown }).__gal = { world, opt, focus, drawBar };

const v3 = new THREE.Vector3();
let t0 = performance.now();
function frame(now: number) {
  const t = opt.season * SEASON_SECS + SEASON_SECS * 0.5 + (now - t0) / 1000;
  for (const b of blds) {
    b.built = opt.building ? 0.45 : 1;
    b.lastWork = opt.working ? t : -99;
    const fi = (b as unknown as { famIdx?: number }).famIdx;
    b.familyId = opt.families && (b.kind === 'house' || b.kind === 'bakehouse') ? (fi ?? 1) : null;
    b.ownerId = opt.families && b.kind === 'house' && !fi ? 2 : null;
  }
  town.hearths = { lived: new Set(blds.map((b) => b.id)), cold: false };
  town.fires = new Map(opt.fire ? blds.filter((b) => !['field', 'well', 'cemetery', 'green', 'camp', 'diggings', 'silvermine'].includes(b.kind)).map((b) => [b.id, 0.6]) : []);
  town.setFamilies(fams);
  town.syncBuildings(blds, fams, t);
  world.update(t, opt.season + 0.5, opt.time);
  snowUniform.value = opt.season === 3 ? 1 : 0;
  world.controls.update();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  blds.forEach((b, i) => {
    v3.set(b.x, 6.5, b.z).project(world.camera);
    const el = labels[i];
    if (v3.z > 1) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.transform = `translate(${((v3.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v3.y) / 2 * h).toFixed(1)}px) translate(-50%, -100%)`;
  });
  world.renderer.render(world.scene, world.camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
void t0;
