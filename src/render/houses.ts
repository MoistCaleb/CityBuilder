// The house, built from the kit (kit.ts). Every house is a timber-framed cottage on a stone footing with a thatched
// roof and a chimney, but each one varies from its id: length and depth, wall height, roof pitch, which end the
// chimney is on, the windows and whether their shutters are open, and what stands about it (a woodpile, a water
// butt, a bench, a fenced garden). The family who live there show in their painted door and shutters, a hint of
// colour in the lime-wash, and the binding along the ridge, which reads from the play camera.
import * as THREE from 'three';
import type { Building } from '../sim/types';
import { KIT, Kit, paint, rng, std, wash } from './kit';

const ridgeCache = new Map<string, THREE.MeshStandardMaterial>();
function ridgeMat(color: string | null) {
  if (!color) return KIT.thatchDark;
  let m = ridgeCache.get(color);
  if (!m) { m = std(new THREE.Color(0x86683a).lerp(new THREE.Color(color), 0.55).getHex(), 1, true, 0.1); ridgeCache.set(color, m); }
  return m;
}
const gardenSoil = std(0x4e3c2a, 1, true, 0.1);
const greens = [0x5f7d36, 0x4f6e2e, 0x6d8a3a].map((c) => std(c, 1, true, 0.12));

export interface HouseOut { smoke: [number, number, number] }

/** Builds the house into `body` (5 × 5 m plot, door to +z). Returns where its chimney smoke starts. */
export function makeHouse(b: Building, body: THREE.Group, famColor: string | null): HouseOut {
  const r = rng(b.id * 7 + 3);
  const k = new Kit();
  const w = 3.5 + r() * 0.8; // along the ridge
  const d = 2.9 + r() * 0.4;
  const tall = r() < 0.3;
  const wallH = tall ? 2.45 : 2.05 + r() * 0.15;
  const rise = 1.9 + r() * 0.6 + (tall ? 0.2 : 0);
  const chimSide = r() < 0.5 ? -1 : 1;
  const z0 = 0.3; // the house sits forward on its plot, the kitchen garden behind it
  const infill = wash(famColor), pnt = paint(famColor);

  const base = k.footing(w, d);
  // Walls and roof are built at the origin and then shifted back, so the parts line up.
  const top = k.framedWalls(w, d, base, wallH, infill);
  const straw = KIT.thatches[Math.floor(r() * 3)];
  const ridge = k.thatchRoof(w, d, top, rise, infill, 0.45, 0.3, straw);
  // The ridge binding in the family's colour (drawn over the kit's plain one).
  k.box(ridgeMat(famColor), w + 0.75, 0.36, 0.52, 0, ridge + 0.32 * 0.55 + 0.01, 0, 0, Math.PI / 4);
  const smoke = k.chimney(w, ridge, chimSide, -0.35 + (r() - 0.5) * 0.4);
  // Door: off-centre a little, to the side away from the chimney.
  const doorX = -chimSide * (0.25 + r() * 0.35);
  k.door(doorX, d / 2, base, pnt);
  // Front windows either side of the door, maybe one at the back and in the gable away from the chimney.
  const winY = base + wallH * 0.62;
  const open = r() < 0.6;
  const wx = chimSide * Math.min(w / 2 - 0.55, 0.9 + r() * 0.3);
  k.window(wx, winY, d / 2, pnt, open);
  if (w > 3.9) k.window(doorX - chimSide * 1.05, winY, d / 2, pnt, open);
  if (r() < 0.6) k.window((r() - 0.5) * (w - 1.4), winY, -d / 2, pnt, r() < 0.5, -1);
  if (r() < 0.5) k.sideWindow(-chimSide * (w / 2), winY, 0.2, pnt, open, -chimSide);
  // About the house.
  if (r() < 0.75) k.woodpile(-chimSide * (w / 2 + 0.36), -0.1, 1.1 + r() * 0.5, 2 + Math.floor(r() * 2), true); // under the far gable
  else k.barrel(-chimSide * (w / 2 + 0.45), d / 2 - 0.2);
  if (r() < 0.5) k.barrel(chimSide * (w / 2 - 0.1), d / 2 + 0.45, 0.7);
  if (r() < 0.4) { k.box(KIT.timberLight, 1.1, 0.08, 0.32, doorX + chimSide * 1.1, 0.45, d / 2 + 0.35); for (const s of [-0.45, 0.45]) k.box(KIT.timber, 0.08, 0.42, 0.28, doorX + chimSide * 1.1 + s, 0.21, d / 2 + 0.35); }
  // The kitchen garden behind: dug beds of greens inside a wattle fence.
  const gz = -d / 2 - 0.55, gw = Math.min(w + 0.4, 4.4);
  k.box(gardenSoil, gw, 0.1, 0.9, 0, 0.05, gz);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) {
    const g = greens[(i + j + b.id) % 3];
    k.add(g, new THREE.IcosahedronGeometry(0.17 + r() * 0.06, 0).translate(-gw / 2 + 0.4 + (j * (gw - 0.8)) / 4, 0.2, gz - 0.28 + i * 0.28));
  }
  k.fence([-gw / 2 - 0.1, gz - 0.5], [gw / 2 + 0.1, gz - 0.5], 0.5);
  k.fence([-gw / 2 - 0.1, gz - 0.5], [-gw / 2 - 0.1, gz + 0.4], 0.5);
  k.fence([gw / 2 + 0.1, gz - 0.5], [gw / 2 + 0.1, gz + 0.4], 0.5);

  const g = new THREE.Group();
  g.position.z = z0;
  k.build(g);
  body.add(g);
  return { smoke: [smoke[0], smoke[1], smoke[2] + z0] };
}
