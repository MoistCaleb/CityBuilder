// Meshes for the tools chain: diggings, charcoal pile, bloomery, smithy. (Owned by the tools-chain work.)
import * as THREE from 'three';
import type { Building } from '../sim/types';
import type { BView, MeshCtx } from './town';
import { withSnow } from './world';

const mudMat = new THREE.MeshStandardMaterial({ color: 0x3b3024, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const waterMat = new THREE.MeshStandardMaterial({ color: 0x4f5e58, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const oreMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x8a4a32, roughness: 1, flatShading: true }));
const earthMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x5c4834, roughness: 1, flatShading: true }));
const clayMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x9c6a48, roughness: 0.95, flatShading: true }));
const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.5, metalness: 0.6 });
const glowBase = new THREE.MeshStandardMaterial({ color: 0x3a1a0a, emissive: 0xff7a20, emissiveIntensity: 0 });

interface Extra { smoke: THREE.Mesh[]; smokeY: number; glow?: THREE.MeshStandardMaterial }
const KINDS = new Set(['diggings', 'charcoal', 'bloomery', 'smithy', 'silvermine']);
const rockMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x6f6a64, roughness: 1, flatShading: true }));
const silverOreMat = withSnow(new THREE.MeshStandardMaterial({ color: 0xa9adb2, roughness: 0.6, metalness: 0.3, flatShading: true }));
const darkMat = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 1 });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, ctx: MeshCtx, x: number, y: number, z: number) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
  ctx.body.add(m);
  return m;
}

function addSmoke(ctx: MeshCtx, x: number, y: number, z: number, n = 3): Extra {
  const smoke: THREE.Mesh[] = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.4, 6, 5), ctx.mats.smoke.clone());
    s.position.set(x, y, z); s.visible = false; ctx.body.add(s); smoke.push(s);
  }
  return { smoke, smokeY: y };
}

/** Builds the mesh for a tools-chain building. Returns false if the kind isn't one of ours. */
export function makeIndustryMesh(b: Building, ctx: MeshCtx): boolean {
  if (!KINDS.has(b.kind)) return false;
  const { w, d, box, mats } = ctx;
  let extra: Extra;
  switch (b.kind) {
    case 'diggings': {
      // A muddy pit with standing water, an ore heap and planks to walk on.
      const pit = new THREE.Mesh(new THREE.PlaneGeometry(w - 1, d - 1), mudMat);
      pit.rotation.x = -Math.PI / 2; pit.position.y = 0.03; pit.receiveShadow = true; ctx.body.add(pit);
      const pool = new THREE.Mesh(new THREE.CircleGeometry(0.9, 10), waterMat);
      pool.rotation.x = -Math.PI / 2; pool.position.set(0.6, 0.05, -0.6); ctx.body.add(pool);
      mesh(new THREE.ConeGeometry(0.9, 0.8, 6), oreMat, ctx, -w / 2 + 1.3, 0.4, d / 2 - 1.3);
      mesh(new THREE.ConeGeometry(0.55, 0.5, 5), oreMat, ctx, -w / 2 + 2.2, 0.25, d / 2 - 0.9);
      box(w - 1.4, 0.08, 0.45, mats.wood, 0, 0.06, -0.2);
      box(0.45, 0.08, d - 2, mats.wood, w / 2 - 1.1, 0.07, 0.3);
      const handle = box(0.08, 1.4, 0.08, mats.wood, 1.2, 0.6, 1.1);
      handle.rotation.z = 0.35;
      extra = { smoke: [], smokeY: 0 };
      break;
    }
    case 'charcoal': {
      // An earth-covered dome of stacked wood, smouldering.
      const dome = mesh(new THREE.SphereGeometry(1.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), earthMat, ctx, 0, 0, -0.2);
      dome.scale.y = 0.8;
      for (let i = 0; i < 3; i++) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.4, 6), mats.wood);
        log.rotation.z = Math.PI / 2; log.position.set(1.2 - (i % 2) * 0.2, 0.18 + i * 0.3, d / 2 - 0.5);
        log.castShadow = true; ctx.body.add(log);
      }
      extra = addSmoke(ctx, 0, 1.2, -0.2);
      break;
    }
    case 'silvermine': {
      // A rocky mound with a timbered adit, a pale ore heap and a small refining hearth.
      const mound = mesh(new THREE.SphereGeometry(2.3, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), rockMat, ctx, 0, 0, -0.7);
      mound.scale.set(1, 0.85, 0.8);
      box(1.1, 1.3, 0.2, darkMat, 0, 0.65, 1.0); // the adit's dark mouth
      box(0.18, 1.6, 0.18, mats.wood, -0.7, 0.8, 1.1); box(0.18, 1.6, 0.18, mats.wood, 0.7, 0.8, 1.1);
      box(1.7, 0.2, 0.25, mats.wood, 0, 1.65, 1.1); // lintel
      mesh(new THREE.ConeGeometry(0.75, 0.7, 6), silverOreMat, ctx, 1.5, 0.35, 1.3); // ore heap
      mesh(new THREE.CylinderGeometry(0.45, 0.6, 0.8, 7), clayMat, ctx, -1.6, 0.4, 1.3); // refining hearth
      const glow = glowBase.clone();
      box(0.35, 0.3, 0.1, glow, -1.6, 0.35, 1.88);
      extra = { ...addSmoke(ctx, -1.6, 1.1, 1.3, 2), glow };
      break;
    }
    case 'bloomery': {
      // A squat clay furnace with a chimney and a glowing mouth.
      mesh(new THREE.CylinderGeometry(0.85, 1.25, 2.0, 8), clayMat, ctx, 0, 1.0, -0.2);
      mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.1, 6), clayMat, ctx, 0, 2.55, -0.2);
      const glow = glowBase.clone();
      box(0.55, 0.45, 0.12, glow, 0, 0.35, 0.95);
      box(1.1, 0.5, 0.7, mats.wallDark, -1.15, 0.25, 0.9); // ore and charcoal bin
      extra = { ...addSmoke(ctx, 0, 3.2, -0.2), glow };
      break;
    }
    default: { // smithy
      // An open-sided shed: four posts, a thatch roof, a forge with a chimney, and an anvil.
      const px = w / 2 - 0.4, pz = d / 2 - 0.4;
      for (const [x, z] of [[-px, -pz], [px, -pz], [-px, pz], [px, pz]]) box(0.25, 2.3, 0.25, mats.wood, x, 1.15, z);
      ctx.roof(w - 0.2, d - 0.2, 1.3, 2.3, mats.thatch);
      box(1.4, 0.9, 1.1, mats.wallDark, -w / 2 + 1.2, 0.45, -d / 2 + 0.9); // forge hearth
      box(0.55, 3.4, 0.55, mats.wallDark, -w / 2 + 0.8, 2.1, -d / 2 + 0.6); // chimney
      const glow = glowBase.clone();
      box(0.9, 0.06, 0.6, glow, -w / 2 + 1.25, 0.93, -d / 2 + 0.95);
      box(0.35, 0.5, 0.35, mats.wood, 0.4, 0.25, 0.2); // anvil block
      box(0.7, 0.22, 0.28, ironMat, 0.4, 0.61, 0.2); // anvil
      box(1.2, 0.7, 0.5, mats.wood, w / 2 - 1.0, 0.35, -d / 2 + 0.7); // workbench
      extra = { ...addSmoke(ctx, -w / 2 + 0.8, 4.0, -d / 2 + 0.6), glow };
      break;
    }
  }
  ctx.view.extra = { industry: extra };
  return true;
}

/** Per-frame animation (smoke, glowing forge, ore heaps). */
export function updateIndustryMesh(b: Building, view: BView, t: number) {
  const e = view.extra?.industry as Extra | undefined;
  if (!e || b.built < 1) return;
  const since = t - b.lastWork;
  const working = since < 1.5;
  const n = e.smoke.length;
  for (let i = 0; i < n; i++) {
    const m = e.smoke[i];
    const p = (t * 0.3 + i / n) % 1;
    m.visible = since < 6;
    if (!m.visible) continue;
    m.position.y = e.smokeY + p * 3.2;
    m.scale.setScalar(0.35 + p * 0.9);
    (m.material as THREE.MeshStandardMaterial).opacity = 0.5 * (1 - p);
  }
  if (e.glow) {
    const target = working ? 1.1 + Math.sin(t * 7) * 0.25 : since < 8 ? 0.35 : 0;
    e.glow.emissiveIntensity += (target - e.glow.emissiveIntensity) * 0.1;
  }
}
