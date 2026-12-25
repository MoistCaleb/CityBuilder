// Draws what the simulation describes: buildings, fields, roads and villagers.
import { PathEdges, patchPathMaterial } from './pathDetail';
import * as THREE from 'three';
import { DAY_SECS, DEFS, MAP_HALF, footprint, insideFoot, SEASON_SECS } from '../sim/data';
import type { Building, Family, Kind, Road } from '../sim/types';
import { FLAG_CART, FLAG_CHILD, FLAG_NOTABLE, FLAG_VISIBLE, FLAG_YOUTH, FRAME_STRIDE } from '../sim/types';
import { snowUniform, withSnow } from './world';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const mergeGeos = (g: THREE.BufferGeometry[]) => mergeGeometries(g.map((x) => x.toNonIndexed()))!;
import { PATH_OFF_BYTE, PATH_ON_BYTE, ROAD_BYTE } from '../sim/paths';
import { makeIndustryMesh, updateIndustryMesh } from './industryMeshes';
import { makeHouse } from './houses';
import { KIT_BUILD, KIT_UPDATE } from './kit/registry';
import { makeServiceMesh, updateServiceMesh } from './serviceMeshes';
import { ArmyView } from './army';
import { People, type PersonInfo } from './people';

const MAX_VILLAGERS = 1500;
const flameMat = new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.6, transparent: true, opacity: 0.85, depthWrite: false });
const flameCoreMat = new THREE.MeshStandardMaterial({ color: 0xffd060, emissive: 0xffb020, emissiveIntensity: 2, transparent: true, opacity: 0.9, depthWrite: false });
const fireSmokeMat = new THREE.MeshStandardMaterial({ color: 0x2a2420, roughness: 1, transparent: true, opacity: 0.7, depthWrite: false });
const CARRY_COLORS = [0, 0xc8904a, 0xf0ead8, 0xd9b648, 0x6b4a2e, 0x7aa03a, 0x8a4a3a, 0x2a2622, 0x7c8590, 0x9aa3ad, 0xb4ad9e];

/** What people carry, by shape: each carried good (CARRY_CODES) is drawn as one of these, in the good's colour. */
type LoadShape = { geo: () => THREE.BufferGeometry; fixed?: number; codes: number[] };
const LOAD_SHAPES: LoadShape[] = [
  // A sack on the shoulder: grain (sacking), flour (pale), charcoal (black).
  { codes: [2, 3, 7], geo: () => new THREE.IcosahedronGeometry(0.27, 1).scale(1.05, 0.85, 1.25).translate(0.2, 1.38, -0.05) },
  // Logs over the shoulder.
  { codes: [4], geo: () => mergeGeos([0, 1, 2].map((i) => new THREE.CylinderGeometry(0.085, 0.085, 1.15, 7).rotateX(Math.PI / 2).translate(0.2 + (i === 2 ? 0.08 : i * 0.16 - 0.08), 1.32 + (i === 2 ? 0.14 : 0), 0))) },
  // A basket held in front (wicker, fixed colour) ...
  { codes: [1, 5], fixed: 0x8b6a3e, geo: () => new THREE.CylinderGeometry(0.25, 0.19, 0.22, 9, 1, true).translate(0, 0.86, 0.3) },
  // ... and what's in it: loaves or vegetables, heaped.
  { codes: [1, 5], geo: () => mergeGeos([[-0.08, 0.02], [0.09, -0.04], [0, 0.08]].map(([x, z]) => new THREE.SphereGeometry(0.11, 6, 4).scale(1, 0.75, 1.3).translate(x, 0.98, 0.3 + z))) },
  // Ore: a lump hugged to the chest.
  { codes: [6], geo: () => new THREE.DodecahedronGeometry(0.22).translate(0, 1.0, 0.28) },
  // Stone: a squared block hugged to the chest.
  { codes: [10], geo: () => new THREE.BoxGeometry(0.4, 0.28, 0.3).translate(0, 0.98, 0.3) },
  // Iron: two bars on the shoulder.
  { codes: [8], geo: () => mergeGeos([0, 1].map((i) => new THREE.BoxGeometry(0.11, 0.08, 0.75).translate(0.2 + i * 0.12, 1.36, 0))) },
  // Tools: a bundle of handles with iron heads, slung over the shoulder.
  // (the handles lean back over the shoulder; each iron head sits on its handle's upper end)
  { codes: [9], geo: () => mergeGeos([new THREE.CylinderGeometry(0.04, 0.04, 1.1, 5).rotateX(-1.1).translate(0.2, 1.25, 0), new THREE.BoxGeometry(0.3, 0.1, 0.12).translate(0.2, 1.5, -0.5),
    new THREE.CylinderGeometry(0.04, 0.04, 1.0, 5).rotateX(-1.25).translate(0.28, 1.22, 0.03), new THREE.BoxGeometry(0.1, 0.22, 0.1).translate(0.28, 1.4, -0.44)]) },
];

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
const fieldBankMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 1 }), 0, { cover: 0.35 });

export interface BView {
  group: THREE.Group;
  body: THREE.Group;
  wallSig?: string; // palisade: what its mesh was built from (rebuilt when the ring or gates change)
  yard?: string | null; // houses: the family's backyard, drawn behind the house (rebuilt when it changes)
  scaffold: THREE.LineSegments;
  sails?: THREE.Object3D;
  smoke?: THREE.Mesh[];
  smokeY?: number; // where the smoke starts (default: the bakehouse chimney)
  fieldMat?: THREE.MeshStandardMaterial;
  kind: Kind;
  fam: number | null;
  flames?: THREE.Group; // while it burns (fire.ts)
  owner?: number | null; // houses: the landlord family, when it isn't the family living there (a pennant in its colour)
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
  /** Grass tufts and stones along the paths (pathDetail.ts), and what they were built from. */
  private edges = new PathEdges();
  private pathField: Float32Array | null = null;
  private lastBuildings: Building[] = [];
  private roadCanvas: HTMLCanvasElement | null = null;
  private roadTex: THREE.CanvasTexture | null = null;
  private roadKey = '';
  private roadLines: [number, number][][] = [];
  /** Desire paths: the path and worn-road raster (WEAR_PX per metre) and its fixed edge noise. */
  private roadMat: THREE.MeshStandardMaterial | null = null;
  private wearCanvas: HTMLCanvasElement | null = null;
  private wearNoise: Float32Array | null = null;
  private wearImg: ImageData | null = null;
  private preview: THREE.Mesh | null = null;
  private ghost: THREE.Group | null = null;
  // villagers
  private people: People;
  private loads: THREE.InstancedMesh[] = [];
  private marks: THREE.InstancedMesh;
  private carts: THREE.InstancedMesh;
  /** Houses with someone living in them, and whether the town is out of firewood (set from each state). */
  hearths: { lived: Set<number>; cold: boolean } = { lived: new Set(), cold: false };
  /** Buildings on fire and how hot (0..1), set from each state. */
  fires = new Map<number, number>();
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
  private sel: number | null = null;
  /** The villager with the selection ring (null: none; the ring hides at once, not at the next frame). */
  get selected() { return this.sel; }
  set selected(id: number | null) { this.sel = id; if (id == null) this.ring.visible = false; }

  /** Enemy soldiers in the town: an army marching in, a siege camp, raiders (army.ts). */
  readonly army: ArmyView;
  constructor(scene: THREE.Scene, private onNewBuilding: (b: Building) => void) {
    scene.add(this.root, this.roadsGroup);
    const markGeo = new THREE.OctahedronGeometry(0.28); markGeo.translate(0, 2.6, 0);
    this.people = new People(scene, MAX_VILLAGERS + 32);
    this.army = new ArmyView(scene, this.people);
    this.loads = LOAD_SHAPES.map((sh) => new THREE.InstancedMesh(sh.geo(), new THREE.MeshStandardMaterial({ roughness: 0.9, color: sh.fixed ?? 0xffffff }), MAX_VILLAGERS));
    this.marks = new THREE.InstancedMesh(markGeo, new THREE.MeshStandardMaterial({ color: 0xffd25a, emissive: 0x8a6400, emissiveIntensity: 0.6 }), MAX_VILLAGERS);
    // A trader's handcart: a box bed on two wheels with shafts forward, drawn behind the trader.
    const cartParts = [new THREE.BoxGeometry(1.1, 0.45, 1.3).translate(0, 0.75, -1.35), new THREE.BoxGeometry(0.9, 0.35, 1.0).translate(0, 1.1, -1.35),
      new THREE.CylinderGeometry(0.42, 0.42, 0.12, 10).rotateZ(Math.PI / 2).translate(0.62, 0.42, -1.35), new THREE.CylinderGeometry(0.42, 0.42, 0.12, 10).rotateZ(Math.PI / 2).translate(-0.62, 0.42, -1.35),
      new THREE.BoxGeometry(0.07, 0.07, 1.0).translate(0.35, 0.8, -0.3), new THREE.BoxGeometry(0.07, 0.07, 1.0).translate(-0.35, 0.8, -0.3)];
    this.carts = new THREE.InstancedMesh(mergeGeos(cartParts), new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 }), 48);
    this.carts.castShadow = true;
    for (const m of [...this.loads, this.marks, this.carts]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
    for (const m of this.loads) m.castShadow = true;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 24), new THREE.MeshBasicMaterial({ color: 0xffe08a, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    scene.add(this.ring);
  }

  private famHex = new Map<number, string>();
  setFamilies(fams: Family[]) {
    for (const f of fams) this.famHex.set(f.id, f.color);
    for (const f of fams) if (!this.famColor.has(f.id)) this.famColor.set(f.id, new THREE.Color(f.color));
  }
  setVillagerFamilies(list: PersonInfo[]) {
    for (const v of list) this.villagerFam.set(v.id, v.familyId);
    this.people.setInfo(list);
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
    this.lastBuildings = list;
    for (const b of list) {
      let v = this.views.get(b.id);
      const famColor = fams.find((f) => f.id === b.familyId)?.color ?? null;
      const owner = b.kind === 'house' && b.ownerId != null && b.ownerId !== b.familyId ? b.ownerId : null;
      const wallSig = b.kind === 'palisade' ? JSON.stringify([b.ring, b.gates, b.wet, b.x, b.z, b.stone == null ? null : Math.round(b.stone * 20)]) : null;
      if (v && wallSig != null && v.wallSig !== wallSig) { this.root.remove(v.group); this.views.delete(b.id); v = undefined; }
      if (v && v.kind === 'house' && (v.fam !== b.familyId || (v.owner ?? null) !== owner || (v.yard ?? null) !== (b.yard ?? null))) { this.root.remove(v.group); this.views.delete(b.id); v = undefined; }
      if (!v) {
        v = this.makeBuilding(b, famColor);
        if (wallSig != null) v.wallSig = wallSig;
        this.views.set(b.id, v);
        this.root.add(v.group);
        this.onNewBuilding(b);
      }
      const built = b.built >= 1;
      v.scaffold.visible = !built && b.kind !== 'palisade';
      v.body.scale.y = built ? 1 : 0.12 + 0.88 * b.built;
      const working = t - b.lastWork < 1.5;
      if (v.sails && working) v.sails.rotation.z -= 0.04;
      // Houses: a lived-in hearth smokes all winter and at mealtimes otherwise; a cold one doesn't, when firewood runs out.
      let lit = working || (t - b.lastWork < 6);
      if (b.kind === 'house') {
        const dayT = (t % DAY_SECS) / DAY_SECS, winter = Math.floor(t / SEASON_SECS) % 4 === 3;
        lit = built && this.hearths.lived.has(b.id) && !(winter && this.hearths.cold) && (winter || (dayT > 0.22 && dayT < 0.3) || (dayT > 0.68 && dayT < 0.78));
      }
      if (v.smoke) v.smoke.forEach((m, i) => {
        const p = ((t * 0.35 + i / v!.smoke!.length) % 1);
        m.visible = lit;
        m.position.y = (v!.smokeY ?? 5.2) + p * 3.5;
        m.scale.setScalar(0.4 + p * 0.9);
        (m.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - p);
      });
      this.updateFlames(b, v, t);
      updateIndustryMesh(b, v, t);
      updateServiceMesh(b, v, t);
      KIT_UPDATE[b.kind]?.(b, v, t);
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

  /** Flames licking out of a burning building, and a column of black smoke: both grow with the heat. */
  private updateFlames(b: Building, v: BView, t: number) {
    const heat = this.fires.get(b.id);
    if (heat == null) { if (v.flames) { v.group.remove(v.flames); v.flames = undefined; } return; }
    if (!v.flames) {
      const g = new THREE.Group();
      const [w, d] = [DEFS[b.kind].w, DEFS[b.kind].d];
      for (let i = 0; i < 9; i++) {
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.8, 5), i % 3 ? flameMat : flameCoreMat);
        f.position.set((((i * 37) % 10) / 10 - 0.5) * (w - 1.5), 2.2, (((i * 53) % 10) / 10 - 0.5) * (d - 1.5));
        f.userData.k = i; g.add(f);
      }
      for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 5), fireSmokeMat.clone()); s.userData.k = i; s.userData.smoke = true; g.add(s); }
      v.flames = g; v.group.add(g);
    }
    for (const m of v.flames.children as THREE.Mesh[]) {
      const k = m.userData.k as number;
      if (m.userData.smoke) {
        const p = (t * 0.3 + k / 6) % 1;
        m.position.set(Math.sin(k * 2.1) * 0.8 + p * 1.5, 3 + p * (5 + 6 * heat), Math.cos(k * 1.7) * 0.8);
        m.scale.setScalar((0.6 + p * 1.8) * (0.5 + heat));
        (m.material as THREE.MeshStandardMaterial).opacity = 0.75 * (1 - p);
      } else {
        const flick = 0.75 + 0.35 * Math.sin(t * 9 + k * 1.9) + 0.15 * Math.sin(t * 23 + k);
        m.scale.set(0.6 + heat, (0.5 + 1.6 * heat) * flick, 0.6 + heat);
        m.position.y = 1.4 + 1.2 * heat + 0.5 * m.scale.y;
      }
    }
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
    const owner = b.kind === 'house' && b.ownerId != null && b.ownerId !== b.familyId ? b.ownerId : null;
    const view: BView = { group, body, scaffold: null!, kind: b.kind, fam: b.familyId, owner, yard: b.yard ?? null };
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

    const kitBuild = b.kind !== 'house' && b.kind !== 'field' ? KIT_BUILD[b.kind] : undefined;
    if (kitBuild) kitBuild(b, this.meshCtx(body, view, w, d, famColor));
    else switch (b.kind) {
      case 'house': {
        // The kit-built cottage (houses.ts): varies by id; the family shows on its door, shutters, wash and ridge.
        const out = makeHouse(b, body, famColor);
        const [cx, cy, cz] = out.smoke;
        view.smoke = []; view.smokeY = cy;
        for (let i = 0; i < 3; i++) {
          const s = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 5), smokeMat.clone());
          s.position.set(cx, cy, cz); s.visible = false; body.add(s); view.smoke.push(s);
        }
        // Let to tenants: the landlord's pennant at the front corner of the plot.
        if (owner != null && this.famHex.has(owner)) {
          box(0.08, 2.6, 0.08, woodMat, -w / 2 + 0.3, 1.3, d / 2 - 0.3);
          const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5), new THREE.MeshStandardMaterial({ color: this.famHex.get(owner)!, side: THREE.DoubleSide, roughness: 0.9 }));
          flag.position.set(-w / 2 + 0.7, 2.3, d / 2 - 0.3); flag.castShadow = true; body.add(flag);
        }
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
        // Snow lies in the furrows and leaves the ridges showing, so a field still reads in winter.
        const mat = withSnow(new THREE.MeshStandardMaterial({ color: 0x6b4f33, roughness: 1, map: stripes }), 0, { rows: true, cover: 0.9 });
        stripes.repeat.set(1, 3);
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
        plane.rotation.x = -Math.PI / 2; plane.position.y = 0.04; plane.receiveShadow = true;
        body.add(plane);
        // A low earth bank round the edge: the field's outline, summer and winter (snow only dusts it).
        for (const [bw, bd, bx, bz] of [[w + 0.3, 0.3, 0, d / 2], [w + 0.3, 0.3, 0, -d / 2], [0.3, d, w / 2, 0], [0.3, d, -w / 2, 0]]) {
          const bank = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.16, bd), fieldBankMat);
          bank.position.set(bx, 0.08, bz); bank.receiveShadow = true; body.add(bank);
        }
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
  /**
   * Desire paths (PATHS TEAM). Wear from the sim, one byte per 1 m cell (see paths.ts): trodden paths are painted as
   * soft, ragged dirt and worn roads as packed road earth with a darker rim, both from blurred fields upsampled with a
   * little fixed noise on the edges, so they look trodden rather than laid out on a grid. One raster, drawn into the
   * road texture between the laid roads' rims and their surface, so worn and laid roads join as one surface.
   * Redrawn only when new wear arrives (every few seconds at most).
   */
  setWear(n: number, data: Uint8Array) {
    if (n !== MAP_HALF * 2 || data.length !== n * n) return;
    const nn = n * n;
    const pv = new Float32Array(nn), rv = new Float32Array(nn), tmp = new Float32Array(nn);
    let any = false, i0b = n, i1b = -1, j0b = n, j1b = -1; // bounding box of worn cells: only that part is painted
    for (let k = 0; k < nn; k++) {
      const b = data[k];
      if (!b) continue;
      any = true;
      const ci = k % n, cj = (k / n) | 0;
      if (ci < i0b) i0b = ci; if (ci > i1b) i1b = ci; if (cj < j0b) j0b = cj; if (cj > j1b) j1b = cj;
      if (b >= ROAD_BYTE) { pv[k] = 1; rv[k] = 1; } else pv[k] = smooth(PATH_OFF_BYTE * 0.5, PATH_ON_BYTE * 3, b);
    }
    if (!any) { this.wearCanvas = null; this.pathField = null; this.rebuildEdges(); this.redrawGround(); return; }
    blur121(pv, tmp, n, 1); blur121(rv, tmp, n, 2); // paths: thin lines must still show; roads: wider and rounder
    this.pathField = pv; this.rebuildEdges();
    // Upsample (bilinear) to WEAR_PX per metre.
    const W = n * WEAR_PX;
    if (!this.wearCanvas) { this.wearCanvas = document.createElement('canvas'); this.wearCanvas.width = this.wearCanvas.height = W; }
    this.wearNoise ??= wearNoise(W);
    const cx = this.wearCanvas.getContext('2d')!;
    this.wearImg ??= cx.createImageData(W, W);
    const img = this.wearImg, px = img.data, noise = this.wearNoise;
    px.fill(0);
    const box = (c: number) => Math.max(0, Math.min(W, c * WEAR_PX)); // the blur reaches 2 cells out; bilinear one more
    const y0 = box(j0b - 3), y1 = box(j1b + 4), x0 = box(i0b - 3), x1 = box(i1b + 4);
    for (let y = y0; y < y1; y++) {
      const fy = (y + 0.5) / WEAR_PX - 0.5, j0 = Math.max(0, Math.min(n - 2, Math.floor(fy))), ty = Math.max(0, Math.min(1, fy - j0));
      for (let x = x0; x < x1; x++) {
        const fx = (x + 0.5) / WEAR_PX - 0.5, i0 = Math.max(0, Math.min(n - 2, Math.floor(fx))), tx = Math.max(0, Math.min(1, fx - i0));
        const k = j0 * n + i0;
        const p0 = pv[k] + (pv[k + 1] - pv[k]) * tx, p1 = pv[k + n] + (pv[k + n + 1] - pv[k + n]) * tx;
        const p = p0 + (p1 - p0) * ty;
        if (p < 0.05) continue;
        const q = y * W + x, nz = noise[q];
        // Trodden earth: ragged edge, stronger where more worn.
        let a = smooth(0.09, 0.24, p + 0.06 * nz) * Math.min(0.8, 0.25 + 0.9 * p);
        const shade = 1 - 0.08 * nz;
        let r = PATH_RGB[0] * shade, g = PATH_RGB[1] * shade, bl = PATH_RGB[2] * shade;
        const r0 = rv[k] + (rv[k + 1] - rv[k]) * tx, r1 = rv[k + n] + (rv[k + n + 1] - rv[k + n]) * tx;
        const rr = r0 + (r1 - r0) * ty;
        if (rr > 0.1) {
          // Worn road: a darker rim, then the packed surface (the laid roads' colours).
          const rim = smooth(0.15, 0.19, rr + 0.03 * nz), top = smooth(0.23, 0.27, rr + 0.03 * nz);
          const cr = RIM_RGB[0] + (TOP_RGB[0] - RIM_RGB[0]) * top, cg = RIM_RGB[1] + (TOP_RGB[1] - RIM_RGB[1]) * top, cb = RIM_RGB[2] + (TOP_RGB[2] - RIM_RGB[2]) * top;
          // Wheel ruts: two darker grooves either side of the crown, following the road (bands of equal wear run along it).
          const rut = top * Math.max(0, 1 - Math.abs(rr - 0.46 - 0.02 * nz) / 0.035);
          const crown = top * smooth(0.58, 0.7, rr);
          const k = (1 - 0.2 * rut) * (1 + 0.05 * crown);
          const cr2 = cr * k, cg2 = cg * k, cb2 = cb * k;
          const na = rim + a * (1 - rim);
          if (na > 0) { r = (cr2 * rim + r * a * (1 - rim)) / na; g = (cg2 * rim + g * a * (1 - rim)) / na; bl = (cb2 * rim + bl * a * (1 - rim)) / na; }
          a = na;
        }
        if (a <= 0.004) continue;
        const o = q * 4;
        px[o] = r; px[o + 1] = g; px[o + 2] = bl; px[o + 3] = a * 255;
      }
    }
    cx.putImageData(img, 0, 0);
    this.redrawGround();
  }

  syncRoads(roads: Road[]) {
    const key = roads.map((r) => r.id).join(',');
    if (key === this.roadKey) return;
    this.roadKey = key;
    this.roadLines = roads.map((r) => smoothRoad(r.pts).map(([x, z]) => [(x + MAP_HALF) * ROAD_PX, (z + MAP_HALF) * ROAD_PX] as [number, number]));
    this.rebuildEdges();
    this.redrawGround();
  }

  /** Per frame: draw only the meadow grass near where the camera looks (pathDetail.ts). */
  cullGrass(cam: THREE.Camera, target: THREE.Vector3) { this.edges.meadow.cull(cam, target); }

  /** Tufts and stones along the paths' edges and the laid roads' verges (not inside buildings). */
  private rebuildEdges() {
    const bs = this.lastBuildings;
    const blocked = (x: number, z: number) => bs.some((b) => Math.abs(b.x - x) < 9 && Math.abs(b.z - z) < 9 && insideFoot(b.kind, b.x, b.z, b.rot, x, z, 0.3));
    this.edges.rebuild(this.pathField, MAP_HALF * 2, MAP_HALF, this.roadLines.map((l) => l.map(([x, y]) => [x / ROAD_PX - MAP_HALF, y / ROAD_PX - MAP_HALF] as [number, number])), blocked);
  }

  /** Paint paths, worn roads and laid roads into the one ground texture. */
  private redrawGround() {
    // All roads are painted into one ground texture with round joins and caps: crossings and corners merge
    // into a single surface instead of strips stacked on top of each other. Worn roads join laid ones the same way.
    if (!this.roadCanvas) {
      this.roadCanvas = document.createElement('canvas');
      this.roadCanvas.width = this.roadCanvas.height = MAP_HALF * 2 * ROAD_PX;
      this.roadTex = new THREE.CanvasTexture(this.roadCanvas);
      this.roadTex.colorSpace = THREE.SRGBColorSpace;
      this.roadTex.anisotropy = 4;
      // Soft path edges: the texture is uploaded premultiplied (so filtering doesn't fringe them dark) and blended as such.
      this.roadTex.premultiplyAlpha = true;
      const mat = new THREE.MeshStandardMaterial({
        map: this.roadTex, transparent: true, depthWrite: false, alphaTest: 0.01,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      patchPathMaterial(mat, MAP_HALF * 2);
      this.roadMat = mat;
      this.roadsGroup.add(this.edges.group);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_HALF * 2, MAP_HALF * 2), mat);
      plane.rotation.x = -Math.PI / 2; plane.position.y = 0.03; plane.receiveShadow = true;
      plane.renderOrder = -1; // ground decal: first of the see-through things
      this.roadsGroup.add(plane);
    }
    const c = this.roadCanvas.getContext('2d')!;
    const S = this.roadCanvas.width;
    c.clearRect(0, 0, S, S);
    c.lineJoin = 'round'; c.lineCap = 'round';
    const stroke = (w: number, color: string) => {
      c.strokeStyle = color; c.lineWidth = w * ROAD_PX;
      for (const l of this.roadLines) { c.beginPath(); l.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
    };
    stroke(2.9, '#6f5a42'); // worn edges first, under every road
    // Desire paths and worn roads go between the laid roads' rims and their surface: where they meet, one surface.
    // Drawn twice: a path meeting a road covers the road's dark rim, so the two join without a seam.
    if (this.wearCanvas) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(this.wearCanvas, 0, 0, S, S); c.drawImage(this.wearCanvas, 0, 0, S, S); }
    stroke(2.3, '#8a7255');
    stroke(0.9, '#937b5d'); // the trodden middle
    // Wheel ruts: two darker grooves 0.6 m either side of the middle.
    c.strokeStyle = 'rgba(78, 60, 42, 0.55)'; c.lineWidth = 0.22 * ROAD_PX;
    for (const l of this.roadLines) for (const side of [-1, 1]) { const o = offsetLine(l, side * 0.6 * ROAD_PX); c.beginPath(); o.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); }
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
      g.renderOrder = 70; // over a map layer (render/layers.ts), which shows while placing services and workshops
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

  updateVillagers(now: number, camera?: THREE.Camera) {
    // In snow, roads and paths are trodden to wet dark mud, so they stand out against the white.
    if (this.roadMat) this.roadMat.color.setRGB(1 - 0.45 * snowUniform.value, 1 - 0.48 * snowUniform.value, 1 - 0.5 * snowUniform.value);
    const curr = this.curr, ids = this.ids;
    if (!curr || !ids) return;
    const alpha = Math.min(1, (now - this.lastAt) / 50);
    const same = this.prev && this.prevIds && this.prevIds.length === ids.length && this.prevIds.every((v, i) => v === ids[i]);
    const p = same ? this.prev! : curr;
    const tmp = new THREE.Object3D();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.people.begin(now, camera);
    const bob = Math.sin(now / 300) * 0.12;
    let n = 0, carts = 0;
    const loadN = this.loads.map(() => 0);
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
      // Children are small, youths in between; what they carry scales with them.
      const scale = flags & FLAG_CHILD ? 0.58 : flags & FLAG_YOUTH ? 0.8 : 1;
      if (visible) this.people.add(id, x, z, curr[o + 2], flags, scale, this.famColor.get(this.villagerFam.get(id) ?? 0) ?? col.set(0x777777));
      tmp.position.set(x, 0, z);
      tmp.rotation.set(0, curr[o + 2], 0);
      tmp.scale.setScalar(scale);
      tmp.updateMatrix();
      const carry = (flags >> 2) & 15;
      const cart = visible && (flags & FLAG_CART) !== 0;
      if (cart && carts < 48) this.carts.setMatrixAt(carts++, tmp.matrix); // goods ride in the cart, not on the shoulder
      if (visible && carry && !cart) LOAD_SHAPES.forEach((sh, si) => {
        if (!sh.codes.includes(carry)) return;
        const m = this.loads[si], k = loadN[si]++;
        m.setMatrixAt(k, this.people.loadMatrix); // on the figure: risen in its stride, bent with it
        if (!sh.fixed) m.setColorAt(k, col.set(CARRY_COLORS[carry]));
      });
      tmp.scale.setScalar(1);
      tmp.position.y = bob - (1 - scale) * 1.1; tmp.updateMatrix(); // over a child's head, lower
      this.marks.setMatrixAt(n, visible && flags & FLAG_NOTABLE ? tmp.matrix : zero);
      if (id === this.selected) { this.ring.position.set(x, 0.06, z); this.ring.visible = visible; }
      n++;
    }
    for (const id of [...this.positions.keys()]) if (!seen.has(id)) this.positions.delete(id);
    if (this.selected == null || !seen.has(this.selected)) this.ring.visible = false;
    this.carts.count = carts; this.carts.instanceMatrix.needsUpdate = true;
    this.loads.forEach((m, i) => { m.count = loadN[i]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    this.army.draw(now);
    this.people.end();
    for (const m of [this.marks]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}

/** Flat ribbon along a smoothed polyline. */
const ROAD_PX = 10; // road texture pixels per metre
const WEAR_PX = 4; // desire-path raster pixels per metre (scaled up smoothly into the road texture)

function smooth(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const PATH_RGB = [140, 118, 88]; // trodden earth
const RIM_RGB = [111, 90, 66]; // = the laid roads' '#6f5a42' rim
const TOP_RGB = [138, 114, 85]; // = their '#8a7255' surface

/** Blur a cell grid in place with [1 2 1] across and down, `passes` times. */
function blur121(v: Float32Array, tmp: Float32Array, n: number, passes: number) {
  for (let pass = 0; pass < passes; pass++) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; tmp[k] = (v[k] * 2 + (i > 0 ? v[k - 1] : 0) + (i < n - 1 ? v[k + 1] : 0)) / 4; }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = j * n + i; v[k] = (tmp[k] * 2 + (j > 0 ? tmp[k - n] : 0) + (j < n - 1 ? tmp[k + n] : 0)) / 4; }
  }
}

/** Smooth value noise in -1..1 (about 1.5 m features), fixed so path edges don't crawl between redraws. */
function wearNoise(W: number) {
  const G = 1.5 * WEAR_PX, gn = Math.ceil(W / G) + 2;
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
  const grid = new Float32Array(gn * gn).map(rnd);
  const out = new Float32Array(W * W);
  for (let y = 0; y < W; y++) {
    const gy = y / G, j = Math.floor(gy), ty = gy - j, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < W; x++) {
      const gx = x / G, i = Math.floor(gx), tx = gx - i, sx = tx * tx * (3 - 2 * tx);
      const a = grid[j * gn + i], b = grid[j * gn + i + 1], c = grid[(j + 1) * gn + i], d = grid[(j + 1) * gn + i + 1];
      out[y * W + x] = a + (b - a) * sx + (c - a + (d - c - b + a) * sx) * sy;
    }
  }
  return out;
}
/** A polyline moved sideways by d (in its own units), for ruts beside a road's middle. */
function offsetLine(l: [number, number][], d: number): [number, number][] {
  return l.map(([x, y], i) => {
    const [ax, ay] = l[Math.max(0, i - 1)], [bx, by] = l[Math.min(l.length - 1, i + 1)];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
    return [x - (dy / len) * d, y + (dx / len) * d];
  });
}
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
