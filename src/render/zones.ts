// Housing zones drawn on the ground: a faint wash with a dashed border, claimed plots as small squares,
// and the zone being drawn (brighter, solid border, corner handles).
import * as THREE from 'three';
import { DEFS } from '../sim/data';
import type { HousingView, Zone } from '../sim/types';

export interface ZoneRect { x: number; z: number; w: number; d: number; rot: number }

const Y = 0.06;
const INK = 0xf1e4c4, BAD = 0xd0603e;
const fillMat = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

/** Quads along a closed rectangle's edge (local frame, centred), optionally dashed. */
function borderGeometry(w: number, d: number, width: number, dash: number, gap: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const quad = (x0: number, z0: number, x1: number, z1: number) => {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1, nx = (-dz / len) * width / 2, nz = (dx / len) * width / 2;
    pos.push(x0 - nx, 0, z0 - nz, x1 - nx, 0, z1 - nz, x1 + nx, 0, z1 + nz, x0 - nx, 0, z0 - nz, x1 + nx, 0, z1 + nz, x0 + nx, 0, z0 + nz);
  };
  const hw = w / 2, hd = d / 2;
  const corners: [number, number][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[(i + 1) % 4];
    const len = Math.hypot(bx - ax, bz - az);
    if (!dash) { quad(ax, az, bx, bz); continue; }
    for (let t = 0; t < len; t += dash + gap) {
      const t1 = Math.min(len, t + dash);
      quad(ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len, ax + ((bx - ax) * t1) / len, az + ((bz - az) * t1) / len);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function rectGroup(r: ZoneRect, o: { fill: number; line: number; color: number; dash: boolean; handles?: boolean; width?: number }): THREE.Group {
  const g = new THREE.Group();
  g.position.set(r.x, Y, r.z);
  g.rotation.y = (r.rot * Math.PI) / 2;
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d), fillMat(o.color, o.fill));
  fill.rotation.x = -Math.PI / 2;
  g.add(fill);
  const border = new THREE.Mesh(borderGeometry(r.w, r.d, o.width ?? 0.28, o.dash ? 1.1 : 0, 0.7), fillMat(o.color, o.line));
  border.material.side = THREE.DoubleSide;
  g.add(border);
  if (o.handles) {
    const disc = new THREE.CircleGeometry(0.9, 20);
    for (const [hx, hz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const m = new THREE.Mesh(disc, fillMat(o.color, 0.95));
      m.rotation.x = -Math.PI / 2;
      m.position.set((hx * r.w) / 2, 0.01, (hz * r.d) / 2);
      g.add(m);
    }
  }
  g.renderOrder = 2;
  return g;
}

function dispose(g: THREE.Object3D) {
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
}

export class ZonesView {
  readonly group = new THREE.Group();
  private zonesG = new THREE.Group();
  private draftG: THREE.Group | null = null;
  private key = '';
  /** The zone shown as selected (its card is open). */
  selected: number | null = null;

  constructor(scene: THREE.Scene) {
    this.group.add(this.zonesG);
    scene.add(this.group);
  }

  sync(zones: Zone[], housing: HousingView | undefined) {
    const plots = (housing?.plots ?? []).filter((p) => p.built < 1);
    const key = JSON.stringify([zones, plots.map((p) => [p.x, p.z, p.rot, p.familyId]), this.selected]);
    if (key === this.key) return;
    this.key = key;
    for (const c of [...this.zonesG.children]) { this.zonesG.remove(c); dispose(c); }
    for (const z of zones) {
      const sel = z.id === this.selected;
      this.zonesG.add(rectGroup(z, { fill: sel ? 0.16 : 0.07, line: sel ? 0.95 : 0.55, color: INK, dash: true, width: sel ? 0.36 : 0.26 }));
    }
    for (const p of plots) this.zonesG.add(rectGroup({ x: p.x, z: p.z, w: DEFS.house.w, d: DEFS.house.d, rot: p.rot }, { fill: 0.05, line: 0.5, color: INK, dash: false, width: 0.16 }));
  }

  /** The rectangle being drawn with the zone tool (null: none). */
  setDraft(r: ZoneRect | null, ok = true) {
    if (this.draftG) { this.group.remove(this.draftG); dispose(this.draftG); this.draftG = null; }
    if (!r || r.w <= 0 || r.d <= 0) return;
    this.draftG = rectGroup(r, { fill: 0.18, line: 0.95, color: ok ? INK : BAD, dash: false, handles: true, width: 0.34 });
    this.group.add(this.draftG);
  }
}
