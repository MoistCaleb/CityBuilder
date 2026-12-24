// People's lives, shown in the town itself: a speech bubble over someone when something happens to them
// (married, a baby, moving in, a master's craft, back from Eastmere, a death), and small marks over the heads of
// people who are hungry, sick or cold. DOM labels laid over the canvas, placed by projecting world positions
// each frame. Tapping a bubble or a mark opens that person.
import * as THREE from 'three';
import type { Moment, UIState } from '../sim/types';
import { icon } from './icons';

const LIFE = 6500; // ms a bubble stays up
const FADE = 900; // ms it takes to fade
const MAX_BUBBLES = 6;
const MAX_MARKS = 30;
const FAR = 150; // camera distance beyond which the head marks are hidden (too small to read)

interface Bubble { m: Moment; born: number; el: HTMLDivElement }

export class Bubbles {
  private root: HTMLDivElement;
  private list: Bubble[] = [];
  private marks: HTMLDivElement[] = [];
  private state: UIState | null = null;
  private v3 = new THREE.Vector3();

  constructor(parent: HTMLElement, private positions: Map<number, THREE.Vector3>, private onPick: (villagerId: number) => void) {
    this.root = document.createElement('div');
    this.root.id = 'bubbles';
    parent.appendChild(this.root);
    this.root.addEventListener('pointerup', (e) => {
      const t = (e.target as HTMLElement).closest('[data-v]') as HTMLElement | null;
      if (t?.dataset.v) { e.stopPropagation(); this.onPick(Number(t.dataset.v)); }
    });
  }

  setState(s: UIState) { this.state = s; }

  add(list: Moment[]) {
    const now = performance.now();
    for (const m of list) {
      const el = document.createElement('div');
      el.className = `bubble ${m.tone}`;
      el.innerHTML = `${icon(m.icon, 'sm')}<span>${m.text}</span>`;
      const vid = 'v' in m.at ? m.at.v : null;
      if (vid != null) el.dataset.v = String(vid);
      this.root.appendChild(el);
      this.list.push({ m, born: now, el });
    }
    // Too many at once (a busy season end): keep the newest.
    while (this.list.length > MAX_BUBBLES) this.list.shift()!.el.remove();
  }

  /** Where a moment is, in the world (null: nowhere to show it). */
  private where(m: Moment): THREE.Vector3 | null {
    const s = this.state;
    const at = m.at;
    if ('v' in at) {
      const p = this.positions.get(at.v);
      if (p && p.y > -50) return this.v3.set(p.x, 2.5, p.z);
      // Indoors: over their home.
      const home = s?.villagers.find((x) => x.id === at.v)?.homeId;
      const b = home != null ? s?.buildings.find((x) => x.id === home) : null;
      return b ? this.v3.set(b.x, 4, b.z) : null;
    }
    if ('b' in at) {
      const b = s?.buildings.find((x) => x.id === at.b);
      return b ? this.v3.set(b.x, 4, b.z) : null;
    }
    return this.v3.set(at.x, 2.5, at.z);
  }

  private project(p: THREE.Vector3, cam: THREE.Camera, w: number, h: number): [number, number] | null {
    p.project(cam);
    if (p.z > 1 || p.x < -1.1 || p.x > 1.1 || p.y < -1.1 || p.y > 1.1) return null;
    return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
  }

  update(cam: THREE.PerspectiveCamera, target: THREE.Vector3, w: number, h: number, hidden: boolean) {
    this.root.style.display = hidden ? 'none' : '';
    if (hidden) return;
    const now = performance.now();
    // Bubbles: rise a little as they age; ones over the same spot stack upwards.
    const placed: [number, number][] = [];
    this.list = this.list.filter((b) => {
      const age = now - b.born;
      if (age > LIFE) { b.el.remove(); return false; }
      const p = this.where(b.m);
      const xy = p && this.project(p, cam, w, h);
      if (!xy) { b.el.style.visibility = 'hidden'; return true; }
      let [x, y] = xy;
      y -= Math.min(1, age / 600) * 10;
      for (const [px, py] of placed) if (Math.abs(px - x) < 110 && Math.abs(py - y) < 26) y = py - 28;
      placed.push([x, y]);
      b.el.style.visibility = '';
      b.el.style.opacity = String(Math.min(1, age / 250, (LIFE - age) / FADE));
      b.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      return true;
    });

    // Marks over heads: hungry, sick, or cold (a winter with no firewood).
    const s = this.state;
    let n = 0;
    if (s && cam.position.distanceTo(target) < FAR) {
      const cold = s.season % 4 === 3 && s.stock.wood <= 0;
      for (const v of s.villagers) {
        if (n >= MAX_MARKS) break;
        const what = v.sick ? 'sick' : v.hungry ? 'bread' : cold && v.home ? 'cold' : null;
        if (!what) continue;
        const p = this.positions.get(v.id);
        if (!p || p.y < -50) continue;
        const xy = this.project(this.v3.set(p.x, 2.2, p.z), cam, w, h);
        if (!xy) continue;
        let el = this.marks[n];
        if (!el) { el = document.createElement('div'); el.className = 'hmark'; this.root.appendChild(el); this.marks.push(el); }
        if (el.dataset.k !== what) {
          el.dataset.k = what;
          el.innerHTML = icon(what, 'sm');
          el.title = what === 'sick' ? 'Sick' : what === 'bread' ? 'Hungry' : 'Cold';
        }
        el.dataset.v = String(v.id);
        el.style.display = '';
        el.style.transform = `translate(${xy[0].toFixed(1)}px, ${xy[1].toFixed(1)}px) translate(-50%, -100%)`;
        n++;
      }
    }
    for (let i = n; i < this.marks.length; i++) this.marks[i].style.display = 'none';
  }
}
