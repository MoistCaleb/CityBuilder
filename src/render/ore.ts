// Signs of ore on the ground, so the veins can be found without the Ore layer: rust-red seeps and orange-stained
// stones in the wet ground where there is bog iron, and low grey rock streaked with white quartz along the silver veins.
// Fixed for the map (geology.ts), built once into one merged kit mesh.
import * as THREE from 'three';
import { MAP_HALF } from '../sim/data';
import { oreAt } from '../sim/geology';
import { isWater } from '../sim/terrain';
import { Kit, rng, std } from './kit';

const RUST = std(0x9a4a22, 1, true, 0.18);
const RUST_DARK = std(0x6e3518, 1, true, 0.15);
const STONE = std(0x8a8984, 1, true, 0.14);
const STONE_DARK = std(0x6c6b67, 1, true, 0.12);
const QUARTZ = std(0xeeeae0, 0.6, true, 0.06);

export function buildOreSigns(): THREE.Group {
  const k = new Kit(), r = rng(9173), g = new THREE.Group();
  const step = 2.2, lim = MAP_HALF - 3;
  for (let x = -lim; x <= lim; x += step) for (let z = -lim; z <= lim; z += step) {
    const px = x + (r() - 0.5) * step, pz = z + (r() - 0.5) * step;
    if (isWater(px, pz, 0.6)) continue;
    const fe = oreAt('iron', px, pz), ag = oreAt('silver', px, pz);
    if (ag > 0.3 && r() < ag * 0.75) {
      // A low outcrop: two or three tilted slabs, one with a white quartz band.
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const sx = 0.35 + r() * 0.6, sz = 0.3 + r() * 0.5, sy = 0.12 + r() * 0.22;
        const ox = px + (r() - 0.5) * 0.9, oz = pz + (r() - 0.5) * 0.9, ry = r() * Math.PI, rx = (r() - 0.5) * 0.5, rz = (r() - 0.5) * 0.5;
        k.box(r() < 0.5 ? STONE : STONE_DARK, sx, sy, sz, ox, sy * 0.35, oz, ry, rx, rz);
        if (r() < 0.6 + ag * 0.3) k.box(QUARTZ, sx * 1.02, sy * 0.28, 0.07, ox, sy * 0.4, oz, ry, rx, rz);
      }
    } else if (fe > 0.4 && r() < fe * 0.65) {
      // A rusty seep: flat stained patches with a few orange stones.
      const w = 0.6 + r() * 1.1, d = 0.5 + r() * 0.9;
      k.box(r() < 0.6 ? RUST : RUST_DARK, w, 0.02, d, px, 0.012 + r() * 0.006, pz, r() * Math.PI);
      if (r() < 0.45) k.box(RUST_DARK, 0.18 + r() * 0.14, 0.1, 0.14 + r() * 0.12, px + (r() - 0.5) * w, 0.05, pz + (r() - 0.5) * d, r() * Math.PI, 0.2, 0.1);
    }
  }
  k.build(g);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; o.raycast = () => {}; } });
  return g;
}
