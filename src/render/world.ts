// Renderer, camera, lights, sky, seasons, ground and trees.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';

export const snowUniform = { value: 0 };

/** Adds snow that settles on upward-facing surfaces (shared uniform). `bias` lets it lie on steeper slopes (thatch).
 *  `cover` caps how much snow lies (fields: thin, so they still read); `rows` makes it lie only in the dark rows of
 *  the material's map (a field's furrows), leaving the ridges showing through. */
export function withSnow<T extends THREE.MeshStandardMaterial>(m: T, bias = 0, opt: { cover?: number; rows?: boolean } = {}): T {
  const b = bias.toFixed(2), cover = (opt.cover ?? 1).toFixed(2), rows = !!opt.rows;
  m.customProgramCacheKey = () => `snow${b}_${cover}_${rows}`; // the shader text differs by these, so don't share programs across them
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSnow = snowUniform;
    shader.vertexShader = 'varying float vSnowUp;\nvarying vec2 vSnowXZ;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 snowN = objectNormal;
        vec4 snowWP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          snowN = mat3(instanceMatrix) * snowN;
          snowWP = instanceMatrix * snowWP;
        #endif
        vSnowUp = normalize(mat3(modelMatrix) * snowN).y + ${b};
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
        float snowN = snowNoise(vSnowXZ * 0.35) * 0.65 + snowNoise(vSnowXZ * 1.7) * 0.35;
        float snowFacing = smoothstep(0.3, 0.9, vSnowUp);
        float snowCover = smoothstep(0.0, 0.15, snowFacing * (0.6 + snowN * 0.5) - (1.0 - uSnow)) * step(0.01, uSnow);
        snowCover *= ${cover};
        ${rows ? '\n#ifdef USE_MAP\n        snowCover *= mix(0.1, 1.0, step(0.85, texture2D(map, vMapUv).r));\n#endif\n' : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.96), snowCover);`);
  };
  return m;
}

export interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: MapControls;
  ground: THREE.Mesh;
  resize(): void;
  update(t: number, seasonF: number, dayT: number): void;
  clearTrees(x: number, z: number, w: number, d: number): void;
}

const GROUND_COLORS = [0x6a8040, 0x68843c, 0x84744a, 0x6d6150];
const LEAF_COLORS = [0x6a9a3a, 0x4a7a2a, 0xb0602a, 0x5a4a38];

export function createWorld(canvas: HTMLCanvasElement, avoid: (x: number, z: number) => boolean): World {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const sky = new THREE.Color();
  scene.background = sky;
  scene.fog = new THREE.Fog(0xc9b99a, 110, 260);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 700);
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

  const groundMat = withSnow(new THREE.MeshStandardMaterial({ color: GROUND_COLORS[0], roughness: 1 }));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Trees: dense outside the town, a few inside. Kept as positions so building sites can clear them.
  const rand = mulberry32(11);
  const trunkMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }));
  const pineMat = withSnow(new THREE.MeshStandardMaterial({ color: 0x2f4a2c, roughness: 1, flatShading: true }));
  const leafMat = withSnow(new THREE.MeshStandardMaterial({ color: LEAF_COLORS[0], roughness: 1, flatShading: true }));
  const MAX = 900;
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.15, 0.25, 1.6, 5), trunkMat, MAX);
  const pines = new THREE.InstancedMesh(new THREE.ConeGeometry(1.4, 4, 6), pineMat, MAX);
  const leafy = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.6, 0), leafMat, MAX);
  type Tree = { x: number; z: number; s: number; pine: boolean; slot: number };
  const trees: Tree[] = [];
  const tmp = new THREE.Object3D();
  let nt = 0, np = 0, nl = 0;
  for (let i = 0; i < MAX * 3 && nt < MAX; i++) {
    const x = (rand() * 2 - 1) * 150, z = (rand() * 2 - 1) * 150;
    const r = Math.hypot(x * 0.8, z);
    const westWood = x < -34 && x > -70 && Math.abs(z) < 30; // the Thornes' woodlot
    if (r < 46 && !westWood && rand() > 0.02) continue;
    if (avoid(x, z)) continue;
    const pine = rand() < 0.5;
    const s = 0.8 + rand() * 0.7;
    const slot = pine ? np++ : nl++;
    trees.push({ x, z, s, pine, slot });
    tmp.position.set(x, 0.8 * s, z); tmp.scale.setScalar(s); tmp.rotation.set(0, rand() * 6, 0); tmp.updateMatrix();
    trunks.setMatrixAt(nt++, tmp.matrix);
    tmp.position.y = (pine ? 3.2 : 2.8) * s; tmp.updateMatrix();
    (pine ? pines : leafy).setMatrixAt(slot, tmp.matrix);
  }
  trunks.count = nt; pines.count = np; leafy.count = nl;
  for (const m of [trunks, pines, leafy]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }

  // Eastmere signpost at the end of the east road.
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 0.3), trunkMat);
  post.position.set(77, 1.5, -5.5);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 0.12), new THREE.MeshStandardMaterial({ color: 0x8a6a42 }));
  sign.position.set(77.6, 2.6, -5.5);
  sign.rotation.y = 0.3;
  for (const m of [post, sign]) { m.castShadow = true; scene.add(m); }

  function clearTrees(x: number, z: number, w: number, d: number) {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    trees.forEach((t, i) => {
      if (Math.abs(t.x - x) < w / 2 + 1.5 && Math.abs(t.z - z) < d / 2 + 1.5) {
        trunks.setMatrixAt(i, zero);
        (t.pine ? pines : leafy).setMatrixAt(t.slot, zero);
      }
    });
    trunks.instanceMatrix.needsUpdate = pines.instanceMatrix.needsUpdate = leafy.instanceMatrix.needsUpdate = true;
  }

  const c1 = new THREE.Color(), c2 = new THREE.Color();
  const skyDay = new THREE.Color(0xc9d4dc), skyDusk = new THREE.Color(0xd98c5a), skyNight = new THREE.Color(0x2c3850);

  function update(_t: number, seasonF: number, dayT: number) {
    const idx = Math.floor(seasonF) % 4, f = seasonF - Math.floor(seasonF), next = (idx + 1) % 4;
    snowUniform.value = idx === 3 ? Math.min(1, f * 1.8) : idx === 0 && seasonF >= 4 ? Math.max(0, 1 - f * 4) : 0;
    groundMat.color.copy(c1.set(GROUND_COLORS[idx]).lerp(c2.set(GROUND_COLORS[next]), smooth(0.7, 1, f)));
    leafMat.color.copy(c1.set(LEAF_COLORS[idx]).lerp(c2.set(LEAF_COLORS[next]), smooth(0.6, 1, f)));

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
  }

  function resize() {
    // Measure the canvas itself (it fills the body, sized by 100dvh) rather than trusting innerHeight.
    const el = renderer.domElement, w = el.clientWidth || window.innerWidth, h = el.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  return { renderer, scene, camera, controls, ground, resize, update, clearTrees };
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
