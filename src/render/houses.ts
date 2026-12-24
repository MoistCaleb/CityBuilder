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
const Y = {
  clay: std(0xb0714a, 1, true, 0.1), soot: std(0x2a2420, 1, false, 0.05), hen: std(0xeee6d6, 1, false, 0.05), hen2: std(0x9a5a2e, 1, false, 0.05),
  pig: std(0xd9a08a, 1, false, 0.05), straw: std(0xc8a95a, 1, true, 0.1), iron: std(0x3a3836, 0.6, false, 0.05),
  glow: new THREE.MeshStandardMaterial({ color: 0xff8a30, emissive: 0xff5a10, emissiveIntensity: 1.2, roughness: 1, flatShading: true }),
  lavender: std(0x8467ad, 1, true, 0.08), sage: std(0x8aa077, 1, true, 0.08), skep: std(0xc39b52, 1, true, 0.1), shingle: std(0x7d644a, 1, true, 0.16),
};
/** The family's yard in a w × 0.9 m patch centred at (x, z) behind the house (yards.ts says which). */
function drawYard(k: Kit, yard: string, x: number, z: number, w: number, side: number, r: () => number) {
  const blob = (m: THREE.Material, rad: number, px: number, py: number, pz: number, sy = 1) => k.add(m, new THREE.IcosahedronGeometry(rad, 0).scale(1, sy, 1).translate(px, py, pz));
  switch (yard) {
    case 'pen': {
      k.box(Y.straw, w, 0.04, 0.85, x, 0.03, z);
      k.fence([x - w / 2, z + 0.42], [x + w / 2, z + 0.42], 0.35);
      k.fence([x + side * w / 2, z - 0.45], [x + side * w / 2, z + 0.42], 0.35);
      for (let i = 0; i < 3; i++) { const hx = x + (r() - 0.5) * w * 0.7, hz = z + (r() - 0.5) * 0.5, m = i ? Y.hen : Y.hen2; blob(m, 0.08, hx, 0.1, hz, 0.9); blob(m, 0.045, hx + 0.07, 0.17, hz); }
      const px = x - side * w * 0.18; k.box(Y.pig, 0.42, 0.24, 0.24, px, 0.2, z - 0.1); k.box(Y.pig, 0.14, 0.15, 0.17, px + 0.27, 0.22, z - 0.1);
      k.box(KIT.timberLight, 0.5, 0.25, 0.4, x + side * w * 0.3, 0.32, z - 0.25); k.gable(KIT.thatch, 0.62, 0.22, 0.45, x + side * w * 0.3, 0.45, z - 0.25); // the hen coop
      break;
    }
    case 'oven': {
      // A clay dome oven on a stone plinth, its mouth to the side, with a peel leaning on it.
      k.box(KIT.stone, 0.95, 0.35, 0.8, x, 0.17, z);
      k.add(Y.clay, new THREE.SphereGeometry(0.42, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.85, 0.9).translate(x, 0.35, z));
      k.box(Y.soot, 0.24, 0.2, 0.06, x, 0.47, z + 0.37);
      k.cyl(Y.clay, 0.07, 0.09, 0.3, x - 0.2, 0.75, z - 0.15, 6);
      k.beam(KIT.timberLight, [x + 0.55, 0, z + 0.2], [x + 0.4, 1.0, z + 0.05], 0.035);
      k.box(KIT.timberLight, 0.2, 0.03, 0.25, x + 0.57, 0.08, z + 0.24, 0, 1.2);
      break;
    }
    case 'forge': {
      // A lean-to over a glowing hearth, an anvil on a stump, a quench tub.
      for (const sx of [-0.45, 0.45]) k.box(KIT.timber, 0.07, 1.25, 0.07, x + sx, 0.62, z + 0.35);
      k.box(Y.shingle, 1.1, 0.05, 0.95, x, 1.25, z - 0.05, 0, -0.32);
      k.box(KIT.stone, 0.6, 0.55, 0.45, x - side * 0.2, 0.27, z - 0.2);
      k.box(Y.glow, 0.32, 0.06, 0.22, x - side * 0.2, 0.57, z - 0.2);
      k.cyl(KIT.log, 0.13, 0.15, 0.4, x + side * 0.25, 0.2, z + 0.15, 7);
      k.box(Y.iron, 0.28, 0.12, 0.12, x + side * 0.25, 0.46, z + 0.15);
      k.cyl(KIT.timberLight, 0.15, 0.13, 0.25, x + side * 0.35, 0.12, z - 0.25, 8);
      break;
    }
    case 'brew': {
      k.barrel(x - 0.3, z - 0.15, 0.7); k.barrel(x + 0.05, z - 0.2, 0.6);
      k.cyl(KIT.timberLight, 0.32, 0.28, 0.45, x + 0.35, 0.22, z + 0.1, 10);
      k.box(Y.straw, 0.3, 0.32, 0.25, x - 0.2, 0.16, z + 0.3, 0.4);
      break;
    }
    case 'herbs': {
      k.box(gardenSoil, w, 0.1, 0.8, x, 0.05, z);
      for (let i = 0; i < 6; i++) blob(i % 2 ? Y.lavender : Y.sage, 0.12 + r() * 0.04, x - w / 2 + 0.2 + (i % 3) * (w - 0.4) / 2, 0.17, z - 0.2 + Math.floor(i / 3) * 0.4);
      k.box(KIT.timber, 0.3, 0.35, 0.3, x + side * (w / 2 - 0.15), 0.17, z + 0.3);
      k.add(Y.skep, new THREE.SphereGeometry(0.2, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.3, 1).translate(x + side * (w / 2 - 0.15), 0.35, z + 0.3));
      break;
    }
    case 'joinery': {
      // A sawhorse with a plank across it, a bench, stools and pails made ready.
      for (const sx of [-0.25, 0.25]) { k.beam(KIT.timber, [x + sx, 0, z - 0.2], [x + sx, 0.45, z], 0.04); k.beam(KIT.timber, [x + sx, 0, z + 0.2], [x + sx, 0.45, z], 0.04); }
      k.box(KIT.timberLight, 1.0, 0.04, 0.22, x, 0.48, z, 0.3);
      k.box(KIT.timberLight, 0.25, 0.04, 0.25, x + side * 0.4, 0.3, z + 0.3); for (const a of [0, 2.1, 4.2]) k.beam(KIT.timber, [x + side * 0.4, 0.3, z + 0.3], [x + side * 0.4 + Math.cos(a) * 0.12, 0, z + 0.3 + Math.sin(a) * 0.12], 0.03);
      k.cyl(KIT.timberLight, 0.12, 0.1, 0.22, x - side * 0.35, 0.11, z + 0.25, 8);
      break;
    }
    case 'woodpile': {
      k.woodpile(x, z - 0.15, Math.min(1.4, w), 3);
      k.cyl(KIT.log, 0.16, 0.18, 0.35, x + side * 0.3, 0.17, z + 0.3, 7);
      k.beam(KIT.timberLight, [x + side * 0.3, 0.36, z + 0.3], [x + side * 0.15, 0.7, z + 0.38], 0.03);
      break;
    }
  }
}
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
  // The kitchen garden behind: dug beds of greens inside a wattle fence; the family's yard takes the far end of it.
  const gz = -d / 2 - 0.55, gw = Math.min(w + 0.4, 4.4);
  const yard = b.yard && b.yard !== 'garden' ? b.yard : null, side = -chimSide; // the yard sits away from the chimney end
  const bedW = yard ? gw * 0.52 : gw, bedX = yard ? -side * (gw - bedW) / 2 : 0;
  k.box(gardenSoil, bedW, 0.1, 0.9, bedX, 0.05, gz);
  const cols = yard ? 3 : 5;
  for (let i = 0; i < 3; i++) for (let j = 0; j < cols; j++) {
    const g = greens[(i + j + b.id) % 3];
    k.add(g, new THREE.IcosahedronGeometry(0.17 + r() * 0.06, 0).translate(bedX - bedW / 2 + 0.4 + (j * (bedW - 0.8)) / (cols - 1), 0.2, gz - 0.28 + i * 0.28));
  }
  if (yard) drawYard(k, yard, side * (gw / 2 - (gw - bedW) / 2), gz, (gw - bedW) - 0.1, side, r);
  k.fence([-gw / 2 - 0.1, gz - 0.5], [gw / 2 + 0.1, gz - 0.5], 0.5);
  k.fence([-gw / 2 - 0.1, gz - 0.5], [-gw / 2 - 0.1, gz + 0.4], 0.5);
  k.fence([gw / 2 + 0.1, gz - 0.5], [gw / 2 + 0.1, gz + 0.4], 0.5);

  const g = new THREE.Group();
  g.position.z = z0;
  k.build(g);
  body.add(g);
  return { smoke: [smoke[0], smoke[1], smoke[2] + z0] };
}
