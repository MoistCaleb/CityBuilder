// DOM interface: top strip, the steward, the build bar, the ledger (people, work, laws, money, Eastmere, chronicle),
// the info card for whatever is selected, decision cards and the title screen.
import { MINE_ORE } from '../sim/geology';
import { BUILD_GROUPS, DEFS, DAY_SECS, DAYS_PER_SEASON, FIELD, SEASON_SECS, SEASONS, TRAITS, sunT } from '../sim/data';
import { moodLabel } from '../sim/sim';
import { industryBuildingLines, industryTopItem, toolLine } from './industryUi';
import { serviceBuildingLines } from './serviceUi';
import { YARD_LABEL } from '../sim/yards';
const YARD_HINT: Record<string, string> = {
  garden: 'more vegetables', pen: 'eggs and cheese for the table', oven: 'bakes the town\'s flour into bread at home', forge: 'makes tools from the town\'s iron',
  brew: 'ale and malt to sell', herbs: 'salves and simples to sell', joinery: 'stools and pails to sell', woodpile: 'splits firewood for the store',
};
import type { StewardAct, StewardIssue, Building, Card, EnvoyAim, Kind, PersonRef, PolicyKey, Trade, TownId, TradeGood, UIState, VillagerView, WorkJob, Zone } from '../sim/types';
import { economyBuildingLines, economyTopItem, wageLine } from './economyUi';
import { glyphs, icon, kindIcon, TITLE_ART } from './icons';
import { LEDGER_TABS, type LedgerTab, type LedgerView, ledgerBody, ledgerTitle } from './ledger';

/** Short build-bar labels so a group fits in one row on the phone. */
const SHORT: Partial<Record<Kind, string>> = { silvermine: 'Silver mine', field: 'Field', diggings: 'Diggings', charcoal: 'Charcoal', woodcutter: 'Woodcutter', healer: 'Healer', green: 'Green', market: 'Market', brewhouse: 'Brewhouse', tavern: 'Tavern', storehouse: 'Store', bakehouse: 'Bakehouse' };
const $ = (id: string) => document.getElementById(id)!;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Quality word for a skill level: bread quality for baking, a rank for other trades. */
const skillLabel = (t: Trade, n: number) => t === 'baking'
  ? (n >= 75 ? 'masterwork' : n >= 40 ? 'fine' : 'crude')
  : (n >= 75 ? 'master' : n >= 40 ? 'skilled' : 'novice');
const MAX_PINS = 2;
const CARD_CAP: Record<Card['kind'], [string, string]> = {
  intro: ['A new start', 'camp'], decision: ['A decision · the town waits for you', 'laws'], summary: ['The season ends', 'report'],
  death: ['A death', 'grave'], info: ['News', 'quill'], end: ['The end', 'quill'],
};

export interface UIHandlers {
  speed(v: number): void;
  skip(): void;
  build(kind: Kind): void;
  stoneWalls(): void; // rebuild the palisade in stone
  freeFamily(id: number): void; // free a bonded captive family
  /** Open the housing-zone tool. */
  zone(): void;
  unzone(id: number): void;
  decide(card: string, option: string): void;
  quota(id: number, delta: number): void;
  sendBread(): void;
  envoy(town: TownId, aim: EnvoyAim, who: number): void;
  declare(town: TownId): void;
  warAct(act: 'sally' | 'pay'): void;
  follow(id: number | null): void;
  closeInfo(): void;
  placeConfirm(): void;
  placeRotate(dir: 1 | -1): void;
  modeCancel(): void;
  newGame(): void;
  toTitle(): void;
  continueGame(): void;
  restoreBackup(): void;
  loadFile(): void;
  saveFile(): void;
  /** Toggle a pin on a villager (keeps them among the key people). */
  pin(id: number): void;
  policy(key: PolicyKey, value: string): void;
  gov(act: 'calm' | 'council' | 'assembly'): void;
  trade(good: TradeGood, qty: number): void;
  jobOrder(order: WorkJob[]): void;
  keepOne(job: WorkJob, on: boolean): void;
  /** Move the camera to a building and open its card (the steward points at it). */
  look(id: number): void;
  demolish(id: number): void;
  /** The UI changed the selected villager itself (ledger, relative links); keep the map in step. */
  selected(id: number | null): void;
}

export class UI {
  state: UIState | null = null;
  selVillager: number | null = null;
  selBuilding: number | null = null;
  selZone: number | null = null;
  following: number | null = null;
  /** The ledger: one book for people, work, laws, money, Eastmere and the chronicle. */
  ledgerOpen = false;
  ledgerTab: LedgerTab = 'key';
  /** Open build group (-1: closed). */
  private buildGroup = -1;
  /** Villager card was opened from the ledger: show a back button. */
  fromLedger = false;
  private lv: LedgerView = { famOpen: new Set<number>(), lawOpen: null, following: null, town: 'eastmere', envoy: null };
  private stewOpen: string | null = null;
  private stewFolded = false;
  private showSummary = false;
  private confirmDemolish: number | null = null;
  private confirmUnzone: number | null = null;
  private html = new Map<string, string>();
  private toastTimer = 0;
  private heraldTimer = 0;
  private chronKey = '';

  constructor(private h: UIHandlers) {
    $('ledger').innerHTML = '<div class="rail" id="lrail"></div><div class="page"><div class="ptitle" id="ltitle"></div><div class="pbody" id="lbody"></div></div>';
    $('ledgerbtn').innerHTML = `${icon('ledger')}Ledger`;
    document.body.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!el) return;
      const a = el.dataset.act!, v = el.dataset.v ?? '';
      switch (a) {
        case 'speed': h.speed(Number(v)); break;
        case 'skip': h.skip(); break;
        case 'tip': this.toast(el.dataset.tip ?? ''); break;
        case 'stonewall': h.stoneWalls(); break;
        case 'build': {
          const k = v as Kind, s = this.state;
          if (s && s.stock.wood < DEFS[k].cost) { this.toast(`${DEFS[k].label} needs ${DEFS[k].cost} wood; the town has ${Math.floor(s.stock.wood)}.`); break; }
          this.buildGroup = -1; h.build(k);
          break;
        }
        case 'locked': this.toast(`${DEFS[v as Kind].label}: unlocks when the settlement becomes a ${(this.state?.stage.locked[v as Kind] ?? '').toLowerCase()}.`); break;
        case 'zone': this.buildGroup = -1; h.zone(); break;
        case 'bgroup': this.buildGroup = this.buildGroup === Number(v) ? -1 : Number(v); this.render(); break;
        case 'opt': h.decide(el.dataset.card!, v); break;
        case 'quota': h.quota(Number(el.dataset.id), Number(v)); break;
        case 'send': h.sendBread(); break;
        case 'rtown': this.lv.town = v as TownId; this.render(); break;
        case 'war': h.warAct(v as 'sally'); break;
        case 'freefam': h.freeFamily(Number(v)); break;
        case 'declare': this.ledgerOpen = false; h.declare(v as TownId); this.render(); break;
        case 'rwho': this.lv.envoy = Number(v); this.render(); break;
        case 'envoy': { const w = this.lv.envoy != null && this.state?.region?.envoys.some((e) => e.id === this.lv.envoy) ? this.lv.envoy : this.state?.region?.envoys[0]?.id; if (w != null) h.envoy(this.lv.town, v as EnvoyAim, w); break; }
        case 'follow': h.follow(this.following === Number(v) ? null : Number(v)); break;
        case 'close': h.closeInfo(); break;
        case 'place': h.placeConfirm(); break;
        case 'rotate': h.placeRotate(v === 'l' ? -1 : 1); break;
        case 'cancel': h.modeCancel(); break;
        case 'new':
          if (this.titleSave && !this.confirmNew) { this.confirmNew = true; this.title(this.titleSave, this.titleBackup); break; }
          this.confirmNew = false; h.newGame(); break;
        case 'restore': h.restoreBackup(); break;
        case 'loadfile': h.loadFile(); break;
        case 'savefile': h.saveFile(); break;
        case 'totitle': h.toTitle(); break;
        case 'continue': h.continueGame(); break;
        case 'pick': this.pickVillager(Number(v), this.fromLedger); break;
        case 'ppick': this.pickVillager(Number(v), true); break;
        case 'ledger': this.toggleLedger(); break;
        case 'lback': this.openLedger(); break;
        case 'ltab': this.openLedger(v as LedgerTab); break;
        case 'lookb': h.look(Number(v)); break;
        case 'keep': { const r = this.state?.work.find((w) => w.job === v); if (r) h.keepOne(r.job, !r.keep); break; }
        case 'jobup': case 'jobdown': {
          // Hidden jobs (no such work in town yet) keep their places: swap with the next shown job up or down.
          const rows = this.state?.work ?? [], order = rows.map((r) => r.job);
          const shown = rows.filter((r) => r.shown).map((r) => r.job);
          const k = shown.indexOf(v as WorkJob), other = shown[a === 'jobup' ? k - 1 : k + 1];
          if (k < 0 || !other) break;
          const i = order.indexOf(v as WorkJob), j = order.indexOf(other);
          [order[i], order[j]] = [order[j], order[i]];
          h.jobOrder(order);
          break;
        }
        case 'lawx': this.lv.lawOpen = this.lv.lawOpen === v ? null : v; this.render(); break;
        case 'law': h.policy(el.dataset.key as PolicyKey, v); this.lv.lawOpen = null; break;
        case 'gov': h.gov(v as 'calm' | 'council' | 'assembly'); break;
        case 'trade': h.trade(v as TradeGood, Number(el.dataset.n ?? 0)); break;
        case 'fam': {
          const id = Number(v);
          if (this.lv.famOpen.has(id)) this.lv.famOpen.delete(id); else this.lv.famOpen.add(id);
          this.render();
          break;
        }
        case 'pin': h.pin(Number(v)); break;
        case 'demolish':
          if (this.confirmDemolish === Number(v)) { this.confirmDemolish = null; h.demolish(Number(v)); h.closeInfo(); }
          else { this.confirmDemolish = Number(v); this.render(); }
          break;
        case 'unzone':
          if (this.confirmUnzone === Number(v)) { this.confirmUnzone = null; h.unzone(Number(v)); h.closeInfo(); }
          else { this.confirmUnzone = Number(v); this.render(); }
          break;
        case 'stew': this.stewOpen = this.stewOpen === v ? '' : v; this.render(); break;
        case 'stewfold': this.stewFolded = !this.stewFolded; this.render(); break;
        case 'sact': {
          const st = this.state?.steward;
          const act = v === 'aim' ? st?.aim?.act : v.startsWith('check-') ? st?.aim?.checks?.[Number(v.slice(6))]?.act : st?.issues.find((i) => i.id === v)?.act;
          if (act) this.doAct(act);
          break;
        }
        case 'lastsum': this.clearSel(); this.ledgerOpen = false; this.showSummary = true; this.render(); break;
        case 'herald': this.openLedger('chron'); break;
      }
    });
  }

  private set(id: string, html: string) {
    if (this.html.get(id) === html) return;
    this.html.set(id, html);
    $(id).innerHTML = html;
  }

  private titleSave: string | null = null;
  private titleBackup: string | null = null;
  private confirmNew = false;
  title(saveLabel: string | null, backupLabel: string | null = null) {
    const el = $('title');
    el.hidden = false;
    document.body.classList.add('attitle');
    this.titleSave = saveLabel; this.titleBackup = backupLabel;
    const newBtn = !saveLabel ? '<button class="go" data-act="new">Begin</button>'
      : this.confirmNew ? '<button class="danger" data-act="new">Tap again: begin a new town</button>' : '<button data-act="new">Begin a new town</button>';
    el.innerHTML = `<div class="box">${TITLE_ART}<h1>CityBuilder</h1><div class="rule"></div>
      <p>Five families, a cart, and the generations who make a town.</p>
      <div class="tbtns">${saveLabel ? `<button class="go" data-act="continue">Continue · ${saveLabel}</button>` : ''}
      ${newBtn}</div>
      <div class="tsaves">${saveLabel ? '<button class="ghost sm" data-act="savefile">Save to file</button>' : ''}<button class="ghost sm" data-act="loadfile">Load from file</button>${backupLabel ? `<button class="ghost sm" data-act="restore" title="Your town from the end of last year, or the one you had before beginning a new one">Backup · ${backupLabel}</button>` : ''}</div>
      ${this.confirmNew ? '<small>Your current town will be kept as the backup.</small>' : '<small>On iPhone: Share, then Add to Home Screen, for full-screen play. Keep a copy now and then with Save to file.</small>'}</div>`;
  }
  hideTitle() { $('title').hidden = true; document.body.classList.remove('attitle'); }

  toast(text: string) {
    if (!text) return;
    const el = $('toast');
    el.innerHTML = glyphs(text);
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2600);
  }

  showCard(card: Card | null) {
    const wrap = $('cardwrap');
    if (!card) { wrap.hidden = true; return; }
    wrap.hidden = false;
    const el = $('card');
    el.className = `panel kind-${card.kind}`;
    const [label, ic] = CARD_CAP[card.kind] ?? ['', 'quill'];
    el.innerHTML = `<div class="cap">${icon(ic)}${label}</div><h2>${card.title}</h2><div class="cbody">${glyphs(card.body)}</div><div class="opts">${card.options.map((o) =>
      `<button data-act="opt" data-card="${card.id}" data-v="${o.id}"><span>${glyphs(o.label)}</span>${o.hint ? `<small>${glyphs(o.hint)}</small>` : ''}</button>`).join('')}</div>`;
    el.scrollTop = 0;
  }

  /** The bottom bar while placing a building or marking a zone. */
  setMode(mode: 'none' | 'place' | 'zone', o: { what?: Kind; settle?: boolean; deg?: number } = {}) {
    document.body.classList.toggle('moding', mode !== 'none');
    const el = $('mode');
    $('build').hidden = mode !== 'none';
    $('ledgerbtn').hidden = mode !== 'none';
    $('crosshair').hidden = mode !== 'place';
    if (mode === 'none') { el.hidden = true; this.render(); return; }
    this.ledgerOpen = false; this.clearSel(); this.render();
    el.hidden = false;
    const rot = `<button class="icon" data-act="rotate" data-v="l" title="Turn 15° left">${icon('rotL')}</button><span class="rotdeg" id="rotdeg">${o.deg ?? 0}°</span><button class="icon" data-act="rotate" data-v="r" title="Turn 15° right">${icon('rotR')}</button>`;
    if (mode === 'place') {
      const d = o.what ? DEFS[o.what] : null;
      const hint = o.settle
        ? '<b>Settle</b>Where will the families make camp? Move the map until the cross is on good open ground.'
        : `<b>${d?.label ?? ''}</b>Move the map to put it under the cross.${d?.cost ? ` Costs ${d.cost} wood.` : ''}${o.what && MINE_ORE[o.what] ? '<span class="note" id="placeinfo"></span>' : ''}`;
      el.innerHTML = `<div class="mhint">${hint}</div><div class="mrow">${rot}<span class="spacer"></span>${o.settle ? '' : '<button data-act="cancel">Cancel</button>'}<button data-act="place" class="go">${icon('check')}${o.settle ? 'Settle here' : 'Build here'}</button></div>`;
    } else {
      const note = this.state?.housing.note;
      el.innerHTML = `<div class="mhint"><b>Housing zone</b>Drag on the ground to mark land for homes. Drag a corner to resize it, the middle to move it.${note ? `<span class="note">${glyphs(note)}</span>` : ''}</div>
        <div class="mrow">${rot}<span class="size" id="zsize">— × — m</span><span class="spacer"></span><button data-act="cancel">Cancel</button><button data-act="place" class="go" id="zgo" disabled>${icon('check')}Mark zone</button></div>`;
    }
  }

  /** The ground under a mine being placed (main.ts updates it as the map moves). */
  setPlaceInfo(html: string) { const el = document.getElementById('placeinfo'); if (el && el.innerHTML !== html) el.innerHTML = html; }
  setRotLabel(deg: number) { const el = document.getElementById('rotdeg'); if (el) el.textContent = `${deg}°`; }
  /** Zone tool: the size of the drawn rectangle and whether it can be marked. */
  setZoneDraft(w: number, d: number, ok: boolean, why = '') {
    const s = document.getElementById('zsize'), g = document.getElementById('zgo') as HTMLButtonElement | null;
    if (s) { s.textContent = w ? `${w} × ${d} m` : '— × — m'; s.className = `size${w && !ok ? ' bad' : ''}`; s.title = why; }
    if (g) g.disabled = !ok;
  }

  private doAct(a: StewardAct) {
    if (a.kind === 'build') { this.buildGroup = -1; this.h.build(a.what); }
    else if (a.kind === 'tab') this.openLedger(a.tab);
    else if (a.kind === 'trade' || a.kind === 'region') { this.lv.town = a.kind === 'region' && a.town ? a.town : 'eastmere'; this.openLedger('east'); }
    else if (a.kind === 'building') this.h.look(a.id);
    else if (a.kind === 'zone') { this.buildGroup = -1; this.h.zone(); }
    else if (a.kind === 'keep') this.h.keepOne(a.job, true);
    else if (a.kind === 'jobtop') { const order = (this.state?.work ?? []).map((r) => r.job).filter((j) => j !== a.job); this.h.jobOrder([a.job, ...order]); }
  }

  private clearSel() { this.showSummary = false; this.selVillager = null; this.selBuilding = null; this.selZone = null; this.fromLedger = false; }
  selectVillager(id: number | null) { this.clearSel(); this.selVillager = id; this.ledgerOpen = false; this.render(); }
  selectBuilding(id: number | null) { this.confirmDemolish = null; this.clearSel(); this.selBuilding = id; this.ledgerOpen = false; this.render(); }
  selectZone(id: number | null) { this.confirmUnzone = null; this.clearSel(); this.selZone = id; this.ledgerOpen = false; this.render(); }

  /** Selection made inside the UI (ledger rows, relative links). */
  private pickVillager(id: number, fromLedger: boolean) {
    if (this.following !== id) this.following = null;
    this.h.selected(id);
    this.clearSel();
    this.selVillager = id;
    this.ledgerOpen = false; this.fromLedger = fromLedger;
    this.render();
  }

  openLedger(tab: LedgerTab = this.ledgerTab) {
    if (tab !== this.ledgerTab) $('lbody').scrollTop = 0;
    this.ledgerTab = tab;
    this.clearSel();
    this.following = null;
    this.h.selected(null);
    this.ledgerOpen = true;
    this.render();
  }

  toggleLedger() {
    if (this.ledgerOpen) { this.ledgerOpen = false; this.render(); } else this.openLedger();
  }

  render(s: UIState | null = this.state) {
    if (!s) return;
    this.state = s;
    this.renderTop(s);
    this.renderSteward(s);
    this.renderHerald(s);
    this.renderBuild(s);
    this.renderInfo(s);
    this.renderLedger(s);
  }

  // ------------------------------------------------------------------ top strip
  private renderTop(s: UIState) {
    const st = s.stock;
    const bread = st.bread[0] + st.bread[1] + st.bread[2];
    const dayT = sunT((s.t % DAY_SECS) / DAY_SECS);
    const night = !s.skipping && (dayT < 0.24 || dayT > 0.76);
    const day = Math.floor((s.t % SEASON_SECS) / DAY_SECS) + 1;
    const pips = Array.from({ length: DAYS_PER_SEASON }, (_, i) => `<i class="${i < day ? 'on' : ''}"></i>`).join('');
    const paused = s.speed === 0 && !s.skipping;
    const sp = (v: number, l: string, title: string) => `<button data-act="speed" data-v="${v}" class="${s.speed === v && !s.skipping ? 'on' : ''}" title="${title}">${l}</button>`;
    const stk = (ic: string, n: number, lowAt: number, tip: string) =>
      `<button class="stk${n < lowAt ? ' low' : ''}" data-act="tip" data-tip="${tip}">${icon(ic)}${Math.floor(n)}</button>`;
    const face = s.mood >= 55 ? 'happy' : s.mood >= 40 ? 'content' : 'sad';
    const unrest = s.unrest.stage >= 1 ? `<span class="alarm" title="The commons">${icon('unrest')}</span>` : '';
    this.set('top', `<button class="menu" data-act="totitle" title="Menu: save and go to the title (continue, new town, save or load a file)" aria-label="Menu"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><div class="date">${icon(night ? 'moon' : 'sun')}<span class="when">${SEASONS[s.season % 4]}</span><span class="yr">Year ${Math.floor(s.season / 4) + 1}</span><span class="pips" title="Day ${day} of ${DAYS_PER_SEASON}">${pips}</span></div>
      <div class="seg">${sp(0, icon('pause'), 'Pause')}${sp(1, '1×', 'Normal speed')}${sp(2, '2×', 'Fast')}${sp(4, '4×', 'Faster')}${sp(8, '8×', 'Fastest')}<button data-act="skip" class="${s.skipping ? 'on' : ''}" title="Skip ahead to the next event">${icon('skip')}</button></div>
      <div class="stocks">
        ${stk('wheat', st.wheat, 10, `Wheat: ${Math.floor(st.wheat)}. Milled into flour.`)}
        ${stk('flour', st.flour, 5, `Flour: ${Math.floor(st.flour)}. Baked into bread.`)}
        ${stk('bread', bread, 15, `Bread: ${st.bread[0]} crude, ${st.bread[1]} fine, ${st.bread[2]} masterwork.`)}
        ${stk('veg', st.veg, 0, `Vegetables: ${Math.floor(st.veg)}, from family gardens.`)}
        ${stk('wood', st.wood, 10, `Wood: ${Math.floor(st.wood)}. For building, ovens and winter fires.`)}
        ${industryTopItem(s)}<span class="sep"></span>${economyTopItem(s)}
      </div>
      <button data-act="ledger" class="pop${this.ledgerOpen ? ' on' : ''}" title="The town is ${moodLabel(s.mood)}">${icon('people')}${s.pop}${icon(face)}${unrest}</button>`);
  }

  // ------------------------------------------------------------------ the steward
  private renderSteward(s: UIState) {
    const st = s.steward;
    // The fix button: an icon for what it opens and one short word, so the line of text keeps the room.
    const ACT: (a: StewardAct) => [string, string] = (a) => a.kind === 'zone' ? [icon('zone', 'sm'), 'Zone'] : a.kind === 'build' ? [kindIcon(a.what, 'sm'), 'Build']
      : a.kind === 'trade' ? [icon('east', 'sm'), 'Trade'] : a.kind === 'region' ? [icon('east', 'sm'), 'Region'] : a.kind === 'building' ? [icon('eye', 'sm'), 'Show']
      : a.kind === 'keep' ? [icon('work', 'sm'), 'Keep 1'] : a.kind === 'jobtop' ? [icon('up', 'sm'), 'To top']
      : ({ work: [icon('work', 'sm'), 'Work'], laws: [icon('laws', 'sm'), 'Laws'], money: [icon('coins', 'sm'), 'Money'], fam: [icon('family', 'sm'), 'Families'] } as const)[a.tab] as [string, string];
    const fix = (id: string, a: StewardAct | undefined) => {
      if (!a) return '';
      const [ic, label] = ACT(a);
      const title = a.kind === 'build' ? `Build ${DEFS[a.what].label.toLowerCase()}` : label;
      return `<button class="fix" data-act="sact" data-v="${id}" title="${title}">${ic}${label}</button>`;
    };
    const issues = st.issues.slice(0, 5);
    // One explanation open at a time: the first serious issue unless the player chose another.
    const openId = this.stewOpen === null ? (issues.find((i) => i.level === 'bad')?.id ?? (issues.length && !s.settling ? null : 'aim')) : this.stewOpen;
    const a = st.aim;
    const stage = s.settling ? 'A new start' : s.stage.label;
    const fold = `<button class="ghost icon fold" data-act="stewfold" title="${this.stewFolded ? 'Show' : 'Fold'}">${icon(this.stewFolded ? 'chevDown' : 'up', 'sm')}</button>`;
    let head: string, body = '';
    if (a) {
      head = `${fold}<button class="aimhead" data-act="stew" data-v="aim"><div class="cap"><span>${stage}</span><span>${a.checks || a.of <= 1 ? '' : `aim ${a.n} of ${a.of}`}</span></div><h2>${glyphs(a.text)}</h2></button>
        <div class="bar"><i style="width:${Math.round(a.progress * 100)}%"></i></div>`;
      body += openId === 'aim' ? `<div class="why">${glyphs(a.why)}</div>` : '';
      if (a.checks) body += `<ul class="checks">${a.checks.map((c, i) => `<li class="${c.done ? 'done' : ''}">${icon(c.done ? 'boxCheck' : 'box')}<span>${glyphs(c.text)}</span>${!c.done ? fix(`check-${i}`, c.act) : ''}</li>`).join('')}</ul>`;
      else if (a.act) body += `<div class="aimact">${fix('aim', a.act)}</div>`;
    } else head = `${fold}<div class="cap">${stage}</div><h2 style="font-size:18px;margin-top:3px">Every aim reached.</h2><div class="why">The town is yours to grow.</div>`;
    const item = (i: StewardIssue) => `<li class="${i.level}"><div class="irow"><i class="mark"></i><button class="itext" data-act="stew" data-v="${i.id}">${glyphs(i.text)}</button>${fix(i.id, i.act)}</div>
      ${i.id === openId ? `<div class="why">${glyphs(i.why)}</div>` : ''}</li>`;
    body += issues.length ? `<ul class="issues">${issues.map(item).join('')}</ul>` : s.settling ? '' : '<div class="calm">All is well. Nothing needs you right now.</div>';
    if (s.lastSummary) body += `<div class="foot"><button class="ghost" data-act="lastsum">${icon('report', 'sm')}Last season's report</button></div>`;
    const folded = this.stewFolded ? `<div class="faint" style="font-size:13px">${issues.length ? `${issues.length} thing${issues.length > 1 ? 's' : ''} need${issues.length > 1 ? '' : 's'} you` : 'All is well'}</div>` : '';
    $('steward').classList.toggle('folded', this.stewFolded);
    this.set('steward', `${head}${folded}<div class="body">${body}</div>`);
  }

  /** News as it happens: the newest chronicle line shows under the top strip for a few seconds. */
  private renderHerald(s: UIState) {
    const last = s.chronicle[s.chronicle.length - 1];
    const key = `${s.chronicle.length}|${last?.text ?? ''}`;
    if (key === this.chronKey) return;
    const first = this.chronKey === '';
    this.chronKey = key;
    if (first || !last) return;
    const el = $('herald').firstElementChild as HTMLElement;
    el.className = last.big ? 'big' : '';
    el.dataset.act = 'herald';
    el.innerHTML = `<span class="cap">${last.date}</span>${glyphs(last.text)}`;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(this.heraldTimer);
    this.heraldTimer = window.setTimeout(() => el.classList.remove('show'), last.big ? 9000 : 6000);
  }

  // ------------------------------------------------------------------ build bar
  private renderBuild(s: UIState) {
    const item = (k: Kind) => {
      const d = DEFS[k];
      const lock = s.stage.locked[k];
      const label = SHORT[k] ?? d.label;
      if (lock) return `<button class="item locked" data-act="locked" data-v="${k}">${kindIcon(k)}${label}<small>${icon('lock')}${lock}</small></button>`;
      const short = s.stock.wood < d.cost;
      return `<button class="item${short ? ' short' : ''}" data-act="build" data-v="${k}">${kindIcon(k)}${label}<small>${d.cost ? `${icon('wood')}${d.cost}` : 'free'}</small></button>`;
    };
    const groups = BUILD_GROUPS.filter((g) => g.kinds.length);
    if (this.buildGroup >= groups.length) this.buildGroup = -1;
    const cats = groups.map((g, i) => `<button class="cat${i === this.buildGroup ? ' on' : ''}" data-act="bgroup" data-v="${i}">${kindIcon(g.kinds[0])}${g.label}</button>`).join('');
    const seeking = s.housing.seeking.length;
    const zone = `<button class="cat" data-act="zone" title="Mark land where families build their own homes">${icon('zone')}Housing${seeking ? `<span class="badge">${seeking}</span>` : ''}</button>`;
    const tray = this.buildGroup >= 0 ? `<div class="tray panel">${groups[this.buildGroup].kinds.map(item).join('')}</div>` : '';
    this.set('build', s.settling ? '' : `<div class="cats panel">${cats}${zone}</div>${tray}`);
    $('ledgerbtn').style.visibility = this.ledgerOpen ? 'hidden' : '';
  }

  // ------------------------------------------------------------------ info card
  private renderInfo(s: UIState) {
    const el = $('info');
    let html = '';
    if (this.showSummary && s.lastSummary) {
      const c = s.lastSummary;
      html = `<div class="chead"><h3>${icon('report')}${c.title}</h3><button class="ghost x" data-act="close">${icon('close')}</button></div><div class="sumbody">${glyphs(c.body)}</div>`;
    } else if (this.selVillager != null) {
      const v = s.villagers.find((x) => x.id === this.selVillager);
      if (v) html = this.villagerHtml(v, s); else this.selVillager = null;
    } else if (this.selBuilding != null) {
      const b = s.buildings.find((x) => x.id === this.selBuilding);
      if (b) html = this.buildingHtml(b, s); else this.selBuilding = null;
    } else if (this.selZone != null) {
      const z = s.zones.find((x) => x.id === this.selZone);
      if (z) html = this.zoneHtml(z, s); else this.selZone = null;
    }
    el.hidden = !html || this.ledgerOpen;
    if (html) this.set('info', html);
  }

  /** A relative or colleague: a link if they can be opened, otherwise plain text marked dead / left. */
  private refHtml(p: PersonRef, s: UIState) {
    if (p.alive && !p.gone && s.villagers.some((x) => x.id === p.id)) return `<a class="lnk" data-act="pick" data-v="${p.id}">${p.name.split(' ')[0]}</a>`;
    return `<span class="dim">${p.name.split(' ')[0]}${!p.alive ? ' †' : p.gone ? ' (left)' : ''}</span>`;
  }

  private villagerHtml(v: VillagerView, s: UIState) {
    const fam = s.families.find((f) => f.id === v.familyId);
    const chips = [
      ...v.roles.map((r) => `<span class="chip role">${r}</span>`),
      v.sick ? '<span class="chip bad">Sick</span>' : '', v.hungry ? '<span class="chip bad">Hungry</span>' : '',
      ...v.traits.map((t) => `<span class="chip dim" data-act="tip" data-tip="${t}: ${TRAITS[t]?.desc ?? ''}">${t}</span>`),
    ].join('');
    const skills = (Object.entries(v.skills) as [Trade, number][])
      .filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([t, n]) => `<span>${cap(t)}</span><div class="bar"><i style="width:${Math.min(100, n)}%"></i></div><span class="dim">${n} ${skillLabel(t, n)}</span>`).join('');
    const ref = (p: PersonRef) => this.refHtml(p, s);
    const kv: [string, string][] = [
      ['Mood', `${moodLabel(v.mood)} <span class="faint">${v.mood}</span>`],
      v.spouse ? [v.male ? 'Wife' : 'Husband', ref(v.spouse)] : ['', ''],
      v.parents.length ? ['Parents', v.parents.map(ref).join(', ')] : ['', ''],
      v.children.length ? ['Children', v.children.map(ref).join(', ')] : ['', ''],
      v.master ? ['Learns from', ref(v.master)] : ['', ''],
      v.apprentices.length ? ['Teaches', v.apprentices.map(ref).join(', ')] : ['', ''],
      toolLine(v.tool, v.age) ? ['Tool', toolLine(v.tool, v.age).replace(/^Tool: /, '')] : ['', ''],
      wageLine(v) ? ['Wage', wageLine(v).replace(/^Wage last season: /, '')] : ['', ''],
      ['Home', v.home],
    ];
    const pins = s.villagers.filter((x) => x.pinned).length;
    const pinOff = !v.pinned && pins >= MAX_PINS;
    return `${this.fromLedger ? `<button class="ghost back" data-act="lback">${icon('back', 'sm')}Ledger</button>` : ''}
      <div class="chead"><h3><span class="dot" style="background:${fam?.color}"></span>${v.name}${v.notable ? icon('star', 'sm') : ''}</h3><button class="ghost x" data-act="close">${icon('close')}</button></div>
      <div class="sub">${v.age} · ${cap(v.job)}${v.bornFamily ? ` · born a ${v.bornFamily}` : ''}</div>
      <div class="chips">${chips}</div>
      <div class="thought">“${v.thought}”</div>
      ${skills ? `<div class="skills">${skills}</div>` : ''}
      <div class="kv">${kv.filter(([k]) => k).map(([k, x]) => `<span>${k}</span><span>${glyphs(x)}</span>`).join('')}</div>
      <div class="btns"><button data-act="follow" data-v="${v.id}" class="${this.following === v.id ? 'on' : ''}">${icon('eye')}${this.following === v.id ? 'Following' : 'Follow'}</button><button data-act="pin" data-v="${v.id}" class="${v.pinned ? 'on' : ''}" ${pinOff ? 'disabled title="Unpin someone first"' : ''}>${icon('pin')}${v.pinned ? 'Pinned' : 'Pin'}</button></div>`;
  }

  private buildingHtml(b: Building, s: UIState) {
    const def = DEFS[b.kind];
    const workers = (s.workers[b.id] ?? []).map((id) => s.villagers.find((v) => v.id === id)).filter((v): v is VillagerView => !!v);
    const lines: string[] = [];
    const bar = (label: string, f: number) => `<div style="display:flex;justify-content:space-between"><span>${label}</span><b class="num">${Math.round(f * 100)}%</b></div><div class="bar"><i style="width:${Math.round(f * 100)}%"></i></div>`;
    if (b.built < 1) lines.push(bar(workers.length ? 'Being built' : 'Waiting for builders', b.built));
    else if (s.progress[b.id] != null && b.kind !== 'tavern') lines.push(bar(b.kind === 'bakehouse' ? 'This batch of bread' : b.kind === 'woodcutter' ? 'Chopping' : 'This batch', s.progress[b.id]));
    const name = (v: VillagerView) => `<a class="lnk" data-act="pick" data-v="${v.id}">${v.name.split(' ')[0]}</a>`;
    if (b.kind === 'house') {
      const fam = s.families.find((f) => f.id === b.familyId);
      const people = s.villagers.filter((v) => v.homeId === b.id);
      lines.push(fam ? `<span class="dot" style="background:${fam.color}"></span>The ${fam.name}s${people.length ? ` · ${people.length} ${people.length === 1 ? 'person' : 'people'}` : ''}` : '<span class="dim">Nobody lives here.</span>');
      const owner = b.ownerId != null ? s.families.find((f) => f.id === b.ownerId) : undefined;
      lines.push(`<span class="dim">Owned by ${owner ? `the ${owner.name}s` : 'the town'}${b.familyId != null && b.familyId !== b.ownerId ? ' · rent 2 ◎ a season' : ''}</span>`);
      if (people.length) lines.push(people.map(name).join(', '));
      if (b.yard && fam) {
        const yd = YARD_HINT[b.yard];
        const tenders = people.filter((v) => v.job === 'gardener' && v.age >= 14).map((v) => v.name.split(' ')[0]);
        lines.push(`Backyard: <b>${YARD_LABEL[b.yard]}</b> <span class="dim">— ${yd}</span>`);
        lines.push(tenders.length ? `<span class="dim">Kept by ${tenders.join(', ')}</span>` : '<span class="dim">Nobody at home to keep it: everyone has a job</span>');
      }
      if (workers.length) lines.push('Grinding by hand: ' + workers.map((v) => v.name.split(' ')[0]).join(', '));
    }
    if (b.kind === 'bakehouse') lines.push(`Flour ${b.inp.flour} · Wood ${b.inp.wood} → Bread ${b.out.bread[0]}·${b.out.bread[1]}·${b.out.bread[2]}`);
    if (b.kind === 'mill') lines.push(`Wheat ${b.inp.wheat} → Flour ${b.out.flour}`);
    if (b.field && b.built >= 1) {
      const season = s.season % 4;
      const f = b.field;
      lines.push(season === 0 ? bar('Planted', f.planted) : season === 2 ? (f.yieldTotal ? bar('Harvested', 1 - f.remaining / f.yieldTotal) + `<span class="dim">${f.remaining} wheat still in the field</span>` : 'Nothing was planted this year.') : season === 1 ? bar('Tended', f.tended / FIELD.tendMax) : 'Fallow for winter.');
    }
    lines.push(...industryBuildingLines(b, s), ...serviceBuildingLines(b, s), ...economyBuildingLines(b, s));
    if (b.status && (b.built >= 1 ? b.kind !== 'house' : true)) lines.push(`<span class="dim">${b.status}</span>`); // houses going up say who is building them
    if (b.made) lines.push(`<span class="faint">Made so far: ${b.made}</span>`);
    const slots = def.slots && b.built >= 1
      ? `<div class="kv"><span>Workers</span><span>${workers.map(name).join(', ') || '<span class="dim">none</span>'}</span>
         <span>Wanted</span><span class="quota"><button data-act="quota" data-id="${b.id}" data-v="-1" title="Fewer">${icon('minus', 'sm')}</button><b class="num">${b.quota} / ${def.slots}</b><button data-act="quota" data-id="${b.id}" data-v="1" title="More">${icon('plus', 'sm')}</button></span></div>`
      : '';
    return `<div class="chead"><h3>${kindIcon(b.kind)}${b.name}</h3><button class="ghost x" data-act="close">${icon('close')}</button></div>
      <div class="hist">${b.history || def.desc}</div>${lines.map((l) => `<div class="row">${glyphs(l)}</div>`).join('')}${slots}
      ${b.kind === 'camp' ? '' : `<div class="btns">${this.confirmDemolish === b.id
        ? `<button data-act="demolish" data-v="${b.id}" class="danger">${icon('demolish')}Tap again to tear down${b.built >= 1 ? ` (+${Math.floor(def.cost / 2)} wood)` : ''}</button>`
        : `<button data-act="demolish" data-v="${b.id}">${icon('demolish')}Tear down</button>`}</div>`}`;
  }

  private zoneHtml(z: Zone, s: UIState) {
    const plots = s.housing.plots.filter((p) => p.zoneId === z.id);
    const fam = (id: number | null) => (id == null ? undefined : s.families.find((f) => f.id === id));
    const rows = plots.map((p) => {
      const f = fam(p.familyId);
      return `<div class="row">${f ? `<span class="dot" style="background:${f.color}"></span>The ${f.name}s` : '<span class="dim">Free plot</span>'}${p.built > 0 && p.built < 1 ? ` <span class="dim">building, ${Math.round(p.built * 100)}%</span>` : p.built >= 1 ? ' <span class="dim">built</span>' : ''}</div>`;
    }).join('');
    const seeking = s.housing.seeking.length;
    return `<div class="chead"><h3>${icon('zone')}Housing zone</h3><button class="ghost x" data-act="close">${icon('close')}</button></div>
      <div class="sub">${Math.round(z.w)} × ${Math.round(z.d)} m · families choose plots here and build, buy or rent their own homes.</div>
      ${rows ? `<div class="row cap" style="margin-top:8px">Plots</div>${rows}` : '<div class="row dim">No plots taken yet.</div>'}
      ${seeking ? `<div class="row">${seeking} ${seeking === 1 ? 'family is' : 'families are'} looking for a home.</div>` : ''}
      ${s.housing.note ? `<div class="row dim">${glyphs(s.housing.note)}</div>` : ''}
      <div class="btns">${this.confirmUnzone === z.id
        ? `<button data-act="unzone" data-v="${z.id}" class="danger">${icon('close')}Tap again to remove</button>`
        : `<button data-act="unzone" data-v="${z.id}">${icon('close')}Remove zone</button>`}</div>`;
  }

  // ------------------------------------------------------------------ the ledger
  private renderLedger(s: UIState) {
    const el = $('ledger');
    el.classList.toggle('closed', !this.ledgerOpen);
    document.body.classList.toggle('ledgeropen', this.ledgerOpen); // the herald hides under the open ledger
    if (!this.ledgerOpen) return;
    const badge = (t: LedgerTab) => (t === 'east' && (s.canSend || !!s.region?.towns.some((x) => x.plan))) || (t === 'fam' && s.housing.seeking.length > 0) || (t === 'laws' && s.unrest.stage >= 2);
    this.set('lrail', LEDGER_TABS.map(([t, label, ic]) => `<button data-act="ltab" data-v="${t}" class="${this.ledgerTab === t ? 'on' : ''}">${icon(ic)}${label}${badge(t) ? '<i class="badge"></i>' : ''}</button>`).join('')
      + `<button class="x" data-act="ledger" title="Close the ledger">${icon('close')}Close</button>`);
    this.lv.following = this.following;
    this.set('ltitle', ledgerTitle(this.ledgerTab, s));
    this.set('lbody', ledgerBody(this.ledgerTab, s, this.lv));
  }
}
