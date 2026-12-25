// Enemy soldiers in the town (main thread only; the sim keeps no positions for them): an army marching in along
// its road for the last part of its march, its camp outside the walls during a siege (tents, a fire, a banner, men
// milling and sentries pacing), and raiders running in to burn a building and out again. Soldiers are drawn with
// the villagers' figures, in their town's colour, in iron caps, with axes when they strike.
import * as THREE from 'three';
import type { Building, TownId, UIState } from '../sim/types';
import { FLAG_VISIBLE, WORK_SHIFT, WORK_SWING } from '../sim/types';
import { MAP_HALF } from '../sim/data';
import { isWater } from '../sim/terrain';
import { inside } from '../sim/walls';
import type { People } from './people';

export const SOLDIER_ID = 9_000_000; // figure ids for soldiers (the People cache keys looks and strides by id)
const MAX_MEN = 28;
export const TOWN_COLOR: Record<TownId, number> = { wulfstead: 0x7a2a22, brackwater: 0x40507a, coldridge: 0x5a5a2e, eastmere: 0x9a7428 };

type V2 = [number, number];
interface Plan { town: TownId; mode: 'march' | 'siege' | 'raid'; men: number; frac: number; camp: V2; edge: V2; dir: V2; target?: V2; age: number; at: number; speed: number }

const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const hash = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

export class ArmyView {
  private plan: Plan | null = null;
  private camp = new THREE.Group();
  private fire: THREE.Mesh;
  private banner: THREE.MeshStandardMaterial;
  private col = new THREE.Color();
  private infoSet = false;
  private ram = new THREE.Group();
  private ladders: THREE.Group[] = [];
  private cleared = '';
  /** Called once per camp: the army clears its ground (trees cut for firewood and tent room). */
  onCamp: (x: number, z: number) => void = () => {};

  constructor(scene: THREE.Scene, private people: People) {
    scene.add(this.camp);
    this.camp.visible = false;
    const canvas = new THREE.MeshStandardMaterial({ color: 0xcfc2a2, roughness: 1, flatShading: true });
    const canvas2 = new THREE.MeshStandardMaterial({ color: 0xb4a27e, roughness: 1, flatShading: true });
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 1, flatShading: true });
    this.banner = new THREE.MeshStandardMaterial({ color: 0x7a2a22, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
    // Tents: ridge tents (a triangle drawn out) round the fire.
    const tri = new THREE.Shape(); tri.moveTo(-1.3, 0); tri.lineTo(1.3, 0); tri.lineTo(0, 1.9); tri.closePath();
    const tentG = new THREE.ExtrudeGeometry(tri, { depth: 3, bevelEnabled: false }).translate(0, 0, -1.5);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.5, r = 6.5;
      const m = new THREE.Mesh(tentG, i % 2 ? canvas2 : canvas);
      m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); m.rotation.y = -a; m.castShadow = true; m.receiveShadow = true;
      this.camp.add(m);
      // the ridge pole (it overhangs the canvas) and the end poles, so the shape reads from any side
      const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.5, 5).rotateX(Math.PI / 2).translate(0, 1.93, 0), wood);
      const ends = [-1.7, 1.7].map((z) => new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 2.0, 5).translate(0, 1.0, z), wood));
      for (const o of [ridge, ...ends]) { o.position.add(m.position); o.rotation.y = m.rotation.y; o.castShadow = true; this.camp.add(o); }
    }
    // The fire: logs and a flickering flame.
    for (let i = 0; i < 5; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.9, 5), wood); l.rotation.z = Math.PI / 2; l.rotation.y = (i / 5) * Math.PI; l.position.y = 0.08; this.camp.add(l); }
    this.fire = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 6), new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff6a10, emissiveIntensity: 1.5, flatShading: true }));
    this.fire.position.y = 0.45; this.camp.add(this.fire);
    // The banner on its pole, toward the town.
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 4.2, 6), wood); pole.position.set(0, 2.1, -3.2); pole.castShadow = true; this.camp.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8, 3, 1), this.banner); flag.position.set(0.62, 3.7, -3.2); flag.name = 'flag'; this.camp.add(flag);
    // Siege works, shown as they are built: a ram (a log slung under a roofed frame on four wheels) on the town side,
    // and ladders laid in the grass beside it.
    const plank = new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 1, flatShading: true });
    const hide = new THREE.MeshStandardMaterial({ color: 0x6e5238, roughness: 1, flatShading: true });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, into: THREE.Object3D) => { const o = new THREE.Mesh(g, m); o.castShadow = true; into.add(o); return o; };
    for (const sx of [-0.75, 0.75]) for (const sz of [-1.3, 1.3]) add(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 10).rotateZ(Math.PI / 2).translate(sx, 0.42, sz), wood, this.ram);
    for (const sx of [-0.68, 0.68]) add(new THREE.BoxGeometry(0.14, 0.14, 3.2).translate(sx, 0.55, 0), plank, this.ram);
    for (const sx of [-0.68, 0.68]) for (const sz of [-1.4, 0, 1.4]) add(new THREE.BoxGeometry(0.12, 1.4, 0.12).translate(sx, 1.25, sz), plank, this.ram);
    for (const s2 of [-1, 1]) { const roof = add(new THREE.BoxGeometry(1.0, 0.08, 3.4), hide, this.ram); roof.position.set(s2 * 0.4, 2.1, 0); roof.rotation.z = s2 * -0.55; }
    add(new THREE.CylinderGeometry(0.22, 0.24, 3.8, 8).rotateX(Math.PI / 2).translate(0, 1.05, -0.3), wood, this.ram); // the log, its iron-capped end forward
    add(new THREE.ConeGeometry(0.26, 0.4, 8).rotateX(-Math.PI / 2).translate(0, 1.05, -2.4), new THREE.MeshStandardMaterial({ color: 0x55585c, roughness: 0.6, flatShading: true }), this.ram);
    this.ram.position.set(-3.5, 0, -7); this.camp.add(this.ram);
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group();
      for (const sx of [-0.25, 0.25]) add(new THREE.BoxGeometry(0.08, 0.08, 5.2).translate(sx, 0, 0), plank, g);
      for (let r = 0; r < 12; r++) add(new THREE.BoxGeometry(0.5, 0.05, 0.05).translate(0, 0, -2.4 + r * 0.42), plank, g);
      g.position.set(3 + i * 0.9, 0.06 + i * 0.09, -7); g.rotation.y = 0.15 * i; this.camp.add(g); this.ladders.push(g);
    }
  }

  /** From each state: where the army is, if it is anywhere near the town. */
  set(s: UIState) {
    const r = s.region;
    const raid = r?.raid, march = r?.march, siege = r?.siege;
    const raiding = raid && raid.age < 30 ? raid : undefined;
    const mode = siege ? 'siege' : raiding ? 'raid' : march && march.frac > 0.55 ? 'march' : null;
    if (!mode || !r) { this.plan = null; this.camp.visible = false; return; }
    const town = (siege?.town ?? (mode === 'raid' ? raid!.town : march!.town)) as TownId;
    const t = r.towns.find((x) => x.id === town);
    if (!t) { this.plan = null; return; }
    const prev = this.plan;
    let dir: V2 = [t.x - 50, t.y - 50];
    const dl = Math.hypot(dir[0], dir[1]) || 1; dir = [dir[0] / dl, dir[1] / dl];
    const camp = prev && prev.town === town ? prev.camp : campSpot(s.buildings, dir);
    const lim = MAP_HALF - 4, centre = townCentre(s.buildings);
    const edge: V2 = [Math.max(-lim, Math.min(lim, centre[0] + dir[0] * 90)), Math.max(-lim, Math.min(lim, centre[1] + dir[1] * 90))];
    this.plan = {
      town, mode, men: Math.min(MAX_MEN, mode === 'raid' ? 8 : siege?.men ?? march?.men ?? 10), frac: march?.frac ?? 1, camp, edge, dir,
      target: raiding ? [raiding.x, raiding.z] : undefined, age: raiding?.age ?? 0, at: performance.now(), speed: Math.max(1, s.speed || 1),
    };
    this.camp.visible = mode === 'siege';
    this.ram.visible = !!siege?.ram;
    this.ladders.forEach((l, i) => { l.visible = i < (siege?.ladders ?? 0); });
    if (mode === 'siege' && this.cleared !== `${camp[0]},${camp[1]}`) { this.cleared = `${camp[0]},${camp[1]}`; this.onCamp(camp[0], camp[1]); }
    this.camp.position.set(camp[0], 0, camp[1]);
    this.camp.rotation.y = Math.atan2(dir[0], dir[1]); // the banner side (-z) faces the town
    this.banner.color.setHex(TOWN_COLOR[town]);
    if (!this.infoSet) {
      this.people.setInfo(Array.from({ length: MAX_MEN }, (_, i) => ({ id: SOLDIER_ID + i, familyId: 0, age: 24 + (i * 7) % 20, male: true, role: 'soldier' })));
      this.infoSet = true;
    }
  }

  private out: [number, number, number, number] | null = null;
  /** A raider: run in from start, strike at the target, run back (30 s). Sets this.out; false once it's over. */
  private raidAt(p: Plan, i: number, now: number, start: V2) {
    const age = p.age + ((now - p.at) / 1000) * p.speed;
    if (age > 30 || !p.target) return false;
    const ang = (i / p.men) * Math.PI * 2 + 0.3, ring: V2 = [p.target[0] + Math.cos(ang) * 3.2, p.target[1] + Math.sin(ang) * 3.2];
    const f = age < 8 ? smooth(age / 8) : age < 18 ? 1 : 1 - smooth((age - 18) / 12);
    const x = start[0] + (ring[0] - start[0]) * f, z = start[1] + (ring[1] - start[1]) * f;
    let head: number, flags = FLAG_VISIBLE;
    if (age >= 8 && age < 18) { head = Math.atan2(p.target[0] - x, p.target[1] - z); flags |= WORK_SWING << WORK_SHIFT; }
    else head = age < 8 ? Math.atan2(ring[0] - start[0], ring[1] - start[1]) : Math.atan2(start[0] - ring[0], start[1] - ring[1]);
    this.out = [x, z, head, flags];
    return true;
  }

  /** Each frame, between people.begin and people.end. */
  draw(now: number) {
    const p = this.plan;
    if (!p) return;
    const secs = now / 1000;
    this.col.setHex(TOWN_COLOR[p.town]);
    if (this.camp.visible) {
      this.fire.scale.set(1 + Math.sin(secs * 13) * 0.12, 1 + Math.sin(secs * 9.3) * 0.2, 1 + Math.cos(secs * 11) * 0.12);
      const flag = this.camp.getObjectByName('flag'); if (flag) flag.rotation.y = Math.sin(secs * 1.7) * 0.25;
    }
    const lat: V2 = [-p.dir[1], p.dir[0]];
    const toTown: number = Math.atan2(-p.dir[0], -p.dir[1]);
    for (let i = 0; i < p.men; i++) {
      const id = SOLDIER_ID + i;
      let x = 0, z = 0, head = toTown, flags = FLAG_VISIBLE;
      if (p.mode === 'march') {
        // A column on the road in: three abreast, closing on the camp.
        const k = smooth((p.frac - 0.55) / 0.45), row = Math.floor(i / 3), side = (i % 3) - 1;
        const bx = p.edge[0] + (p.camp[0] - p.edge[0]) * k, bz = p.edge[1] + (p.camp[1] - p.edge[1]) * k;
        x = bx + p.dir[0] * row * 1.3 + lat[0] * side * 1.1; z = bz + p.dir[1] * row * 1.3 + lat[1] * side * 1.1;
      } else if (p.mode === 'siege' && p.target && i % 4 === 1 && this.raidAt(p, i, now, p.camp) && this.out) {
        [x, z, head, flags] = this.out; // a party out from the camp to burn something outside the walls
      } else if (p.mode === 'siege') {
        // Milling round the fire; every few seconds each one strolls to another spot. One in seven paces as a sentry.
        if (i % 7 === 0) {
          const ph = (secs / 9 + hash(i, 1)) % 2, f = ph < 1 ? smooth(ph) : smooth(2 - ph);
          const s0 = -6 + (i % 3) * 4;
          x = p.camp[0] - p.dir[0] * 9 + lat[0] * (s0 + f * 5); z = p.camp[1] - p.dir[1] * 9 + lat[1] * (s0 + f * 5);
          head = Math.atan2(lat[0], lat[1]) + (ph < 1 ? 0 : Math.PI);
        } else {
          const period = 10 + hash(i, 2) * 8, slot = Math.floor(secs / period + hash(i, 3)), tt = (secs / period + hash(i, 3)) % 1;
          const spot = (n: number): V2 => { const a = hash(i, n) * Math.PI * 2, rr = 2 + hash(i, n + 50) * 4; return [p.camp[0] + Math.cos(a) * rr, p.camp[1] + Math.sin(a) * rr]; };
          const a = spot(slot), b = spot(slot + 1), f = smooth((tt - 0.75) / 0.25);
          x = a[0] + (b[0] - a[0]) * f; z = a[1] + (b[1] - a[1]) * f;
          head = f > 0 && f < 1 ? Math.atan2(b[0] - a[0], b[1] - a[1]) : Math.atan2(p.camp[0] - x, p.camp[1] - z); // face the fire
        }
      } else if (p.target) {
        if (!this.raidAt(p, i, now, [p.edge[0] + lat[0] * (i - p.men / 2) * 1.2, p.edge[1] + lat[1] * (i - p.men / 2) * 1.2]) || !this.out) continue;
        [x, z, head, flags] = this.out;
      }
      this.people.add(id, x, z, head, flags, 1, this.col);
    }
  }
}

function townCentre(bs: Building[]): V2 {
  const hs = bs.filter((b) => b.kind === 'house');
  const list = hs.length ? hs : bs;
  if (!list.length) return [0, 0];
  return [list.reduce((a, b) => a + b.x, 0) / list.length, list.reduce((a, b) => a + b.z, 0) / list.length];
}

/** Where an army camps: out from the town towards its own road, past the palisade and the last buildings. */
function campSpot(bs: Building[], dir0: V2): V2 {
  const c = townCentre(bs), ring = bs.find((b) => b.kind === 'palisade')?.ring;
  const lim = MAP_HALF - 8;
  for (const turn of [0, 0.35, -0.35, 0.7, -0.7]) {
    const cs = Math.cos(turn), sn = Math.sin(turn), dir: V2 = [dir0[0] * cs - dir0[1] * sn, dir0[0] * sn + dir0[1] * cs];
    let d = 10;
    for (; d < 120; d += 2) {
      const x = c[0] + dir[0] * d, z = c[1] + dir[1] * d;
      if (ring && inside(ring, x, z)) continue;
      if (bs.some((b) => b.kind !== 'palisade' && Math.hypot(b.x - x, b.z - z) < 12)) continue;
      break;
    }
    d += 10;
    const x = Math.max(-lim, Math.min(lim, c[0] + dir[0] * d)), z = Math.max(-lim, Math.min(lim, c[1] + dir[1] * d));
    if (!isWater(x, z, 6)) return [x, z];
  }
  return [Math.max(-lim, Math.min(lim, c[0] + dir0[0] * 40)), Math.max(-lim, Math.min(lim, c[1] + dir0[1] * 40))];
}
