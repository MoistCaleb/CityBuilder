// Worker entry: runs the simulation at a fixed step and streams frames/state to the main thread.
import { Sim } from './sim';
import type { Card, FromSim, ToSim } from './types';

const post = (m: FromSim, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
const sim = new Sim(post);
const STEP = 0.05; // seconds of game time per sub-step
const SKIP_STEPS = 60; // sub-steps per 50 ms tick while skipping ahead (60x: a season in ~5 s)
let started = false;
let lastCard: Card | null | undefined;
let ticks = 0;
let warOn = false;

function sendCard() {
  const c = sim.s.cards[0] ?? null;
  if (c !== lastCard) { lastCard = c; post({ type: 'card', card: c }); }
}

setInterval(() => {
  if (!started) return;
  if (sim.s?.war && sim.s.war.phase !== 'march' && sim.s.war.phase !== 'siege') sim.tick(STEP); // a battle runs at its own pace, whatever the town's speed
  else if (sim.skip) {
    // Fast-forward, but never hog the worker for more than ~35 ms of a 50 ms tick.
    const t0 = performance.now();
    for (let i = 0; i < SKIP_STEPS && sim.skip && performance.now() - t0 < 35; i++) sim.tick(STEP);
  } else {
    for (let i = 0; i < sim.speed; i++) sim.tick(STEP);
  }
  sim.frame();
  if (sim.moments.length) { if (!sim.skip) post({ type: 'moments', list: sim.moments }); sim.moments = []; }
  sendCard();
  // A war is streamed every tick (the battle moves smoothly); once more when it ends.
  const shown = sim.s?.war && sim.s.war.phase !== 'march' && sim.s.war.phase !== 'siege' ? sim.s.war : null; // an army on the road shows on the Region map, not here
  if (shown || warOn) { post({ type: 'war', war: shown }); warOn = !!shown; }
  if (++ticks % 5 === 0) post({ type: 'state', state: sim.uiState() });
  if (ticks % 400 === 0) sim.save(); // every 20 s as well as each season: closing the app loses little
}, 50);

self.onmessage = (e: MessageEvent<ToSim>) => {
  const msg = e.data;
  if (msg.type === 'start' || msg.type === 'newGame') {
    let loaded = false;
    if (msg.type === 'start' && msg.save) {
      try { sim.load(msg.save); loaded = true; } catch { loaded = false; }
    }
    if (!loaded) sim.newGame();
    started = true;
    lastCard = undefined;
  } else if (msg.type === 'saveNow') {
    if (started) sim.save();
  } else {
    sim.handle(msg);
    if (msg.type === 'place' || msg.type === 'demolish' || msg.type === 'decide' || msg.type === 'policy') sim.save();
  }
  if (!started) return; // on the title screen: no town yet
  sendCard();
  post({ type: 'state', state: sim.uiState() });
};
