// Device test: can iPhone Safari run a tilted 3D town with hundreds of villagers,
// a moving sun with shadows, and snow building up? Grey-box art only.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { STRIDE, TICK_HZ } from './simShared';

const HALF = 60; // town area is 120 x 120 metres
const MAX_VILLAGERS = 1000;
const DAY_SECONDS = 90; // one in-game day at 1x speed
const SEASON_DAYS = 2; // short seasons so snow can be watched building up
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;

// ---------- renderer, scene, camera ----------
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const pixelRatios = [1, 1.5, 2, window.devicePixelRatio];
let pixelRatioIndex = 2;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc9b99a, 90, 230);

const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 600);
camera.position.set(45, 55, 60);

const controls = new MapControls(camera, canvas);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
controls.minDistance = 12;
controls.maxDistance = 170;
controls.maxPolarAngle = Math.PI * 0.42; // keep the tilted town view
controls.minPolarAngle = Math.PI * 0.12;
controls.screenSpacePanning = false;
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };

// ---------- lights ----------
const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x5a4a35, 0.6);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera;
sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 260;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// ---------- snow shader (shared uniform) ----------
const snow = { value: 0 };
function withSnow<T extends THREE.MeshStandardMaterial>(m: T): T {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = snow;
    shader.vertexShader = 'varying float vSnowUp;\nvarying vec2 vSnowXZ;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 snowN = objectNormal;
        vec4 snowWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          snowN = mat3(instanceMatrix) * snowN;
          snowWP = instanceMatrix * snowWP;
        #endif
        vSnowUp = normalize(mat3(modelMatrix) * snowN).y;
        vSnowXZ = (modelMatrix * snowWP).xz;`);
    shader.fragmentShader = `uniform float uSnow;
      varying float vSnowUp;
      varying vec2 vSnowXZ;
      float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float snowNoise(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x),
                   mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y);
      }\n` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float snowN = snowNoise(vSnowXZ * 0.45) * 0.6 + snowNoise(vSnowXZ * 2.1) * 0.4;
        float snowFacing = smoothstep(0.25, 0.9, vSnowUp);
        float snowCover = smoothstep(0.0, 0.2, snowFacing * (0.55 + snowN * 0.6) - (1.0 - uSnow));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), snowCover);`);
  };
  return m;
}

// ---------- ground ----------
const groundMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x6f7d45, roughness: 1 }));
const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// ---------- buildings (placeholder houses in a few clusters) ----------
type Footprint = { x: number; z: number; r: number };
const footprints: Footprint[] = [];
const wallMat = withSnow(new THREE.MeshStandardMaterial({ color: 0xb59a74, roughness: 0.95 }));
const roofMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x7a5a3a, roughness: 0.9 }));
const windowMat = new THREE.MeshStandardMaterial({ color: 0x2a1d10, emissive: 0xffa040, emissiveIntensity: 0 });
const windowGeo = new THREE.PlaneGeometry(0.7, 0.7);
const windowPositions: THREE.Matrix4[] = [];

function addHouse(x: number, z: number, w: number, d: number, h: number, rot: number) {
  const g = new THREE.Group();
  const walls = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  walls.position.y = h / 2;
  const roofH = Math.max(w, d) * 0.55;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(w, d) / 2 * 1.08, roofH, 4, 1), roofMat);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
  roof.position.y = h + roofH / 2;
  for (const m of [walls, roof]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  scene.add(g);
  g.updateMatrixWorld(true);
  // one lit window on the front and back
  for (const side of [1, -1]) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(0, h * 0.55, side * (d / 2 + 0.02)).applyMatrix4(g.matrixWorld),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rot + (side < 0 ? Math.PI : 0), 0)),
      new THREE.Vector3(1, 1, 1),
    );
    windowPositions.push(m);
  }
  footprints.push({ x, z, r: Math.max(w, d) / 2 });
}

const rand = mulberry32(7);
const clusters = [[0, 0, 14], [-32, 18, 9], [28, -22, 10], [24, 30, 7], [-26, -28, 8]];
for (const [cx, cz, n] of clusters) {
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const r = 5 + rand() * 12;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (footprints.some((f) => Math.hypot(f.x - x, f.z - z) < f.r + 4)) continue;
    addHouse(x, z, 3 + rand() * 2.5, 4 + rand() * 3, 2.4 + rand() * 1.2, a + Math.PI / 2);
  }
}
// a taller "church" so there's a landmark
addHouse(6, -12, 5, 9, 6, 0.3);
const tower = new THREE.Mesh(new THREE.BoxGeometry(2.6, 11, 2.6), wallMat);
tower.position.set(6 + Math.sin(0.3) * 5.2, 5.5, -12 + Math.cos(0.3) * 5.2);
tower.castShadow = tower.receiveShadow = true;
scene.add(tower);

const windows = new THREE.InstancedMesh(windowGeo, windowMat, windowPositions.length);
windowPositions.forEach((m, i) => windows.setMatrixAt(i, m));
scene.add(windows);

// ---------- trees (instanced): pines + leafy trees that change with the seasons ----------
const trunkMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }));
const pineMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x2f4a2c, roughness: 1, flatShading: true }));
const leafMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x55702f, roughness: 1, flatShading: true }));
const TREES = 700;
const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.25, 1.6, 5), trunkMat, TREES);
const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 4, 6), pineMat, TREES);
const leafy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.6, 0), leafMat, TREES);
let trunkCount = 0, pineCount = 0, leafCount = 0;
const tmp = new THREE.Object3D();
for (let i = 0; i < TREES; i++) {
  let x = 0, z = 0;
  for (let tries = 0; tries < 20; tries++) {
    x = (rand() * 2 - 1) * 140; z = (rand() * 2 - 1) * 140;
    if (Math.hypot(x, z) > 48 || rand() < 0.04) break;
  }
  if (footprints.some((f) => Math.hypot(f.x - x, f.z - z) < f.r + 2)) continue;
  const s = 0.8 + rand() * 0.7;
  tmp.position.set(x, 0.8 * s, z); tmp.scale.setScalar(s); tmp.rotation.set(0, rand() * 6, 0); tmp.updateMatrix();
  trunks.setMatrixAt(trunkCount++, tmp.matrix);
  if (rand() < 0.5) {
    tmp.position.set(x, 3.2 * s, z); tmp.updateMatrix(); pines.setMatrixAt(pineCount++, tmp.matrix);
  } else {
    tmp.position.set(x, 2.8 * s, z); tmp.updateMatrix(); leafy.setMatrixAt(leafCount++, tmp.matrix);
  }
}
trunks.count = trunkCount; pines.count = pineCount; leafy.count = leafCount;
for (const m of [trunks, pines, leafy]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }

// ---------- villagers (instanced blocks, positions from the worker) ----------
const villagerGeo = new THREE.BoxGeometry(0.45, 1.6, 0.35);
villagerGeo.translate(0, 0.8, 0);
const villagerMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
const villagers = new THREE.InstancedMesh(villagerGeo, villagerMat, MAX_VILLAGERS);
villagers.castShadow = true;
villagers.frustumCulled = false;
const clothes = [0x6b5a45, 0x7d6a52, 0x5a4b3c, 0x8a7a5e, 0x4e5a4a, 0x6a4f3a, 0x9a3b2a, 0x3f4f6a];
for (let i = 0; i < MAX_VILLAGERS; i++) villagers.setColorAt(i, new THREE.Color(clothes[(rand() * clothes.length) | 0]));
scene.add(villagers);

const worker = new Worker(new URL('./devtest.worker.ts', import.meta.url), { type: 'module' });
let villagerCount = 300;
let prev: Float32Array | null = null;
let curr: Float32Array | null = null;
let lastSnapshotAt = 0;
worker.onmessage = (e: MessageEvent<{ tick: number; positions: Float32Array }>) => {
  prev = curr;
  curr = e.data.positions;
  lastSnapshotAt = performance.now();
};
function startSim() {
  prev = curr = null;
  villagers.count = villagerCount;
  worker.postMessage({ type: 'init', count: villagerCount, buildings: footprints, half: HALF });
}
startSim();

// ---------- time, sun, seasons ----------
let timeScale = 1;
let gameTime = DAY_SECONDS * 0.3; // start in the morning
const groundColors = [0x6f7d45, 0x7a8540, 0x84744a, 0x6d6150];
const leafColors = [0x6a8a3a, 0x55702f, 0xb0602a, 0x5a4a38];
const tmpColor = new THREE.Color();
const tmpColor2 = new THREE.Color();
const skyColor = new THREE.Color();
scene.background = skyColor;
const skyDay = new THREE.Color(0xc9d4dc), skyDusk = new THREE.Color(0xd98c5a), skyNight = new THREE.Color(0x14161f);

function seasonState() {
  const days = gameTime / DAY_SECONDS;
  const seasonF = (days / SEASON_DAYS) % 4; // 0..4
  const idx = Math.floor(seasonF);
  return { days, idx, t: seasonF - idx, dayT: (gameTime % DAY_SECONDS) / DAY_SECONDS };
}

function updateWorld() {
  const { idx, t, dayT } = seasonState();
  // Snow: builds through winter, melts early in spring.
  snow.value = idx === 3 ? Math.min(1, t * 1.6) : idx === 0 ? Math.max(0, 1 - t * 3) : 0;

  const next = (idx + 1) % 4;
  groundMat.color.copy(tmpColor.set(groundColors[idx]).lerp(tmpColor2.set(groundColors[next]), t));
  leafMat.color.copy(tmpColor.set(leafColors[idx]).lerp(tmpColor2.set(leafColors[next]), t));

  // Sun arc: rises in the east, sets in the west; below horizon at night.
  const height = -Math.cos(dayT * Math.PI * 2); // -1 at midnight, 1 at noon
  const az = dayT * Math.PI * 2 - Math.PI / 2; // east at dawn, west at dusk
  const target = controls.target;
  sun.position.set(target.x + Math.cos(az) * 80, target.y + 8 + Math.max(0, height) * 90, target.z + 35);
  sun.target.position.copy(target);
  sun.intensity = 2.4 * smooth(0.0, 0.25, height);
  const dusk = 1 - smooth(0.0, 0.35, Math.abs(height));
  sun.color.setRGB(1, 0.85 - dusk * 0.3, 0.7 - dusk * 0.4);
  hemi.intensity = 0.15 + 0.5 * smooth(-0.2, 0.4, height);

  const sky = tmpColor.copy(skyNight).lerp(skyDay, smooth(-0.15, 0.35, height)).lerp(skyDusk, dusk * 0.55 * (height > -0.2 ? 1 : 0));
  skyColor.copy(sky);
  (scene.fog as THREE.Fog).color.copy(sky);
  windowMat.emissiveIntensity = 2.5 * (1 - smooth(-0.05, 0.2, height));
}

// ---------- HUD ----------
const statsEl = document.getElementById('stats')!;
const buttonsEl = document.getElementById('buttons')!;
const hud = document.getElementById('hud')!;
let shadowsOn = true;

function button(label: () => string, onTap: () => void) {
  const b = document.createElement('button');
  b.textContent = label();
  b.addEventListener('click', () => { onTap(); b.textContent = label(); });
  buttonsEl.appendChild(b);
  return b;
}
button(() => `Villagers ${villagerCount}`, () => {
  villagerCount = villagerCount === 300 ? 600 : villagerCount === 600 ? 1000 : 300;
  startSim();
});
button(() => `Shadows ${shadowsOn ? 'on' : 'off'}`, () => {
  shadowsOn = !shadowsOn;
  sun.castShadow = shadowsOn;
});
button(() => `Res ${pixelRatios[pixelRatioIndex].toFixed(2).replace(/\.?0+$/, '')}x`, () => {
  pixelRatioIndex = (pixelRatioIndex + 1) % pixelRatios.length;
  resize();
});
button(() => `Speed ${timeScale}x`, () => {
  timeScale = timeScale === 1 ? 4 : timeScale === 4 ? 16 : timeScale === 16 ? 0 : 1;
  worker.postMessage({ type: 'speed', value: Math.min(timeScale, 4) });
});
button(() => 'Next season', () => {
  const { days } = seasonState();
  const seasonLen = SEASON_DAYS * DAY_SECONDS;
  gameTime = (Math.floor(days / SEASON_DAYS) + 1) * seasonLen + DAY_SECONDS * 0.45;
});
button(() => 'Copy stats', () => {
  navigator.clipboard?.writeText(statsEl.textContent ?? '').catch(() => {});
});
button(() => 'Hide', () => {
  hud.style.opacity = '0';
  setTimeout(() => (hud.style.opacity = '1'), 6000);
});

// ---------- resize ----------
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(pixelRatios[pixelRatioIndex], window.devicePixelRatio));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
window.visualViewport?.addEventListener('resize', resize);
resize();

// ---------- loop ----------
const timer = new THREE.Timer();
let frames = 0, frameAccum = 0, worst = 0, fps = 0, avgMs = 0, worstMs = 0;
const v = new THREE.Vector3();

function frame(now: number) {
  timer.update(now);
  const dt = Math.min(timer.getDelta(), 0.1);
  gameTime += dt * timeScale;
  controls.update();
  updateWorld();

  // Interpolate villagers between the two latest sim snapshots.
  if (curr) {
    const alpha = Math.min(1, (performance.now() - lastSnapshotAt) / (1000 / TICK_HZ));
    const p = prev && prev.length === curr.length ? prev : curr;
    const n = Math.min(villagerCount, curr.length / STRIDE);
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      v.set(p[o] + (curr[o] - p[o]) * alpha, 0, p[o + 1] + (curr[o + 1] - p[o + 1]) * alpha);
      tmp.position.copy(v);
      tmp.rotation.set(0, curr[o + 2], 0);
      tmp.scale.setScalar(1);
      tmp.updateMatrix();
      villagers.setMatrixAt(i, tmp.matrix);
    }
    villagers.instanceMatrix.needsUpdate = true;
  }

  renderer.render(scene, camera);

  frames++; frameAccum += dt; worst = Math.max(worst, dt);
  if (frameAccum >= 1) {
    fps = frames / frameAccum; avgMs = (frameAccum / frames) * 1000; worstMs = worst * 1000;
    frames = 0; frameAccum = 0; worst = 0;
    updateStats();
  }
  requestAnimationFrame(frame);
}

function updateStats() {
  const { idx, dayT } = seasonState();
  const hh = Math.floor(dayT * 24), mm = Math.floor((dayT * 24 - hh) * 60);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: standalone)').matches;
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  statsEl.textContent =
    `${fps.toFixed(0)} fps  avg ${avgMs.toFixed(1)}ms  worst ${worstMs.toFixed(0)}ms\n` +
    `villagers ${villagerCount}  draw calls ${renderer.info.render.calls}  tris ${(renderer.info.render.triangles / 1000).toFixed(0)}k\n` +
    `${SEASONS[idx]}  ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}  snow ${(snow.value * 100).toFixed(0)}%\n` +
    `viewport ${window.innerWidth}x${window.innerHeight}  dpr ${window.devicePixelRatio}\n` +
    `screen ${screen.width}x${screen.height}  render ${size.x}x${size.y}\n` +
    `${standalone ? 'home screen app' : 'in browser'}`;
}

requestAnimationFrame(frame);

// ---------- helpers ----------
function smooth(e0: number, e1: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
