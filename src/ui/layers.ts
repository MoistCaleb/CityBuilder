// The Layers control: a button beside the Ledger that opens a row of map layers (water, fire watch, care & faith,
// production lines) with a short key for the one shown. One layer at a time; tap the button or ✕ to close.
// The drawing is src/render/layers.ts.
import type { UIState } from '../sim/types';
import { WELL_RADIUS, HEALER_RADIUS } from '../sim/services';
import { POST_RADIUS, WELL_NEAR } from '../sim/fire';
import { SHRINE_RADIUS } from '../sim/faith';
import { coverage, prodTrouble, LAYER_COLORS as C, type LayerId } from '../render/layers';
import { icon } from './icons';

type ShownLayer = LayerId | 'zones';

const LAYERS_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 21 8.2 12 12.9 3 8.2z"/><path d="M4.6 11.6 3 12.4l9 4.7 9-4.7-1.6-.8"/><path d="M4.6 15.8 3 16.6l9 4.7 9-4.7-1.6-.8"/></svg>';
const DROP_IC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5c3 3.8 5.6 7.1 5.6 10.4a5.6 5.6 0 0 1-11.2 0c0-3.3 2.6-6.6 5.6-10.4z"/><path d="M9.4 14.6a2.7 2.7 0 0 0 2.4 2.5"/></svg>';
const LIST: [ShownLayer, string, string][] = [
  ['zones', 'Zones', icon('zone')], ['water', 'Water', DROP_IC], ['fire', 'Fire watch', icon('fire')], ['care', 'Care & faith', icon('healer')], ['prod', 'Production', icon('wheat')], ['ore', 'Ore', icon('diggings')],
];

const disc = (c: string) => `<i class="lk disc" style="--c:${c}"></i>`;
const ring = (c: string) => `<i class="lk ring" style="--c:${c}"></i>`;
const dot = (c: string) => `<i class="lk dot" style="--c:${c}"></i>`;
const line = (c: string) => `<i class="lk line" style="--c:${c}"></i>`;
const mark = (t: string, c: string) => `<i class="lk mk" style="--c:${c}">${t}</i>`;

export class LayersControl {
  private btn = document.createElement('button');
  private panel = document.createElement('div');
  private open = false;
  private current: ShownLayer = 'zones';
  private state: UIState | null = null;
  private html = '';

  constructor(private onChange: (id: ShownLayer | null) => void) {
    this.btn.id = 'layersbtn';
    this.btn.innerHTML = `${LAYERS_IC}Layers`;
    this.btn.title = 'Map layers: water, fire watch, care, production';
    this.panel.id = 'layers';
    this.panel.className = 'panel';
    this.panel.hidden = true;
    document.body.append(this.panel, this.btn);
    this.btn.addEventListener('click', () => this.toggle());
    this.panel.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-layer]') as HTMLElement | null;
      if (!el) return;
      const v = el.dataset.layer!;
      if (v === 'close') { this.toggle(false); return; }
      this.current = v as ShownLayer;
      this.onChange(this.current);
      this.draw();
    });
    // The ledger drawer covers the right side: close the layers while it is open.
    const ledger = document.getElementById('ledger');
    if (ledger) new MutationObserver(() => { if (this.open && !ledger.classList.contains('closed')) this.toggle(false); }).observe(ledger, { attributes: true, attributeFilter: ['class'] });
  }

  get shown(): ShownLayer | null { return this.open ? this.current : null; }

  toggle(on = !this.open) {
    if (on === this.open) return;
    this.open = on;
    document.body.classList.toggle('layering', on);
    this.btn.classList.toggle('on', on);
    this.panel.hidden = !on;
    this.onChange(this.shown);
    this.draw();
  }

  render(s: UIState) {
    this.state = s;
    this.btn.hidden = s.settling;
    if (s.settling && this.open) this.toggle(false);
    if (this.open) this.draw();
  }

  private draw() {
    const s = this.state;
    if (!this.open || !s) return;
    const chips = LIST.map(([id, label, ic]) => `<button class="lchip${id === this.current ? ' on' : ''}" data-layer="${id}">${ic}${label}</button>`).join('');
    const html = `<div class="lkey">${this.key(this.current, s)}</div><div class="lchips">${chips}</div><button class="ghost icon lx" data-layer="close" title="Close layers">${icon('close')}</button>`;
    if (html === this.html) return;
    this.html = html;
    this.panel.innerHTML = html;
  }

  /** The key for a layer: what the colours mean and the counts that matter. */
  private key(id: ShownLayer, s: UIState): string {
    if (id === 'zones') {
      const z = (s.zones ?? []).length, plots = (s.housing?.plots ?? []).filter((p) => p.built < 1).length;
      return `<div>${line('#efe6d2')}Housing zones: families choose where to build in them</div>
        <div>${z} zone${z === 1 ? '' : 's'}${plots ? ` <span class="sp"></span>${plots} house${plots === 1 ? '' : 's'} going up` : ''} <span class="sp"></span><span class="dim">Draw more with Housing</span></div>`;
    }
    const cov = coverage(s);
    const n = (list: unknown[]) => list.length;
    if (id === 'water') {
      const dry = cov.houses.filter((h) => !cov.watered(h));
      return `<div>${disc(C.water)}A well waters houses within ${WELL_RADIUS} m</div>
        <div>${dot(C.good)}${n(cov.houses) - n(dry)} watered <span class="sp"></span>${dot(C.bad)}<span class="${dry.length ? 'bad' : ''}">${n(dry)} dry</span></div>`;
    }
    if (id === 'fire') {
      const both = cov.burnable.filter((b) => cov.watch(b) && cov.bucket(b)).length, none = cov.burnable.filter((b) => !cov.watch(b) && !cov.bucket(b)).length;
      const burning = (s.fires ?? []).length;
      return `<div>${disc(C.post)}Fire watch ${POST_RADIUS} m <span class="sp"></span>${ring(C.bucket)}Well water ${WELL_NEAR} m</div>
        <div>${dot(C.good)}both ${both} <span class="sp"></span>${dot(C.mid)}one ${n(cov.burnable) - both - none} <span class="sp"></span>${dot(C.bad)}neither ${none}${burning ? ` <span class="sp"></span><b class="bad">${burning} burning</b>` : ''}</div>`;
    }
    if (id === 'care') {
      const both = cov.houses.filter((h) => cov.care(h) && cov.faith(h)).length, none = cov.houses.filter((h) => !cov.care(h) && !cov.faith(h)).length;
      const chapel = s.buildings.some((b) => b.kind === 'chapel' && b.built >= 1);
      return `<div>${disc(C.healer)}Healer ${HEALER_RADIUS} m <span class="sp"></span>${disc(C.shrine)}Shrine ${SHRINE_RADIUS} m${chapel ? ` <span class="sp"></span>${cov.chapel ? 'Chapel: all' : '<span class="bad">Chapel: no priest</span>'}` : ''}</div>
        <div>${dot(C.good)}both ${both} <span class="sp"></span>${dot(C.mid)}one ${n(cov.houses) - both - none} <span class="sp"></span>${dot(C.bad)}neither ${none}</div>`;
    }
    if (id === 'ore') {
      const mines = s.buildings.filter((b) => b.kind === 'diggings' || b.kind === 'silvermine');
      return `<div>${disc(C.bog)}Bog iron: by the river <span class="sp"></span>${disc(C.silver)}Silver: in the rock</div>
        <div><span class="dim">Paler is poorer:</span>&nbsp;rich ground digs up to 3× faster${mines.length ? ` <span class="sp"></span>${mines.length} mine${mines.length > 1 ? 's' : ''} marked` : ''}</div>`;
    }
    const wait = s.buildings.filter((b) => prodTrouble(s, b) === 'wait').length, idle = s.buildings.filter((b) => prodTrouble(s, b) === 'idle').length;
    return `<div>${line(C.food)}Food <span class="sp"></span>${line(C.iron)}Wood &amp; iron <span class="sp"></span><span class="dim">all through the store</span></div>
      <div>${mark('!', C.bad)}<span class="${wait ? 'bad' : ''}">waiting ${wait}</span> <span class="sp"></span>${mark('II', '#85785f')}no workers ${idle}</div>`;
  }
}
