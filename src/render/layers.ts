// Map layers: one information overlay at a time, drawn over a slightly dimmed town.
//  - water: each well's reach (houses inside it have water), houses watered or dry
//  - fire: fire watch reach, wells close enough for buckets, which buildings are covered, what is burning
//  - care: healer and shrine reach, the chapel, which houses are covered
//  - prod: the goods chains as moving arrows between the real buildings (everything goes through the nearest store)
// Ground marks are painted into one canvas texture (rebuilt only when the buildings change); arrows are one ribbon
// mesh whose dashes move with a time uniform; marks over buildings are screen-sized sprites.
import * as THREE from 'three';
import { DEFS, MAP_HALF, toLocalAt, toWorldAt } from '../sim/data';
import { WELL_RADIUS, HEALER_RADIUS } from '../sim/services';
import { NO_BURN, POST_RADIUS, WELL_NEAR } from '../sim/fire';
import { SHRINE_RADIUS } from '../sim/faith';
import type { Building, Kind, UIState } from '../sim/types';
import { icon } from '../ui/icons';
import { MINE_ORE, oreAt, oreWord, richOf } from '../sim/geology';

export type LayerId = 'water' | 'fire' | 'care' | 'prod' | 'ore';

/** Layer colours (shared with the legend in src/ui/layers.ts). */
export const LAYER_COLORS = {
  water: '#6cb6ea', bucket: '#9fd2f2', post: '#ee9a5c', healer: '#e79aa6', shrine: '#ecd38a',
  good: '#93d46c', mid: '#e9c45a', bad: '#ec6a48',
  food: '#f0c75e', iron: '#e7814f',
  bog: '#d2672f', silver: '#cfe6ff',
};

const PX = 6; // ground texture pixels per metre
const S = MAP_HALF * 2 * PX;
const cx = (x: number) => (x + MAP_HALF) * PX;
const STORES: Kind[] = ['storehouse', 'camp'];

// ------------------------------------------------------------------ the goods chains (src/sim: sim.ts planProduce/planFarm, industry.ts)
// Every producer carries its output to the nearest store (storehouse or camp) and every workshop fetches its inputs
// from the nearest store, so each line runs building → store or store → building.
type Chain = 'food' | 'iron';
interface Flow { out?: string[]; inp?: string[]; chain: Chain }
const FLOWS: Partial<Record<Kind, Flow>> = {
  field: { out: ['wheat'], chain: 'food' },
  mill: { inp: ['wheat'], out: ['flour'], chain: 'food' },
  bakehouse: { inp: ['flour', 'wood'], out: ['bread'], chain: 'food' },
  woodcutter: { out: ['wood'], chain: 'iron' },
  charcoal: { inp: ['wood'], out: ['charcoal'], chain: 'iron' },
  diggings: { out: ['ore'], chain: 'iron' },
  quarry: { out: ['stone'], chain: 'iron' },
  bloomery: { inp: ['ore', 'charcoal'], out: ['iron'], chain: 'iron' },
  smithy: { inp: ['iron', 'wood'], out: ['tools'], chain: 'iron' },
  silvermine: { inp: ['charcoal'], chain: 'iron' }, // refined silver goes straight to the treasury
};

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const done = (b: Building) => b.built >= 1;
function nearest(list: Building[], x: number, z: number) {
  let best: Building | null = null, bd = Infinity;
  for (const b of list) { const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } }
  return best;
}
/** Distance from a building's centre to the edge of its footprint, going in direction (dx, dz). */
function edge(b: Building, dx: number, dz: number) {
  const [lx, lz] = toLocalAt(0, 0, b.rot, dx, dz), d = DEFS[b.kind];
  const tx = Math.abs(lx) > 1e-6 ? d.w / 2 / Math.abs(lx) : Infinity, tz = Math.abs(lz) > 1e-6 ? d.d / 2 / Math.abs(lz) : Infinity;
  return Math.min(tx, tz);
}

/** Who is covered by what, worked out the way the sim does (services.ts, fire.ts, faith.ts). */
export function coverage(s: UIState) {
  const B = s.buildings;
  const wells = B.filter((b) => b.kind === 'well' && done(b));
  const posts = B.filter((b) => b.kind === 'firepost' && done(b));
  const huts = B.filter((b) => b.kind === 'healer' && done(b) && (s.workers[b.id]?.length ?? 0) > 0);
  const shrines = B.filter((b) => b.kind === 'shrine' && done(b));
  const chapel = B.find((b) => b.kind === 'chapel' && done(b) && (s.workers[b.id]?.length ?? 0) > 0) ?? null;
  const houses = B.filter((b) => b.kind === 'house' && done(b));
  const burnable = B.filter((b) => done(b) && !NO_BURN.includes(b.kind));
  return {
    wells, posts, huts, shrines, chapel, houses, burnable,
    watered: (h: Building) => h.water ?? wells.some((w) => dist(w, h) <= WELL_RADIUS),
    watch: (b: Building) => posts.some((p) => dist(p, b) <= POST_RADIUS),
    bucket: (b: Building) => wells.some((w) => dist(w, b) <= WELL_NEAR),
    care: (h: Building) => huts.some((p) => dist(p, h) <= HEALER_RADIUS),
    faith: (h: Building) => !!chapel || shrines.some((p) => dist(p, h) <= SHRINE_RADIUS),
  };
}

/** A production building that wants something it can't get (the sim writes 'Waiting for …'), or has nobody working. */
export function prodTrouble(s: UIState, b: Building): 'wait' | 'idle' | null {
  if (!done(b) || !FLOWS[b.kind] || b.kind === 'field') return null;
  if (!(s.workers[b.id]?.length)) return 'idle';
  return /^Waiting for/i.test(b.status) ? 'wait' : null;
}

// ------------------------------------------------------------------ the ore under the ground (fixed for the map: drawn once)
let oreCanvas: HTMLCanvasElement | null = null;
/** Bog iron in rust, silver in pale blue, sampled every metre and smoothed up to the layer's resolution. */
function oreImage() {
  if (oreCanvas) return oreCanvas;
  const N = MAP_HALF * 2, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!, img = g.createImageData(N, N);
  const rust = [0xd2, 0x67, 0x2f], silver = [0xcf, 0xe6, 0xff];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i + 0.5 - MAP_HALF, z = j + 0.5 - MAP_HALF;
    const fe = oreAt('iron', x, z), ag = oreAt('silver', x, z);
    const [col, v] = ag >= fe ? [silver, ag] : [rust, fe];
    const k = (j * N + i) * 4;
    // Steps at the poor / fair / rich lines so the best ground reads at a glance.
    const a = v < 0.1 ? 0 : v < 0.35 ? 0.2 : v < 0.65 ? 0.4 : 0.62;
    img.data[k] = col[0]; img.data[k + 1] = col[1]; img.data[k + 2] = col[2]; img.data[k + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  return (oreCanvas = c);
}

// ------------------------------------------------------------------ marks over buildings (sprites)
const texCache = new Map<string, THREE.Texture>();
/** A round badge: a filled disc with a ring and a line icon (or '!') in the middle. */
function badge(glyph: string, bg: string, fg: string, ring = 'rgba(22,17,13,0.9)'): THREE.Texture {
  const key = `${glyph}|${bg}|${fg}|${ring}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  g.beginPath(); g.arc(48, 48, 42, 0, Math.PI * 2);
  g.fillStyle = bg; g.fill();
  g.lineWidth = 6; g.strokeStyle = ring; g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (glyph === '!') {
    g.fillStyle = fg; g.font = '700 62px "Alegreya Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('!', 48, 52);
  } else if (glyph === 'pause') {
    g.fillStyle = fg; g.fillRect(34, 30, 9, 36); g.fillRect(53, 30, 9, 36);
  } else {
    const svg = icon(glyph).replace('class="ic"', `xmlns="http://www.w3.org/2000/svg" width="96" height="96" fill="none" stroke="${fg}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"`);
    const img = new Image();
    img.onload = () => { g.drawImage(img, 22, 22, 52, 52); tex.needsUpdate = true; };
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
  texCache.set(key, tex);
  return tex;
}
const spriteMats = new Map<THREE.Texture, THREE.SpriteMaterial>();
function sprite(tex: THREE.Texture, x: number, y: number, z: number, size = 0.042): THREE.Sprite {
  let m = spriteMats.get(tex);
  if (!m) { m = new THREE.SpriteMaterial({ map: tex, sizeAttenuation: false, depthTest: false, depthWrite: false, toneMapped: false, fog: false }); spriteMats.set(tex, m); }
  const s = new THREE.Sprite(m);
  s.position.set(x, y, z);
  s.scale.setScalar(size);
  s.renderOrder = 63;
  s.raycast = () => {}; // never in the way of a tap
  return s;
}
/** Height to float a mark over a building. */
const markY = (k: Kind) => (k === 'field' || k === 'well' || k === 'shrine' || k === 'diggings' || k === 'green' ? 3 : k === 'chapel' || k === 'mill' ? 10 : 7.5);

// ------------------------------------------------------------------ arrows (one ribbon mesh, dashes move along)
const ARROW_W = 1.05, HEAD = 2.2, HEAD_W = 2.6;
const arrowMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  uniforms: { uTime: { value: 0 } },
  vertexShader: `
    attribute float along; attribute float len; attribute float side; attribute vec3 color;
    varying float vAlong; varying float vLen; varying float vSide; varying vec3 vColor;
    void main() { vAlong = along; vLen = len; vSide = side; vColor = color;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform float uTime;
    varying float vAlong; varying float vLen; varying float vSide; varying vec3 vColor;
    void main() {
      float head = step(vLen - ${HEAD.toFixed(2)}, vAlong);
      float ph = fract((vAlong - uTime * 3.0) / 2.6);
      float dash = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.5, 0.58, ph));
      float a = max(head, mix(0.42, 1.0, dash));
      float rim = smoothstep(0.62, 0.9, abs(vSide)) * (1.0 - head * 0.6);
      vec3 col = mix(vColor * mix(0.62, 1.0, dash), vec3(0.09, 0.07, 0.05), rim * 0.75);
      gl_FragColor = vec4(col, a * 0.95);
    }`,
});

// ------------------------------------------------------------------ the view
export class LayersView {
  readonly group = new THREE.Group();
  /** The layer the player chose (null: none). */
  private chosen: LayerId | null = null;
  /** A layer shown while placing a building it explains (a well shows water), over the chosen one. */
  private auto: LayerId | null = null;
  private key = '';
  private state: UIState | null = null;
  private canvas = document.createElement('canvas');
  private scratch = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  private ground: THREE.Mesh;
  private dim: THREE.Mesh;
  private marks = new THREE.Group();
  private arrows: THREE.Mesh | null = null;
  private burning: THREE.Sprite[] = [];
  private ghostG = new THREE.Group();
  private ghostFill: THREE.Mesh;
  private ghostRing: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.canvas.width = this.canvas.height = S;
    this.scratch.width = this.scratch.height = S;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    // The world dims and greys a little behind the layer: a full-screen veil drawn after the town, before the layer.
    this.dim = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      uniforms: { uA: { value: 0.42 } },
      fragmentShader: 'uniform float uA; void main() { gl_FragColor = vec4(0.13, 0.11, 0.09, uA); }',
    }));
    this.dim.frustumCulled = false;
    this.dim.renderOrder = 60;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2), new THREE.MeshBasicMaterial({
      map: this.tex, transparent: true, depthWrite: false, fog: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
    }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = 0.05;
    this.ground.renderOrder = 61;
    const gm = (opacity: number) => new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.ghostFill = new THREE.Mesh(new THREE.CircleGeometry(1, 64), gm(0.22));
    this.ghostRing = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96), gm(0.95));
    for (const m of [this.ghostFill, this.ghostRing]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 62; this.ghostG.add(m); }
    this.ghostG.position.y = 0.08;
    this.ghostG.visible = false;
    this.group.add(this.dim, this.ground, this.marks, this.ghostG);
    this.group.visible = false;
    for (const o of [this.dim, this.ground, this.ghostFill, this.ghostRing]) o.raycast = () => {};
    scene.add(this.group);
  }

  get layer(): LayerId | null { return this.auto ?? this.chosen; }
  set layer(id: LayerId | null) { this.chosen = id; this.refresh(); }

  /** While placing a building: show the layer it belongs to and its reach under the cross (kind null: placing ended). */
  ghost(kind: Kind | null, x = 0, z = 0) {
    const r = kind === 'well' ? WELL_RADIUS : kind === 'firepost' ? POST_RADIUS : kind === 'healer' ? HEALER_RADIUS : kind === 'shrine' ? SHRINE_RADIUS : 0;
    const auto: LayerId | null = kind === 'well' || kind === 'firepost' ? (kind === 'well' ? 'water' : 'fire')
      : kind === 'healer' || kind === 'shrine' || kind === 'chapel' ? 'care' : kind && MINE_ORE[kind] ? 'ore' : kind && FLOWS[kind] && kind !== 'field' ? 'prod' : null;
    if (auto !== this.auto) { this.auto = auto; this.refresh(); }
    this.ghostG.visible = r > 0;
    if (r > 0) {
      this.ghostG.position.x = x; this.ghostG.position.z = z;
      this.ghostG.scale.set(r, 1, r);
      const col = kind === 'well' ? LAYER_COLORS.water : kind === 'firepost' ? LAYER_COLORS.post : kind === 'healer' ? LAYER_COLORS.healer : LAYER_COLORS.shrine;
      (this.ghostFill.material as THREE.MeshBasicMaterial).color.set(col);
      (this.ghostRing.material as THREE.MeshBasicMaterial).color.set(col);
    }
  }

  /** New state from the sim (about once a second): rebuild only if what the layer shows has changed. */
  sync(s: UIState) { this.state = s; this.refresh(); }

  /** Per frame: move the arrows' dashes and pulse what is burning. */
  update(now: number) {
    if (!this.group.visible) return;
    arrowMat.uniforms.uTime.value = (now / 1000) % 1000;
    const k = 0.046 * (1 + 0.18 * Math.sin(now / 160));
    for (const sp of this.burning) sp.scale.setScalar(k);
  }

  private refresh() {
    const id = this.layer, s = this.state;
    this.group.visible = !!id && !!s;
    // While placing, the building's ghost sits under the veil: dim less so it still reads green or red.
    (this.dim.material as THREE.ShaderMaterial).uniforms.uA.value = this.auto ? 0.3 : 0.42;
    if (!id || !s) return;
    const key = `${id}|${this.keyFor(id, s)}`;
    if (key === this.key) return;
    this.key = key;
    this.rebuild(id, s);
  }

  private keyFor(id: LayerId, s: UIState) {
    const parts: (string | number)[] = [];
    for (const b of s.buildings) {
      parts.push(b.id, b.kind, b.x, b.z, b.rot, b.built >= 1 ? 1 : 0);
      if (id === 'water' && b.kind === 'house') parts.push(b.water ? 1 : 0);
      if ((id === 'care' && (b.kind === 'healer' || b.kind === 'chapel')) || id === 'prod') parts.push(s.workers[b.id]?.length ? 1 : 0);
      if (id === 'prod') parts.push(prodTrouble(s, b) ?? '');
    }
    if (id === 'fire') parts.push('f', ...(s.fires ?? []).map((f) => f.b));
    return parts.join(',');
  }

  private clear() {
    for (const c of [...this.marks.children]) this.marks.remove(c);
    if (this.arrows) { this.group.remove(this.arrows); this.arrows.geometry.dispose(); this.arrows = null; }
    this.burning = [];
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, S, S);
  }

  private rebuild(id: LayerId, s: UIState) {
    this.clear();
    const g = this.canvas.getContext('2d')!;
    const cov = coverage(s);
    const C = LAYER_COLORS;
    const planned = (k: Kind) => s.buildings.filter((b) => b.kind === k && !done(b));
    const mark = (b: Building, glyph: string, bg: string, fg = '#16110d', size?: number) => {
      const sp = sprite(badge(glyph, bg, fg), b.x, markY(b.kind), b.z, size);
      this.marks.add(sp);
      return sp;
    };
    if (id === 'water') {
      this.reach(g, cov.wells, WELL_RADIUS, C.water, 0.3);
      this.dashed(g, planned('well'), WELL_RADIUS, C.water);
      for (const h of cov.houses) { const ok = cov.watered(h); this.outline(g, h, ok ? C.good : C.bad); mark(h, ok ? 'check' : 'close', ok ? C.good : C.bad); }
      for (const w of cov.wells) mark(w, 'well', C.water, '#16110d', 0.036);
    } else if (id === 'fire') {
      this.reach(g, cov.posts, POST_RADIUS, C.post, 0.24);
      this.dashed(g, planned('firepost'), POST_RADIUS, C.post);
      this.dashed(g, cov.wells, WELL_NEAR, C.bucket, 0.85);
      const burning = new Set((s.fires ?? []).map((f) => f.b));
      for (const b of cov.burnable) {
        const n = (cov.watch(b) ? 1 : 0) + (cov.bucket(b) ? 1 : 0);
        this.outline(g, b, n === 2 ? C.good : n === 1 ? C.mid : C.bad);
        if (burning.has(b.id)) this.burning.push(mark(b, 'fire', C.bad, '#fff4ea', 0.046));
        else if (b.kind === 'house' || n < 2) mark(b, n === 2 ? 'check' : n === 1 ? 'minus' : 'close', n === 2 ? C.good : n === 1 ? C.mid : C.bad, '#16110d', 0.034);
      }
      for (const p of cov.posts) mark(p, 'firepost', C.post, '#16110d', 0.04);
    } else if (id === 'care') {
      this.reach(g, cov.huts, HEALER_RADIUS, C.healer, 0.22);
      this.reach(g, cov.shrines, SHRINE_RADIUS, C.shrine, 0.26);
      // Huts with nobody working (or not yet built) heal nobody: dashed.
      this.dashed(g, s.buildings.filter((b) => b.kind === 'healer' && !cov.huts.includes(b)), HEALER_RADIUS, C.healer);
      this.dashed(g, planned('shrine'), SHRINE_RADIUS, C.shrine);
      for (const h of cov.houses) {
        const n = (cov.care(h) ? 1 : 0) + (cov.faith(h) ? 1 : 0);
        const col = n === 2 ? C.good : n === 1 ? C.mid : C.bad;
        this.outline(g, h, col);
        mark(h, n === 2 ? 'check' : n === 1 ? 'minus' : 'close', col, '#16110d', 0.034);
      }
      for (const b of s.buildings) {
        if (!done(b)) continue;
        if (b.kind === 'healer') mark(b, cov.huts.includes(b) ? 'healer' : '!', cov.huts.includes(b) ? C.healer : C.bad, '#16110d', 0.04);
        if (b.kind === 'shrine') mark(b, 'shrine', C.shrine, '#16110d', 0.036);
        if (b.kind === 'chapel') mark(b, s.workers[b.id]?.length ? 'chapel' : '!', s.workers[b.id]?.length ? C.shrine : C.bad, '#16110d', 0.044);
      }
    } else if (id === 'ore') {
      g.drawImage(oreImage(), 0, 0, S, S);
      for (const b of s.buildings) {
        if (!MINE_ORE[b.kind]) continue;
        const w = oreWord(richOf(b));
        mark(b, b.kind, w === 'rich' ? C.good : w === 'fair' ? C.mid : C.bad, '#16110d', 0.04);
      }
    } else {
      this.production(s);
    }
    this.tex.needsUpdate = true;
  }

  /** Soft discs of reach, merged where they overlap, with one crisp outline around the whole covered area. */
  private reach(g: CanvasRenderingContext2D, list: Building[], r: number, color: string, alpha: number) {
    if (!list.length) return;
    const sc = this.scratch.getContext('2d')!;
    sc.clearRect(0, 0, S, S);
    sc.fillStyle = color;
    for (const b of list) { sc.beginPath(); sc.arc(cx(b.x), cx(b.z), r * PX, 0, Math.PI * 2); sc.fill(); }
    g.globalAlpha = alpha; g.drawImage(this.scratch, 0, 0); g.globalAlpha = 1;
    // The outline: each circle's rim, minus what lies inside any other circle.
    sc.clearRect(0, 0, S, S);
    sc.strokeStyle = color; sc.lineWidth = 3.2;
    for (const b of list) { sc.beginPath(); sc.arc(cx(b.x), cx(b.z), r * PX - 1.6, 0, Math.PI * 2); sc.stroke(); }
    sc.globalCompositeOperation = 'destination-out';
    for (const b of list) for (const o of list) {
      if (o === b) continue;
      sc.beginPath(); sc.arc(cx(o.x), cx(o.z), r * PX - 3.4, 0, Math.PI * 2); sc.fill();
    }
    sc.globalCompositeOperation = 'source-over';
    g.drawImage(this.scratch, 0, 0);
  }

  private dashed(g: CanvasRenderingContext2D, list: Building[], r: number, color: string, alpha = 0.75) {
    g.save();
    g.globalAlpha = alpha; g.strokeStyle = color; g.lineWidth = 2.6; g.setLineDash([10, 9]);
    for (const b of list) { g.beginPath(); g.arc(cx(b.x), cx(b.z), r * PX, 0, Math.PI * 2); g.stroke(); }
    g.restore();
  }

  /** A coloured frame around a building's footprint (the side facing the camera shows past the walls). */
  private outline(g: CanvasRenderingContext2D, b: Building, color: string) {
    const d = DEFS[b.kind], hw = d.w / 2 + 0.55, hd = d.d / 2 + 0.55;
    const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => toWorldAt(b.x, b.z, b.rot, lx, lz));
    g.beginPath();
    pts.forEach(([x, z], i) => (i ? g.lineTo(cx(x), cx(z)) : g.moveTo(cx(x), cx(z))));
    g.closePath();
    g.globalAlpha = 0.28; g.fillStyle = color; g.fill(); g.globalAlpha = 1;
    g.lineWidth = 4; g.strokeStyle = 'rgba(22,17,13,0.7)'; g.stroke();
    g.lineWidth = 2.4; g.strokeStyle = color; g.stroke();
  }

  private production(s: UIState) {
    const stores = s.buildings.filter((b) => STORES.includes(b.kind) && done(b));
    const C = LAYER_COLORS;
    const pos: number[] = [], along: number[] = [], len: number[] = [], side: number[] = [], col: number[] = [], idx: number[] = [];
    const tmp = new THREE.Color();
    const addArrow = (a: Building, b: Building, chain: Chain, goods: string[]) => {
      const dx = b.x - a.x, dz = b.z - a.z, L0 = Math.hypot(dx, dz);
      if (L0 < 1) return;
      const ux = dx / L0, uz = dz / L0;
      const sa = Math.min(edge(a, ux, uz), a.kind === 'field' ? 2.5 : 99) + 0.4, sb = edge(b, -ux, -uz) + 0.6;
      if (L0 - sa - sb < 2.5) return;
      const p0x = a.x + ux * sa, p0z = a.z + uz * sa, p2x = b.x - ux * sb, p2z = b.z - uz * sb;
      // Bend to the right of the direction of travel, so a line in and a line out between the same pair don't overlap.
      const bend = Math.min(6, (L0 - sa - sb) * 0.14);
      const p1x = (p0x + p2x) / 2 - uz * bend, p1z = (p0z + p2z) / 2 + ux * bend;
      const N = 28, P: [number, number][] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, m = 1 - t;
        P.push([m * m * p0x + 2 * m * t * p1x + t * t * p2x, m * m * p0z + 2 * m * t * p1z + t * t * p2z]);
      }
      const D = [0];
      for (let i = 1; i <= N; i++) D.push(D[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
      const total = D[N];
      tmp.set(chain === 'food' ? C.food : C.iron).convertLinearToSRGB(); // the shader writes display colours as they are
      // Samples along the curve: the shaft at full width, a step out to the head's width, then the head narrowing to the tip.
      const at = (d: number): [number, number, number, number] => {
        let i = 1;
        while (i < N && D[i] < d) i++;
        const f = (d - D[i - 1]) / ((D[i] - D[i - 1]) || 1);
        let tx = P[i][0] - P[i - 1][0], tz = P[i][1] - P[i - 1][1];
        const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
        return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f, tx, tz];
      };
      const hs = total - HEAD;
      const samples: [number, number][] = []; // [distance, half width]
      for (let i = 0; i < N && D[i] < hs; i++) samples.push([D[i], ARROW_W / 2]);
      samples.push([hs, ARROW_W / 2], [hs, HEAD_W / 2], [hs + HEAD * 0.5, HEAD_W / 4], [total, 0.02]);
      const base = pos.length / 3;
      samples.forEach(([d, w], i) => {
        const [x, z, tx, tz] = at(d);
        for (const sgn of [-1, 1]) {
          pos.push(x - tz * w * sgn, 0.1, z + tx * w * sgn);
          along.push(d); len.push(total); side.push(sgn); col.push(tmp.r, tmp.g, tmp.b);
        }
        if (i < samples.length - 1) { const v = base + i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      });
      // What travels on the line: one small badge for the main good, in the middle.
      const p = P[N >> 1];
      this.marks.add(sprite(badge(goods[0], '#ece1c9', '#16110d', chain === 'food' ? C.food : C.iron), p[0], 1.2, p[1], 0.028));
    };
    for (const b of s.buildings) {
      const f = FLOWS[b.kind];
      if (!f || !done(b)) continue;
      const st = nearest(stores, b.x, b.z);
      if (st) {
        if (f.out) addArrow(b, st, f.chain, f.out);
        if (f.inp) addArrow(st, b, f.chain, f.inp);
      }
      const trouble = prodTrouble(s, b);
      if (trouble === 'wait') this.marks.add(sprite(badge('!', C.bad, '#fff4ea'), b.x, markY(b.kind), b.z, 0.04));
      else if (trouble === 'idle') this.marks.add(sprite(badge('pause', '#85785f', '#ece1c9'), b.x, markY(b.kind), b.z, 0.036));
      if (b.kind === 'silvermine') this.marks.add(sprite(badge('silver', '#ece1c9', '#16110d', C.iron), b.x + 3.2, 3, b.z, 0.032));
    }
    for (const st of stores) this.marks.add(sprite(badge(st.kind === 'camp' ? 'camp' : 'storehouse', '#ece1c9', '#16110d'), st.x, markY(st.kind), st.z, 0.044));
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
    geo.setAttribute('len', new THREE.Float32BufferAttribute(len, 1));
    geo.setAttribute('side', new THREE.Float32BufferAttribute(side, 1));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    this.arrows = new THREE.Mesh(geo, arrowMat);
    this.arrows.renderOrder = 62;
    this.arrows.frustumCulled = false;
    this.arrows.raycast = () => {};
    this.group.add(this.arrows);
  }
}
