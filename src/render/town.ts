// Draws what the simulation describes: buildings, fields, roads and villagers.
import * as THREE from 'three';
import { DEFS, MAP_HALF, footprint, SEASON_SECS } from '../sim/data';
import type { Building, Family, Kind, Road } from '../sim/types';
import { FLAG_NOTABLE, FLAG_VISIBLE, FRAME_STRIDE } from '../sim/types';
import { withSnow } from './world';
import { makeIndustryMesh, updateIndustryMesh } from './industryMeshes';
import { makeServiceMesh, updateServiceMesh } from './serviceMeshes';

const MAX_VILLAGERS = 400;
const CARRY_COLORS = [0, 0xc8904a, 0xf0ead8, 0xd9b648, 0x6b4a2e, 0x7aa03a, 0x8a4a3a, 0x2a2622, 0x7c8590, 0x9aa3ad];

const wallMat = withSnow(new THREE.MeshStandardMaterial({ color: 0xb59a74, roughness: 0.95 }));
const wallDarkMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x8f7556, roughness: 0.95 }));
const thatchMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x9a7b45, roughness: 1 }));
const woodMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x5e4630, roughness: 1 }));
const doorMat = new THREE.MeshStandardMaterial({ color: 0x3a2818 });
const gardenMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x4d5a2a, roughness: 1 }));
const smokeMat = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, transparent: true, opacity: 0.55, depthWrite: false });
const ghostOk = new THREE.MeshBasicMaterial({ color: 0x7fd36a, transparent: true, opacity: 0.45, depthWrite: false });
const ghostBad = new THREE.MeshBasicMaterial({ color: 0xe05a4a, transparent: true, opacity: 0.45, depthWrite: false });
const roadMat = new THREE.MeshStandardMaterial({ color: 0x8a7255, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide });
const roadPreviewMat = new THREE.MeshBasicMaterial({ color: 0xe8c890, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });

function stripesTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#b8b8b8';
  for (let y = 0; y < 64; y += 8) g.fillRect(0, y, 64, 3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const stripes = stripesTexture();

export interface BView {
  group: THREE.Group;
  body: THREE.Group;
  scaffold: THREE.LineSegments;
  sails?: THREE.Object3D;
  smoke?: THREE.Mesh[];
  fieldMat?: THREE.MeshStandardMaterial;
  kind: Kind;
  fam: number | null;
  extra?: Record<string, unknown>; // state for extra building modules (e.g. grave meshes)
}

/** Helpers handed to the extra building modules (src/render/industryMeshes.ts, serviceMeshes.ts). */
export interface MeshCtx {
  body: THREE.Group; // add meshes here; it is raised from the ground as construction progresses
  view: BView;
  w: number; d: number; // unrotated footprint; the door faces +z
  box(sx: number, sy: number, sz: number, mat: THREE.Material, x?: number, y?: number, z?: number): THREE.Mesh;
  roof(sx: number, sz: number, h: number, y: number, mat: THREE.Material): THREE.Mesh;
  doorAt(h: number): THREE.Mesh;
  mats: { wall: THREE.Material; wallDark: THREE.Material; thatch: THREE.Material; wood: THREE.Material; door: THREE.Material; smoke: THREE.Material };
  roofMat(color: string): THREE.Material;
  famColor: string | null;
  withSnow: typeof withSnow;
}

export class TownView {
  readonly root = new THREE.Group();
  private views = new Map<number, BView>();
  private roofMats = new Map<string, THREE.MeshStandardMaterial>();
  private roadsGroup = new THREE.Group();
  private roadCanvas: HTMLCanvasElement | null = null;
  private roadTex: THREE.CanvasTexture | null = null;
  private roadKey = '';
  private preview: THREE.Mesh | null = null;
  private ghost: THREE.Group | null = null;
  // villagers
  private bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private loads: THREE.InstancedMesh;
  private marks: THREE.InstancedMesh;
  private ring: THREE.Mesh;
  private prev: Float32Array | null = null;
  private curr: Float32Array | null = null;
  private ids: Int32Array | null = null;
  private prevIds: Int32Array | null = null;
  private lastAt = 0;
  private famColor = new Map<number, THREE.Color>();
  private villagerFam = new Map<number, number>();
  /** Current interpolated positions by villager id (for picking and following). */
  readonly positions = new Map<number, THREE.Vector3>();
  selected: number | null = null;

  constructor(scene: THREE.Scene, private onNewBuilding: (b: Building) => void) {
    scene.add(this.root, this.roadsGroup);
    const bodyGeo = new THREE.BoxGeometry(0.42, 1.2, 0.32); bodyGeo.translate(0, 0.6, 0);
    const headGeo = new THREE.BoxGeometry(0.3, 0.3, 0.3); headGeo.translate(0, 1.38, 0);
    const loadGeo = new THREE.BoxGeometry(0.45, 0.35, 0.45); loadGeo.translate(0, 1.75, 0);
    const markGeo = new THREE.OctahedronGeometry(0.28); markGeo.translate(0, 2.6, 0);
    this.bodies = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAX_VILLAGERS);
    this.heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ color: 0xe0b48e, roughness: 0.8 }), MAX_VILLAGERS);
    this.loads = new THREE.InstancedMesh(loadGeo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), MAX_VILLAGERS);
    this.marks = new THREE.InstancedMesh(markGeo, new THREE.MeshStandardMaterial({ color: 0xffd25a, emissive: 0x8a6400, emissiveIntensity: 0.6 }), MAX_VILLAGERS);
    for (const m of [this.bodies, this.heads, this.loads, this.marks]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
    this.bodies.castShadow = this.heads.castShadow = this.loads.castShadow = true;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 24), new THREE.MeshBasicMaterial({ color: 0xffe08a, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    scene.add(this.ring);
  }

  setFamilies(fams: Family[]) {
    for (const f of fams) if (!this.famColor.has(f.id)) this.famColor.set(f.id, new THREE.Color(f.color));
  }
  setVillagerFamilies(list: { id: number; familyId: number }[]) {
    for (const v of list) this.villagerFam.set(v.id, v.familyId);
  }

  private roofMat(color: string) {
    let m = this.roofMats.get(color);
    if (!m) {
      const c = new THREE.Color(color).lerp(new THREE.Color(0x6a4a30), 0.45);
      m = withSnow(new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
      this.roofMats.set(color, m);
    }
    return m;
  }

  // ------------------------------------------------------------ buildings
  syncBuildings(list: Building[], fams: Family[], t: number) {
    for (const b of list) {
      let v = this.views.get(b.id);
      const famColor = fams.find((f) => f.id === b.familyId)?.color ?? null;
      if (v && v.kind === 'house' && v.fam !== b.familyId) { this.root.remove(v.group); this.views.delete(b.id); v = undefined; }
      if (!v) {
        v = this.makeBuilding(b, famColor);
        this.views.set(b.id, v);
        this.root.add(v.group);
        this.onNewBuilding(b);
      }
      const built = b.built >= 1;
      v.scaffold.visible = !built;
      v.body.scale.y = built ? 1 : 0.12 + 0.88 * b.built;
      const working = t - b.lastWork < 1.5;
      if (v.sails && working) v.sails.rotation.z -= 0.04;
      if (v.smoke) v.smoke.forEach((m, i) => {
        const p = ((t * 0.35 + i / v!.smoke!.length) % 1);
        m.visible = working || (t - b.lastWork < 6);
        m.position.y = 5.2 + p * 3.5;
        m.scale.setScalar(0.4 + p * 0.9);
        (m.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - p);
      });
      updateIndustryMesh(b, v, t);
      updateServiceMesh(b, v, t);
      if (v.fieldMat && b.field) {
        const season = Math.floor(t / SEASON_SECS) % 4;
        const f = b.field;
        const soil = new THREE.Color(0x6b4f33), green = new THREE.Color(0x6f9a3a), gold = new THREE.Color(0xd8b24a), stubble = new THREE.Color(0xa08a5a);
        let c: THREE.Color;
        if (!built) c = new THREE.Color(0x7a6a48);
        else if (season === 0) c = soil.clone().lerp(green, f.planted * 0.35);
        else if (season === 1) c = soil.clone().lerp(green, 0.35 + f.planted * 0.6);
        else if (season === 2) c = f.yieldTotal ? stubble.clone().lerp(gold, f.remaining / f.yieldTotal) : soil;
        else c = soil;
        v.fieldMat.color.copy(c);
      }
    }
    for (const [id, v] of this.views) if (!list.some((b) => b.id === id)) { this.root.remove(v.group); this.views.delete(id); }
  }

  /** What extra building modules need to draw with the town's look. */
  private meshCtx(body: THREE.Group, view: BView, w: number, d: number, famColor: string | null): MeshCtx {
    const box = (sx: number, sy: number, sz: number, mat: THREE.Material, x = 0, y = sy / 2, z = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
    };
    const roof = (sx: number, sz: number, h: number, y: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(sx, sz) / 2 * 1.06, h, 4, 1), mat);
      m.rotation.y = Math.PI / 4;
      m.scale.set(sx / Math.max(sx, sz), 1, sz / Math.max(sx, sz));
      m.position.y = y + h / 2; m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
    };
    return {
      body, view, w, d, box, roof, doorAt: (h) => box(0.9, h, 0.1, doorMat, 0, h / 2, d / 2 - 0.25),
      mats: { wall: wallMat, wallDark: wallDarkMat, thatch: thatchMat, wood: woodMat, door: doorMat, smoke: smokeMat },
      roofMat: (c) => this.roofMat(c), famColor, withSnow,
    };
  }

  private makeBuilding(b: Building, famColor: string | null): BView {
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.position.set(b.x, 0, b.z);
    group.rotation.y = (b.rot * Math.PI) / 2;
    const def = DEFS[b.kind];
    const w = def.w, d = def.d; // local (unrotated) size
    const view: BView = { group, body, scaffold: null!, kind: b.kind, fam: b.familyId };
    const box = (sx: number, sy: number, sz: number, mat: THREE.Material, x = 0, y = sy / 2, z = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
    };
    const roof = (sx: number, sz: number, h: number, y: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(sx, sz) / 2 * 1.06, h, 4, 1), mat);
      m.rotation.y = Math.PI / 4;
      m.scale.set(sx / Math.max(sx, sz), 1, sz / Math.max(sx, sz));
      m.position.y = y + h / 2; m.castShadow = true; m.receiveShadow = true; body.add(m); return m;
    };
    const doorAt = (h: number) => box(0.9, h, 0.1, doorMat, 0, h / 2, d / 2 - 0.25);

    switch (b.kind) {
      case 'house': {
        box(w - 1.2, 2.5, d - 1.6, wallMat);
        roof(w - 0.9, d - 1.3, 2.2, 2.5, famColor ? this.roofMat(famColor) : thatchMat);
        doorAt(1.5);
        const garden = new THREE.Mesh(new THREE.PlaneGeometry(w - 1, 1.6), gardenMat);
        garden.rotation.x = -Math.PI / 2; garden.position.set(0, 0.03, -d / 2 + 0.6); garden.receiveShadow = true;
        body.add(garden);
        break;
      }
      case 'storehouse':
        box(w - 0.6, 2.4, d - 1.2, wallDarkMat);
        roof(w - 0.3, d - 0.9, 1.6, 2.4, thatchMat);
        doorAt(1.8);
        for (let i = 0; i < 4; i++) box(0.8, 0.8, 0.8, woodMat, -w / 2 + 0.9 + i * 0.95, 0.4, d / 2 - 0.3);
        break;
      case 'bakehouse': {
        box(w - 0.8, 2.6, d - 1.2, wallMat);
        roof(w - 0.5, d - 0.9, 2, 2.6, famColor ? this.roofMat(famColor) : this.roofMat('#b5652f'));
        box(0.8, 2.2, 0.8, wallDarkMat, w / 2 - 1.3, 4.0, -0.6);
        doorAt(1.6);
        view.smoke = [];
        for (let i = 0; i < 4; i++) {
          const s = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 5), smokeMat.clone());
          s.position.set(w / 2 - 1.3, 5.2, -0.6); body.add(s); view.smoke.push(s);
        }
        break;
      }
      case 'mill': {
        box(3.4, 5, 3.4, wallMat);
        roof(3.8, 3.8, 2, 5, thatchMat);
        doorAt(1.6);
        const sails = new THREE.Group();
        sails.position.set(0, 4.6, 1.9);
        for (let i = 0; i < 4; i++) {
          const arm = new THREE.Mesh(new THREE.BoxGeometry(0.25, 4.2, 0.08), woodMat);
          arm.position.y = 2.1;
          const holder = new THREE.Group(); holder.rotation.z = (i * Math.PI) / 2; holder.add(arm);
          const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3, 0.04), new THREE.MeshStandardMaterial({ color: 0xe9dfc8 }));
          cloth.position.set(0.55, 2.4, 0); holder.add(cloth);
          arm.castShadow = cloth.castShadow = true;
          sails.add(holder);
        }
        body.add(sails);
        view.sails = sails;
        break;
      }
      case 'woodcutter':
        box(w - 1.2, 2, d - 1.4, wallDarkMat);
        roof(w - 0.9, d - 1.1, 1.4, 2, thatchMat);
        doorAt(1.4);
        for (let i = 0; i < 3; i++) {
          const log = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 1.8, 6), woodMat);
          log.rotation.z = Math.PI / 2; log.position.set(-0.3 + (i % 2) * 0.25, 0.25 + i * 0.42, d / 2 - 0.1 + 0.4);
          log.castShadow = true; body.add(log);
        }
        break;
      default:
        // Buildings from the tools chain and services draw themselves in their own modules.
        makeIndustryMesh(b, this.meshCtx(body, view, w, d, famColor)) || makeServiceMesh(b, this.meshCtx(body, view, w, d, famColor));
        break;
      case 'field': {
        const mat = withSnow(new THREE.MeshStandardMaterial({ color: 0x6b4f33, roughness: 1, map: stripes }));
        stripes.repeat.set(1, 3);
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
        plane.rotation.x = -Math.PI / 2; plane.position.y = 0.04; plane.receiveShadow = true;
        body.add(plane);
        view.fieldMat = mat;
        break;
      }
    }
    const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, b.kind === 'field' ? 0.3 : 3, d));
    view.scaffold = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ color: 0xffe0a0 }));
    view.scaffold.position.y = b.kind === 'field' ? 0.15 : 1.5;
    group.add(view.scaffold);
    return view;
  }

  // ------------------------------------------------------------ roads
  /** Desire-path wear from the sim (PATHS TEAM): paint worn cells into the road texture. */
  setWear(_n: number, _data: Uint8Array) { /* paths team */ }

  syncRoads(roads: Road[]) {
    const key = roads.map((r) => r.id).join(',');
    if (key === this.roadKey) return;
    this.roadKey = key;
    // All roads are painted into one ground texture with round joins and caps: crossings and corners merge
    // into a single surface instead of strips stacked on top of each other.
    if (!this.roadCanvas) {
      this.roadCanvas = document.createElement('canvas');
      this.roadCanvas.width = this.roadCanvas.height = MAP_HALF * 2 * ROAD_PX;
      this.roadTex = new THREE.CanvasTexture(this.roadCanvas);
      this.roadTex.colorSpace = THREE.SRGBColorSpace;
      this.roadTex.anisotropy = 4;
      const mat = new THREE.MeshStandardMaterial({ map: this.roadTex, alphaTest: 0.5, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2), mat);
      plane.rotation.x = -Math.PI / 2; plane.position.y = 0.03; plane.receiveShadow = true;
      this.roadsGroup.add(plane);
    }
    const c = this.roadCanvas.getContext('2d')!;
    c.clearRect(0, 0, this.roadCanvas.width, this.roadCanvas.height);
    c.lineJoin = 'round'; c.lineCap = 'round';
    const lines = roads.map((r) => smoothRoad(r.pts).map(([x, z]) => [(x + MAP_HALF) * ROAD_PX, (z + MAP_HALF) * ROAD_PX]));
    const stroke = (w: number, color: string) => {
      c.strokeStyle = color; c.lineWidth = w * ROAD_PX;
      for (const l of lines) { c.beginPath(); l.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
    };
    stroke(2.9, '#6f5a42'); // worn edges first, under every road
    stroke(2.3, '#8a7255');
    stroke(0.9, '#937b5d'); // the trodden middle
    this.roadTex!.needsUpdate = true;
  }

  showRoadPreview(pts: number[] | null) {
    if (this.preview) { this.root.remove(this.preview); this.preview.geometry.dispose(); this.preview = null; }
    if (pts && pts.length >= 4) {
      this.preview = new THREE.Mesh(ribbon(pts, 2.4, 0.06), roadPreviewMat);
      this.root.add(this.preview);
    }
  }

  // ------------------------------------------------------------ placement ghost
  showGhost(kind: Kind | null, x = 0, z = 0, rot = 0, ok = true) {
    if (!kind) { if (this.ghost) { this.root.remove(this.ghost); this.ghost = null; } return; }
    if (!this.ghost || this.ghost.userData.kind !== kind) {
      if (this.ghost) this.root.remove(this.ghost);
      const def = DEFS[kind];
      const g = new THREE.Group();
      const h = kind === 'field' ? 0.3 : 2.5;
      const m = new THREE.Mesh(new THREE.BoxGeometry(def.w, h, def.d), ghostOk);
      m.position.y = h / 2;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 3), ghostOk);
      arrow.rotation.x = Math.PI / 2; arrow.position.set(0, 0.3, def.d / 2 + 1.2);
      g.add(m, arrow);
      g.userData = { kind, parts: [m, arrow] };
      this.ghost = g;
      this.root.add(g);
    }
    this.ghost.position.set(x, 0, z);
    this.ghost.rotation.y = (rot * Math.PI) / 2;
    for (const p of this.ghost.userData.parts as THREE.Mesh[]) p.material = ok ? ghostOk : ghostBad;
  }

  // ------------------------------------------------------------ villagers
  onFrame(ids: Int32Array, pos: Float32Array) {
    this.prev = this.curr; this.prevIds = this.ids;
    this.curr = pos; this.ids = ids;
    this.lastAt = performance.now();
  }

  updateVillagers(now: number) {
    const curr = this.curr, ids = this.ids;
    if (!curr || !ids) return;
    const alpha = Math.min(1, (now - this.lastAt) / 50);
    const same = this.prev && this.prevIds && this.prevIds.length === ids.length && this.prevIds.every((v, i) => v === ids[i]);
    const p = same ? this.prev! : curr;
    const tmp = new THREE.Object3D();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    const bob = Math.sin(now / 300) * 0.12;
    let n = 0;
    const seen = new Set<number>();
    const col = new THREE.Color();
    for (let i = 0; i < ids.length && n < MAX_VILLAGERS; i++) {
      const o = i * FRAME_STRIDE;
      const x = p[o] + (curr[o] - p[o]) * alpha, z = p[o + 1] + (curr[o + 1] - p[o + 1]) * alpha;
      const flags = curr[o + 3];
      const visible = (flags & FLAG_VISIBLE) !== 0;
      const id = ids[i];
      seen.add(id);
      let v = this.positions.get(id);
      if (!v) { v = new THREE.Vector3(); this.positions.set(id, v); }
      v.set(x, visible ? 0 : -100, z);
      tmp.position.set(x, 0, z);
      tmp.rotation.set(0, curr[o + 2], 0);
      tmp.scale.setScalar(1);
      tmp.updateMatrix();
      this.bodies.setMatrixAt(n, visible ? tmp.matrix : zero);
      this.heads.setMatrixAt(n, visible ? tmp.matrix : zero);
      this.bodies.setColorAt(n, this.famColor.get(this.villagerFam.get(id) ?? 0) ?? col.set(0x777777));
      const carry = (flags >> 2) & 15;
      this.loads.setMatrixAt(n, visible && carry ? tmp.matrix : zero);
      if (carry) this.loads.setColorAt(n, col.set(CARRY_COLORS[carry]));
      tmp.position.y = bob; tmp.updateMatrix();
      this.marks.setMatrixAt(n, visible && flags & FLAG_NOTABLE ? tmp.matrix : zero);
      if (id === this.selected) { this.ring.position.set(x, 0.06, z); this.ring.visible = visible; }
      n++;
    }
    for (const id of [...this.positions.keys()]) if (!seen.has(id)) this.positions.delete(id);
    if (this.selected != null && !seen.has(this.selected)) this.ring.visible = false;
    for (const m of [this.bodies, this.heads, this.loads, this.marks]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

/** Flat ribbon along a smoothed polyline. */
const ROAD_PX = 10; // road texture pixels per metre
/** A road's drawn line: the same centripetal curve the preview ribbon uses. */
function smoothRoad(pts: number[]): [number, number][] {
  const v3: THREE.Vector3[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) v3.push(new THREE.Vector3(pts[i], 0, pts[i + 1]));
  if (v3.length < 3) return v3.map((p) => [p.x, p.z]);
  let len = 0;
  for (let i = 1; i < v3.length; i++) len += v3[i].distanceTo(v3[i - 1]);
  return new THREE.CatmullRomCurve3(v3, false, 'centripetal').getSpacedPoints(Math.max(2, Math.ceil(len / 0.8))).map((p) => [p.x, p.z]);
}

function ribbon(pts: number[], width: number, y: number) {
  const v3: THREE.Vector3[] = [];
  for (let i = 0; i + 1 < pts.length; i += 2) v3.push(new THREE.Vector3(pts[i], y, pts[i + 1]));
  let len = 0;
  for (let i = 1; i < v3.length; i++) len += v3[i].distanceTo(v3[i - 1]);
  const curve = new THREE.CatmullRomCurve3(v3, false, 'centripetal');
  const n = Math.max(2, Math.ceil(len / 0.8));
  const sp = curve.getSpacedPoints(n);
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < sp.length; i++) {
    const a = sp[Math.max(0, i - 1)], b = sp[Math.min(sp.length - 1, i + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    const nx = -dz / l * width / 2, nz = dx / l * width / 2;
    pos.push(sp[i].x + nx, y, sp[i].z + nz, sp[i].x - nx, y, sp[i].z - nz);
    if (i) { const k = i * 2; idx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // normals may face down depending on winding; force up
  const nrm = g.getAttribute('normal');
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  return g;
}

export function rectOf(kind: Kind, x: number, z: number, rot: number) {
  const [w, d] = footprint(kind, rot);
  return { x, z, w, d };
}
