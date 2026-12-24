// Meshes for services: well, cemetery (graves grow with each burial), healer's hut. (Owned by the services work.)
import * as THREE from 'three';
import { graveLocal, isNotableGrave } from '../sim/services';
import type { Building } from '../sim/types';
import type { BView, MeshCtx } from './town';
import { withSnow } from './world';

const stoneMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x8e8a82, roughness: 1 }));
const darkStoneMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x6f6b64, roughness: 1 }));
const ringMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x8e8a82, roughness: 1, side: THREE.DoubleSide }));
const waterMat = new THREE.MeshStandardMaterial({ color: 0x2e4a5a, roughness: 0.3 });
const herbMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x5f8a3a, roughness: 1 }));
const herbDarkMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x3f6a30, roughness: 1 }));
const bundleMat = new THREE.MeshStandardMaterial({ color: 0x8a8a4a, roughness: 1 });
const moundMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x5c4a34, roughness: 1 }));
const grassMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x55703a, roughness: 1 }));
const leafMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x3d5a2c, roughness: 1 }));

const slabGeo = new THREE.BoxGeometry(0.5, 0.6, 0.14);
const tallGeo = new THREE.BoxGeometry(0.55, 0.95, 0.16);
const crossV = new THREE.BoxGeometry(0.14, 1.1, 0.14);
const crossH = new THREE.BoxGeometry(0.6, 0.14, 0.14);
const moundGeo = new THREE.BoxGeometry(0.55, 0.12, 0.9);

/** Builds the mesh for a service building. Returns false if the kind isn't one of ours. */
export function makeServiceMesh(b: Building, ctx: MeshCtx): boolean {
  switch (b.kind) {
    case 'well': return makeWell(ctx), true;
    case 'cemetery': return makeCemetery(b, ctx), true;
    case 'healer': return makeHealer(ctx), true;
    case 'shrine': return makeShrine(ctx), true;
    case 'chapel': return makeChapel(ctx), true;
    case 'green': return makeGreen(ctx), true;
    case 'camp': return makeCamp(ctx), true;
    case 'granary': return makeGranary(ctx), true;
    case 'firepost': return makeFirepost(ctx), true;
  }
  return false;
}

function add(ctx: MeshCtx, m: THREE.Mesh) { m.castShadow = true; m.receiveShadow = true; ctx.body.add(m); return m; }

function makeWell(ctx: MeshCtx) {
  const { box, mats } = ctx;
  const ring = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.88, 0.8, 10, 1, true), ringMat));
  ring.position.y = 0.4;
  const rim = add(ctx, new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.1, 5, 10), darkStoneMat));
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.82;
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.72, 10), waterMat);
  water.rotation.x = -Math.PI / 2; water.position.y = 0.45; ctx.body.add(water);
  box(0.14, 2.0, 0.14, mats.wood, -0.82, 1.0, 0);
  box(0.14, 2.0, 0.14, mats.wood, 0.82, 1.0, 0);
  const axle = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.8, 6), mats.wood));
  axle.rotation.z = Math.PI / 2; axle.position.y = 1.6;
  // little gable roof
  const r1 = box(1.0, 0.07, 1.4, mats.thatch, -0.4, 2.15, 0); r1.rotation.z = 0.55;
  const r2 = box(1.0, 0.07, 1.4, mats.thatch, 0.4, 2.15, 0); r2.rotation.z = -0.55;
  // rope and bucket, and a spare bucket on the rim
  box(0.03, 0.7, 0.03, mats.wood, 0.1, 1.25, 0);
  const bucket = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.26, 7), mats.wood));
  bucket.position.set(0.1, 0.95, 0);
  const b2 = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.26, 7), mats.wood));
  b2.position.set(0.55, 0.13, 0.75);
}

function makeCemetery(b: Building, ctx: MeshCtx) {
  const { box, mats, w, d } = ctx;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.4, d - 0.4), grassMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = 0.02; ground.receiveShadow = true; ctx.body.add(ground);
  // low wooden fence with a gate gap at the front (+z)
  const rail = (len: number, x: number, z: number, along: 'x' | 'z') => {
    box(along === 'x' ? len : 0.07, 0.07, along === 'x' ? 0.07 : len, mats.wood, x, 0.75, z);
    box(along === 'x' ? len : 0.07, 0.07, along === 'x' ? 0.07 : len, mats.wood, x, 0.4, z);
    const n = Math.max(2, Math.round(len / 1.6));
    for (let i = 0; i <= n; i++) {
      const t = -len / 2 + (len * i) / n;
      box(0.12, 0.95, 0.12, mats.wood, along === 'x' ? x + t : x, 0.47, along === 'x' ? z : z + t);
    }
  };
  const hw = w / 2 - 0.2, hd = d / 2 - 0.2, gate = 1.6;
  rail(w - 0.4, 0, -hd, 'x');
  rail(d - 0.4, -hw, 0, 'z');
  rail(d - 0.4, hw, 0, 'z');
  const side = (w - 0.4 - gate) / 2;
  rail(side, -hw + side / 2, hd, 'x');
  rail(side, hw - side / 2, hd, 'x');
  // gate posts and an old yew in the back corner
  box(0.18, 1.4, 0.18, mats.wood, -gate / 2, 0.7, hd);
  box(0.18, 1.4, 0.18, mats.wood, gate / 2, 0.7, hd);
  const trunk = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.6, 6), mats.wood));
  trunk.position.set(hw - 0.7, 0.8, -hd + 0.7);
  const crown = add(ctx, new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.4, 7), leafMat));
  crown.position.set(hw - 0.7, 2.6, -hd + 0.7);
  ctx.view.extra = { graves: new THREE.Group(), count: 0, kind: b.kind };
  ctx.body.add(ctx.view.extra.graves as THREE.Group);
}

function graveMesh(b: Building, i: number): THREE.Group {
  const g = b.graves![i];
  const grp = new THREE.Group();
  const [x, z] = graveLocal(b.kind, i);
  grp.position.set(x, 0, z);
  const notable = isNotableGrave(g);
  const old = g.died <= 0;
  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number, zz = -0.35) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(0, y, zz); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m;
  };
  if (notable && !old) { mk(crossV, stoneMat, 0.55); mk(crossH, stoneMat, 0.8); }
  else if (notable) mk(tallGeo, darkStoneMat, 0.47);
  else {
    const s = mk(slabGeo, old ? darkStoneMat : stoneMat, 0.3);
    s.rotation.z = ((g.id * 37) % 9 - 4) * 0.02; // a little crooked
  }
  const mound = mk(moundGeo, old ? grassMat : moundMat, 0.06, 0.1);
  mound.castShadow = false;
  return grp;
}

// A granary: a timber store raised on staddle stones (mushroom-shaped, so mice can't climb in), thatched, with steps.
function makeGranary(ctx: MeshCtx) {
  const { box, roof, mats } = ctx;
  for (const sx of [-1.5, 0, 1.5]) for (const sz of [-1.4, 0, 1.4]) {
    const stem = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.6, 6), stoneMat)); stem.position.set(sx, 0.3, sz);
    const cap = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.12, 8), darkStoneMat)); cap.position.set(sx, 0.66, sz);
  }
  box(3.6, 0.15, 3.4, mats.wood, 0, 0.78, 0); // floor
  box(3.4, 1.9, 3.2, mats.wallDark, 0, 1.8, 0);
  for (const sx of [-1.7, 1.7]) for (const sz of [-1.6, 1.6]) box(0.16, 1.9, 0.16, mats.wood, sx, 1.8, sz); // corner posts
  box(3.5, 0.12, 0.12, mats.wood, 0, 1.8, 1.62); // rail across the front
  roof(4.2, 4.0, 2.0, 2.75, mats.thatch);
  const door = box(0.8, 1.2, 0.08, mats.door, 0, 1.45, 1.62);
  void door;
  for (let k = 0; k < 3; k++) box(0.9, 0.08, 0.32, mats.wood, 0, 0.15 + k * 0.22, 1.85 + 0.3 * (2 - k)); // steps up
}

const bellMat = new THREE.MeshStandardMaterial({ color: 0xa07a3a, roughness: 0.4, metalness: 0.6 });
const leatherMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.9 });
// A fire watch: an open shed with leather buckets on pegs, a long hook and a ladder, and a bell on a post.
function makeFirepost(ctx: MeshCtx) {
  const { box, mats } = ctx;
  for (const sx of [-1.4, 1.4]) for (const sz of [-0.9, 0.9]) box(0.16, 2.2, 0.16, mats.wood, sx, 1.1, sz);
  const r1 = box(1.7, 0.08, 2.3, mats.thatch, -0.72, 2.45, 0); r1.rotation.z = 0.42;
  const r2 = box(1.7, 0.08, 2.3, mats.thatch, 0.72, 2.45, 0); r2.rotation.z = -0.42;
  box(2.9, 0.1, 0.1, mats.wood, 0, 1.6, -0.9); // peg rail along the back
  for (let k = 0; k < 5; k++) {
    const bk = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.32, 7), leatherMat));
    bk.position.set(-1.1 + k * 0.55, 1.35, -0.78);
  }
  const ladder = new THREE.Group();
  for (const sx of [-0.22, 0.22]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.6, 0.06), mats.wood); rail.position.x = sx; ladder.add(rail); }
  for (let k = 0; k < 7; k++) { const rung = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.05, 0.05), mats.wood); rung.position.y = -1.1 + k * 0.36; ladder.add(rung); }
  ladder.position.set(1.25, 1.25, 0.2); ladder.rotation.z = 0.18; ladder.traverse((o) => { o.castShadow = true; });
  ctx.body.add(ladder);
  const hook = box(0.05, 0.05, 2.8, mats.wood, -1.25, 0.6, 0.2); hook.rotation.x = 0.1;
  // The bell: a post with a little gallows and the bell under it, by the front corner.
  box(0.14, 3.0, 0.14, mats.wood, 1.7, 1.5, 1.3);
  box(0.7, 0.1, 0.1, mats.wood, 1.42, 2.95, 1.3);
  const bell = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.26, 0.4, 9), bellMat)); bell.position.set(1.15, 2.68, 1.3);
}

function makeHealer(ctx: MeshCtx) {
  const { box, roof, mats, doorAt, d } = ctx;
  box(2.6, 2.0, 2.4, mats.wall, 0, 1.0, -0.6);
  roof(3.0, 2.8, 1.5, 2.0, mats.thatch).position.z = -0.6;
  const door = doorAt(1.4); door.position.z = -0.6 + 1.2 + 0.03;
  // herb beds in front, either side of the path
  for (const sx of [-1.25, 1.25]) {
    box(1.1, 0.16, 1.1, moundMat, sx, 0.08, d / 2 - 0.85);
    for (let k = 0; k < 4; k++) {
      const h = add(ctx, new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 0), k % 2 ? herbMat : herbDarkMat));
      h.position.set(sx + (k % 2 ? 0.25 : -0.25), 0.28, d / 2 - 0.85 + (k < 2 ? 0.25 : -0.25));
    }
  }
  // drying rack on the side with bundles of herbs
  box(0.08, 1.4, 0.08, mats.wood, 1.7, 0.7, -1.4);
  box(0.08, 1.4, 0.08, mats.wood, 1.7, 0.7, 0.2);
  box(0.06, 0.06, 1.7, mats.wood, 1.7, 1.38, -0.6);
  for (let k = 0; k < 4; k++) box(0.14, 0.4, 0.14, bundleMat, 1.7, 1.12, -1.2 + k * 0.4);
}

const candleMat = new THREE.MeshStandardMaterial({ color: 0xffe2a0, emissive: 0xffb040, emissiveIntensity: 0.8 });
const ribbonMats = [0xb03a2e, 0x2e6fb0, 0xd8b030, 0x3a8a40].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, side: THREE.DoubleSide }));
const lawnMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x6e9a44, roughness: 1 }));

function makeShrine(ctx: MeshCtx) {
  const { box, mats } = ctx;
  box(0.9, 0.3, 0.9, stoneMat, 0, 0.15, 0);
  box(0.6, 1.1, 0.5, stoneMat, 0, 0.85, 0);
  // little roof over a niche with a candle
  const r1 = box(0.6, 0.06, 0.8, mats.wood, -0.24, 1.55, 0); r1.rotation.z = 0.6;
  const r2 = box(0.6, 0.06, 0.8, mats.wood, 0.24, 1.55, 0); r2.rotation.z = -0.6;
  box(0.36, 0.4, 0.06, darkStoneMat, 0, 0.95, 0.26);
  box(0.07, 0.14, 0.07, candleMat, 0, 0.82, 0.3);
  box(0.06, 0.42, 0.06, mats.wood, 0, 1.95, 0);
  box(0.26, 0.06, 0.06, mats.wood, 0, 2.05, 0);
}

function makeChapel(ctx: MeshCtx) {
  const { box, roof, mats, doorAt } = ctx;
  // stone nave with a steep roof, a bell tower at the front
  box(3.6, 2.8, 6.0, stoneMat, 0, 1.4, -0.6);
  roof(4.2, 6.4, 2.2, 2.8, mats.thatch).position.z = -0.6;
  box(1.6, 4.6, 1.6, darkStoneMat, 0, 2.3, 2.6);
  roof(1.9, 1.9, 1.4, 4.6, mats.wood).position.z = 2.6;
  box(0.1, 0.9, 0.1, mats.wood, 0, 6.4, 2.6);
  box(0.5, 0.1, 0.1, mats.wood, 0, 6.6, 2.6);
  box(0.5, 0.5, 0.06, darkStoneMat, 0, 3.8, 3.42); // bell opening
  const door = doorAt(1.6); door.position.z = 3.43; // in the tower's front
  // narrow windows down the sides, lit
  for (const z of [-2.6, -1.0, 0.6]) for (const sx of [-1.81, 1.81]) box(0.04, 0.8, 0.3, candleMat, sx, 1.7, z);
}

function makeGreen(ctx: MeshCtx) {
  const { box, mats, w } = ctx;
  box(w - 0.4, 0.05, w - 0.4, lawnMat, 0, 0.025, 0);
  // maypole with ribbons
  const pole = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 5, 6), mats.wood));
  pole.position.y = 2.5;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 4.6), ribbonMats[k % 4]);
    rib.position.set(Math.cos(a) * 1.0, 2.6, Math.sin(a) * 1.0);
    rib.lookAt(0, 2.6, 0); rib.rotateX(-0.23);
    ctx.body.add(rib);
  }
  box(0.3, 0.3, 0.3, mats.wood, 0, 5.05, 0);
  // benches and a trestle table
  box(2.4, 0.08, 0.7, mats.wood, -2.2, 0.75, 2.2);
  for (const x of [-3.2, -1.2]) box(0.1, 0.75, 0.6, mats.wood, x, 0.37, 2.2);
  box(2.4, 0.08, 0.3, mats.wood, -2.2, 0.45, 2.85);
  box(2.4, 0.08, 0.3, mats.wood, 2.2, 0.45, -2.6);
}

/** Per-frame updates (e.g. add a gravestone when b.graves grows; keep state in view.extra). */
export function updateServiceMesh(b: Building, view: BView, t: number) {
  void t;
  if (b.kind !== 'cemetery' || !view.extra) return;
  const ex = view.extra as { graves: THREE.Group; count: number };
  const n = b.graves?.length ?? 0;
  if (n === ex.count) return;
  while (ex.graves.children.length > n) ex.graves.remove(ex.graves.children[ex.graves.children.length - 1]);
  for (let i = ex.graves.children.length; i < n; i++) ex.graves.add(graveMesh(b, i));
  ex.count = n;
}

const canvasMat = withSnow(new THREE.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 1, side: THREE.DoubleSide }));
const canvasDarkMat = withSnow(new THREE.MeshStandardMaterial({ color: 0xb8a684, roughness: 1, side: THREE.DoubleSide }));
const emberMat = new THREE.MeshStandardMaterial({ color: 0xff7a2a, emissive: 0xff5a10, emissiveIntensity: 1.2, roughness: 1 });
const sackMat = withSnow(new THREE.MeshStandardMaterial({ color: 0xa88f62, roughness: 1 }));

/** The settlers' camp: the cart they came with, three tents, sacks and a fire. */
function makeCamp(ctx: MeshCtx) {
  const { box, mats } = ctx;
  // the cart (front of the camp faces +z)
  box(2.2, 0.15, 1.3, mats.wood, -1.8, 0.75, 1.4);
  box(2.2, 0.45, 0.08, mats.wood, -1.8, 1.05, 0.81);
  box(2.2, 0.45, 0.08, mats.wood, -1.8, 1.05, 1.99);
  for (const sx of [-1, 1]) {
    const wheel = add(ctx, new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 10), mats.wood));
    wheel.rotation.x = Math.PI / 2; wheel.position.set(-1.8, 0.55, 1.4 + sx * 0.72);
  }
  const shaft = box(1.6, 0.08, 0.08, mats.wood, -0.1, 0.55, 1.4); shaft.rotation.z = 0.25;
  for (let i = 0; i < 3; i++) { const sk = add(ctx, new THREE.Mesh(new THREE.SphereGeometry(0.32, 6, 4), sackMat)); sk.scale.y = 1.2; sk.position.set(-2.4 + i * 0.6, 1.15, 1.4); }
  // tents: two cloth panels leaning together
  const tent = (x: number, z: number, ry: number, mat: THREE.Material) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry;
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.9), mat); p.rotation.x = Math.PI / 2; p.rotation.y = s * 0.62; p.position.set(s * 0.56, 0.78, 0); p.castShadow = p.receiveShadow = true; g.add(p); }
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 2.5), mats.wood); pole.position.y = 1.55; g.add(pole);
    ctx.body.add(g);
  };
  tent(1.4, -1.5, 0, canvasMat);
  tent(-1.6, -1.6, Math.PI / 2, canvasDarkMat);
  tent(2.6, 1.1, Math.PI / 2, canvasMat);
  // the fire ring
  for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; const st = add(ctx, new THREE.Mesh(new THREE.DodecahedronGeometry(0.16), stoneMat)); st.position.set(0.6 + Math.cos(a) * 0.5, 0.1, 0.6 + Math.sin(a) * 0.5); }
  const ember = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.4, 5), emberMat); ember.position.set(0.6, 0.2, 0.6); ctx.body.add(ember);
  for (let i = 0; i < 4; i++) { const lg = box(0.8, 0.14, 0.14, mats.wood, -0.3, 0.07 + i * 0.14, -0.2 + (i % 2) * 0.16); lg.rotation.y = 0.2 * i; }
}
