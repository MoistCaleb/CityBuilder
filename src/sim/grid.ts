// 1 m navigation grid with A*. Roads are fast, fields are slow, buildings block.
// Desire paths (paths.ts) add a wear layer: trodden cells are a little faster, heavily worn ones walk like a road.
import { MAP_HALF, WALK } from './data';
import { waterMask } from './terrain';

export const N = MAP_HALF * 2;
const ROAD_HALF_WIDTH = 1.3;

export class Grid {
  block = new Uint8Array(N * N);
  road = new Uint8Array(N * N);
  field = new Uint8Array(N * N);
  /** The fixed road east (s.roads[0]): the only ground that can't be built on besides buildings and fields. */
  fixed = new Uint8Array(N * N);
  /** Desire-path wear per cell (paths.ts): metres walked across it, decaying as grass grows back. */
  wear = new Float32Array(N * N);
  /** Desire-path level per cell (paths.ts, with hysteresis): 0 grass, 1 trodden path, 2 worn road. */
  trail = new Uint8Array(N * N);
  /** The river (terrain.ts waterCode, fixed): 0 dry, 1 water (nobody walks there), 2 the ford (slow), 3 a bridge, 4 the bank. Nothing is built on any of it. */
  readonly water = waterMask();
  private g = new Float32Array(N * N);
  private stamp = new Uint32Array(N * N);
  private closed = new Uint32Array(N * N);
  private came = new Int32Array(N * N);
  private gen = 1;

  cell(x: number) {
    return Math.max(0, Math.min(N - 1, Math.floor(x + MAP_HALF)));
  }
  center(i: number) {
    return i - MAP_HALF + 0.5;
  }
  speedAt(x: number, z: number) {
    return this.cellSpeed(this.cell(z) * N + this.cell(x));
  }
  /** Is this cell road underfoot (a laid road or a worn one)? */
  isRoad(x: number, z: number) {
    const k = this.cell(z) * N + this.cell(x);
    return this.road[k] === 1 || this.trail[k] === 2;
  }

  /** Mark a rectangle (world coords, centre + size). */
  rect(arr: Uint8Array, cx: number, cz: number, w: number, d: number, v: number) {
    const i0 = this.cell(cx - w / 2 + 0.01), i1 = this.cell(cx + w / 2 - 0.01);
    const j0 = this.cell(cz - d / 2 + 0.01), j1 = this.cell(cz + d / 2 - 0.01);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) arr[j * N + i] = v;
  }

  /** Mark a building's rotated footprint (unrotated size w × d; rot in quarter turns, may be fractional). */
  foot(arr: Uint8Array, cx: number, cz: number, w: number, d: number, rot: number, v: number) {
    if (Math.abs(rot - Math.round(rot)) < 1e-6) { const odd = Math.round(rot) % 2 !== 0; this.rect(arr, cx, cz, odd ? d : w, odd ? w : d, v); return; }
    this.eachFootCell(cx, cz, w, d, rot, (k) => { arr[k] = v; return true; });
  }
  footFree(cx: number, cz: number, w: number, d: number, rot: number) {
    if (Math.abs(rot - Math.round(rot)) < 1e-6) { const odd = Math.round(rot) % 2 !== 0; return this.rectFree(cx, cz, odd ? d : w, odd ? w : d); }
    const r = Math.hypot(w, d) / 2;
    if (Math.abs(cx) + r > MAP_HALF - 2 || Math.abs(cz) + r > MAP_HALF - 2) return false;
    return this.eachFootCell(cx, cz, w, d, rot, (k) => !this.block[k] && !this.field[k] && !this.fixed[k] && !this.water[k]);
  }
  /** Visit cells whose centre lies in the rotated rectangle (grown a little so diagonal walls stay solid); stops if fn returns false. */
  private eachFootCell(cx: number, cz: number, w: number, d: number, rot: number, fn: (k: number) => boolean) {
    const a = (rot * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), r = Math.hypot(w, d) / 2 + 1, hw = w / 2 + 0.2, hd = d / 2 + 0.2;
    for (let j = this.cell(cz - r); j <= this.cell(cz + r); j++) for (let i = this.cell(cx - r); i <= this.cell(cx + r); i++) {
      const dx = this.center(i) - cx, dz = this.center(j) - cz;
      if (Math.abs(dx * c - dz * s) <= hw && Math.abs(dx * s + dz * c) <= hd && !fn(j * N + i)) return false;
    }
    return true;
  }

  rectFree(cx: number, cz: number, w: number, d: number) {
    if (Math.abs(cx) + w / 2 > MAP_HALF - 2 || Math.abs(cz) + d / 2 > MAP_HALF - 2) return false;
    const i0 = this.cell(cx - w / 2 + 0.01), i1 = this.cell(cx + w / 2 - 0.01);
    const j0 = this.cell(cz - d / 2 + 0.01), j1 = this.cell(cz + d / 2 - 0.01);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (this.block[j * N + i] || this.field[j * N + i] || this.fixed[j * N + i] || this.water[j * N + i]) return false;
    }
    return true;
  }

  /** Mark a laid road's cells (fixed: the road east, which can't be built over). */
  rasterRoad(pts: number[], v: number, fixed = false) {
    for (let s = 0; s + 3 < pts.length; s += 2) {
      const ax = pts[s], az = pts[s + 1], bx = pts[s + 2], bz = pts[s + 3];
      const i0 = this.cell(Math.min(ax, bx) - 2), i1 = this.cell(Math.max(ax, bx) + 2);
      const j0 = this.cell(Math.min(az, bz) - 2), j1 = this.cell(Math.max(az, bz) + 2);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (segDist(this.center(i), this.center(j), ax, az, bx, bz) <= ROAD_HALF_WIDTH) { this.road[j * N + i] = v; if (fixed) this.fixed[j * N + i] = v; }
      }
    }
  }

  /** A* from (sx,sz) to (tx,tz). Returns flat x,z waypoints ending at the target. */
  findPath(sx: number, sz: number, tx: number, tz: number): number[] {
    let ti = this.cell(tx), tj = this.cell(tz);
    if (this.water[tj * N + ti] === 1) { // a spot picked in the river (a stroll, a wander): stop on the nearest dry bank
      const dry = this.nearestDry(ti, tj);
      if (dry >= 0) { ti = dry % N; tj = (dry / N) | 0; tx = this.center(ti); tz = this.center(tj); }
    }
    const si = this.cell(sx), sj = this.cell(sz);
    if (this.water[sj * N + si] === 1) { // somehow in the river (an old save's house, a push): wade out to the nearest bank first
      const dry = this.nearestDry(si, sj);
      if (dry >= 0) { const bx = this.center(dry % N), bz = this.center((dry / N) | 0); return [bx, bz, ...this.findPath(bx, bz, tx, tz)]; }
    }
    const start = sj * N + si, goal = tj * N + ti;
    if (start === goal) return [tx, tz];
    const gen = ++this.gen;
    const heap = new Heap();
    this.g[start] = 0;
    this.stamp[start] = gen;
    this.came[start] = -1;
    heap.push(start, 0);
    const hScale = 1 / WALK.road;
    let found = false;
    let iter = 0;
    while (heap.size) {
      const cur = heap.pop();
      if (cur === goal) { found = true; break; }
      if (this.closed[cur] === gen) continue;
      this.closed[cur] = gen;
      if (++iter > 40000) break;
      const ci = cur % N, cj = (cur / N) | 0;
      const cs = this.cellSpeed(cur);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ci + di, nj = cj + dj;
        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
        const nk = nj * N + ni;
        if ((this.block[nk] && nk !== goal) || this.water[nk] === 1) continue;
        if (di && dj && ((this.block[cj * N + ni] && cj * N + ni !== goal) || (this.block[nj * N + ci] && nj * N + ci !== goal) || this.water[cj * N + ni] === 1 || this.water[nj * N + ci] === 1)) continue;
        const dist = di && dj ? Math.SQRT2 : 1;
        const ng = this.g[cur] + dist * 2 / (cs + this.cellSpeed(nk));
        if (this.stamp[nk] !== gen || ng < this.g[nk]) {
          this.stamp[nk] = gen;
          this.g[nk] = ng;
          this.came[nk] = cur;
          const dx = Math.abs(ni - ti), dz = Math.abs(nj - tj);
          const h = (Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz)) * hScale;
          heap.push(nk, ng + h);
        }
      }
    }
    if (!found) return this.crossesWater(sx, sz, tx, tz) ? [sx, sz] : [tx, tz]; // no way round: never straight through the river
    const cells: number[] = [];
    for (let k = this.came[goal]; k !== -1 && k !== start; k = this.came[k]) cells.push(k);
    cells.reverse();
    // Drop collinear points to keep paths short.
    const out: number[] = [];
    let pdi = 0, pdj = 0;
    for (let n = 0; n < cells.length; n++) {
      const k = cells[n];
      const next = n + 1 < cells.length ? cells[n + 1] : goal;
      const di = (next % N) - (k % N), dj = ((next / N) | 0) - ((k / N) | 0);
      if (di !== pdi || dj !== pdj || this.cellSpeed(k) !== this.cellSpeed(next)) out.push(this.center(k % N), this.center((k / N) | 0));
      pdi = di; pdj = dj;
    }
    out.push(tx, tz);
    return out;
  }

  /** Does the straight line from a to b cross river cells? */
  crossesWater(ax: number, az: number, bx: number, bz: number) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2);
    for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (this.water[this.cell(az + (bz - az) * t) * N + this.cell(ax + (bx - ax) * t)] === 1) return true; }
    return false;
  }
  /** The nearest cell that isn't river, searching outward in rings (−1 if none within 12 m). */
  nearestDry(ci: number, cj: number) {
    for (let r = 1; r <= 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const i = ci + di, j = cj + dj;
      if (i >= 0 && j >= 0 && i < N && j < N && this.water[j * N + i] !== 1) return j * N + i;
    }
    return -1;
  }

  cellSpeed(k: number) {
    const w = this.water[k];
    if (w && w !== 4) return w === 3 ? WALK.road : WALK.field * 0.6; // the bridge; wading the ford (or out of the river)
    if (this.road[k]) return WALK.road;
    if (this.field[k]) return WALK.field;
    const t = this.trail[k];
    return t === 2 ? WALK.road : t === 1 ? WALK.path : WALK.grass;
  }
}

export function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz;
  let t = l2 ? ((px - ax) * dx + (pz - az) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

class Heap {
  private k: number[] = [];
  private p: number[] = [];
  get size() { return this.k.length; }
  push(key: number, pri: number) {
    const k = this.k, p = this.p;
    let i = k.length;
    k.push(key); p.push(pri);
    while (i > 0) {
      const par = (i - 1) >> 1;
      if (p[par] <= pri) break;
      k[i] = k[par]; p[i] = p[par];
      i = par;
    }
    k[i] = key; p[i] = pri;
  }
  pop(): number {
    const k = this.k, p = this.p;
    const top = k[0];
    const lk = k.pop()!, lp = p.pop()!;
    const n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && p[c + 1] < p[c]) c++;
        if (p[c] >= lp) break;
        k[i] = k[c]; p[i] = p[c];
        i = c;
      }
      k[i] = lk; p[i] = lp;
    }
    return top;
  }
}
