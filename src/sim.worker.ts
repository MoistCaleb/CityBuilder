// Simulation worker: owns villager state and steps it at a fixed rate.
// The main thread only renders; it receives positions as a transferable buffer.
import { STRIDE, TICK_HZ } from './simShared';

export type SimInit = {
  type: 'init';
  count: number;
  buildings: { x: number; z: number; r: number }[];
  half: number; // half-size of the walkable area
};
export type SimCommand = SimInit | { type: 'speed'; value: number };

let count = 0;
let pos = new Float32Array(0);
let target = new Float32Array(0);
let speed = new Float32Array(0);
let wait = new Float32Array(0);
let buildings: SimInit['buildings'] = [];
let half = 50;
let timeScale = 1;
let tick = 0;

function pickTarget(i: number) {
  // Mostly walk between buildings (like hauling); sometimes wander.
  if (buildings.length && Math.random() < 0.8) {
    const b = buildings[(Math.random() * buildings.length) | 0];
    const a = Math.random() * Math.PI * 2;
    target[i * 2] = b.x + Math.cos(a) * (b.r + 1.2);
    target[i * 2 + 1] = b.z + Math.sin(a) * (b.r + 1.2);
  } else {
    target[i * 2] = (Math.random() * 2 - 1) * half * 0.9;
    target[i * 2 + 1] = (Math.random() * 2 - 1) * half * 0.9;
  }
}

function init(msg: SimInit) {
  count = msg.count;
  buildings = msg.buildings;
  half = msg.half;
  pos = new Float32Array(count * STRIDE);
  target = new Float32Array(count * 2);
  speed = new Float32Array(count);
  wait = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * STRIDE] = (Math.random() * 2 - 1) * half * 0.6;
    pos[i * STRIDE + 1] = (Math.random() * 2 - 1) * half * 0.6;
    speed[i] = 1.1 + Math.random() * 0.6; // metres per second
    wait[i] = Math.random() * 3;
    pickTarget(i);
  }
}

function step(dt: number) {
  for (let i = 0; i < count; i++) {
    if (wait[i] > 0) {
      wait[i] -= dt;
      continue;
    }
    const o = i * STRIDE;
    const dx = target[i * 2] - pos[o];
    const dz = target[i * 2 + 1] - pos[o + 1];
    const d = Math.hypot(dx, dz);
    const s = speed[i] * dt;
    if (d <= s) {
      pos[o] = target[i * 2];
      pos[o + 1] = target[i * 2 + 1];
      wait[i] = 1 + Math.random() * 4; // "working" at the destination
      pickTarget(i);
    } else {
      pos[o] += (dx / d) * s;
      pos[o + 1] += (dz / d) * s;
      pos[o + 2] = Math.atan2(dx, dz);
    }
  }
}

let last = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = Math.min(0.25, (now - last) / 1000) * timeScale;
  last = now;
  if (!count) return;
  step(dt);
  tick++;
  const out = pos.slice(); // copy so we can transfer ownership
  (self as unknown as Worker).postMessage({ tick, positions: out }, [out.buffer]);
}, 1000 / TICK_HZ);

self.onmessage = (e: MessageEvent<SimCommand>) => {
  const msg = e.data;
  if (msg.type === 'init') init(msg);
  else if (msg.type === 'speed') timeScale = msg.value;
};
