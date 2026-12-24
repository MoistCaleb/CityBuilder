// Renderer, camera, lights, sky and seasons; the countryside (terrain.ts, vegetation.ts, crossings.ts).
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';

import { snowUniform } from './snow';
import { buildRoadOn, buildTerrain, buildWater } from './terrain';
import { buildVegetation, type Vegetation } from './vegetation';
import { buildOreSigns } from './ore';
import { buildCrossings } from './crossings';

export { snowUniform, withSnow } from './snow';

export interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  ground: THREE.Mesh;
  resize(): void;
  update(t: number, seasonF: number, dayT: number): void;
  clearTrees(x: number, z: number, w: number, d: number): void;
  veg: Vegetation;
}

export function createWorld(canvas: HTMLCanvasElement, avoid: (x: number, z: number) => boolean): World {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const sky = new THREE.Color();
  scene.background = sky;
  // Haze: the town is clear, the hills fade into the sky, the far ridges are only shapes.
  scene.fog = new THREE.Fog(0xc9b99a, 150, 520);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 900);
  camera.position.set(30, 48, 52);
  const controls = new MapControls(camera, canvas);
  controls.target.set(0, 0, 4);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.minDistance = 10;
  controls.maxDistance = 150;
  controls.maxPolarAngle = Math.PI * 0.42;
  controls.minPolarAngle = Math.PI * 0.1;
  controls.screenSpacePanning = false;
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

  const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x5a4a35, 0.6);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 280 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.05;
  scene.add(hemi, sun, sun.target);

  // The land: flat town square, hills, the river, the road on to Eastmere, and the ways across.
  const terrain = buildTerrain();
  const ground = terrain.mesh;
  const water = buildWater();
  scene.add(ground, water.mesh, buildRoadOn(), buildCrossings());
  const veg = buildVegetation(avoid);
  scene.add(veg.group);
  scene.add(buildOreSigns()); // rust seeps and quartz rock over the ore (geology.ts)

  function clearTrees(x: number, z: number, w: number, d: number) {
    veg.clear(x, z, w, d);
  }

  const skyDay = new THREE.Color(0xc9d4dc), skyDusk = new THREE.Color(0xd98c5a), skyNight = new THREE.Color(0x2c3850);

  function update(_t: number, seasonF: number, dayT: number) {
    const idx = Math.floor(seasonF) % 4, f = seasonF - Math.floor(seasonF), next = (idx + 1) % 4;
    snowUniform.value = idx === 3 ? Math.min(1, f * 1.8) : idx === 0 && seasonF >= 4 ? Math.max(0, 1 - f * 4) : 0;
    terrain.season(idx, next, smooth(0.7, 1, f));
    veg.season(idx, next, smooth(0.6, 1, f));
    water.uTime.value = performance.now() / 1000; // real time: the river runs while the game is paused

    const height = -Math.cos(dayT * Math.PI * 2);
    const az = dayT * Math.PI * 2 - Math.PI / 2;
    const tg = controls.target;
    sun.position.set(tg.x + Math.cos(az) * 80, 8 + Math.max(0, height) * 90, tg.z + 35);
    sun.target.position.set(tg.x, 0, tg.z);
    sun.intensity = 2.4 * smooth(0, 0.25, height);
    const dusk = 1 - smooth(0, 0.35, Math.abs(height));
    sun.color.setRGB(1, 0.85 - dusk * 0.3, 0.7 - dusk * 0.4);
    hemi.intensity = 0.55 + 0.25 * smooth(-0.2, 0.4, height);
    hemi.color.setRGB(0.75 + 0.2 * smooth(-0.2, 0.4, height), 0.8 + 0.15 * smooth(-0.2, 0.4, height), 1);
    sky.copy(skyNight).lerp(skyDay, smooth(-0.15, 0.35, height)).lerp(skyDusk, dusk * 0.5 * (height > -0.2 ? 1 : 0));
    (scene.fog as THREE.Fog).color.copy(sky);
    water.uSky.value.copy(sky);
  }

  function resize() {
    // Measure the canvas itself (it fills the body, sized by 100dvh) rather than trusting innerHeight.
    const el = renderer.domElement, w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return { renderer, scene, camera, controls, ground, resize, update, clearTrees, veg };
}

export function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
