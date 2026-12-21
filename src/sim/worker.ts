// Worker entry: runs the simulation at a fixed step and streams frames/state to the main thread.
import { Sim } from './sim';
import type { Card, FromSim, ToSim } from './types';

const post = (m: FromSim, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
const sim = new Sim(post);
const STEP = 0.05; // seconds of game time per sub-step
let started = false;
let lastCard: Card | null | undefined;
let ticks = 0;

function sendCard() {
  const c = sim.s.cards[0] ?? null;
  if (c !== lastCard) { lastCard = c; post({ type: 'card', card: c }); }
}

setInterval(() => {
  if (!started) return;
  for (let i = 0; i < sim.speed; i++) sim.tick(STEP);
  sim.frame();
  sendCard();
  if (++ticks % 5 === 0) post({ type: 'state', state: sim.uiState() });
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
  } else {
    sim.handle(msg);
  }
  sendCard();
  post({ type: 'state', state: sim.uiState() });
};
