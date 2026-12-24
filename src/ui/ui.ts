// DOM interface: top bar, Eastmere panel, chronicle, info cards, build bar, event cards.
import { BUILDABLE, BUILD_GROUPS, DEFS, DAY_SECS, DAYS_PER_SEASON, FIELD, SEASON_SECS, SEASONS, TRAITS, sunT } from '../sim/data';
import { moodLabel } from '../sim/sim';
import { LAWS } from '../sim/people';
import { industryBuildingLines, industryTopItem, toolLine } from './industryUi';
import { serviceBuildingLines } from './serviceUi';
import type { StewardAct, StewardIssue, Building, Card, FamilyView, Kind, PersonRef, PolicyKey, Trade, TradeGood, UIState, VillagerView, WorkJob } from '../sim/types';
import { economyBuildingLines, economyTopItem, familyWealthHtml, wageLine } from './economyUi';
import { openTrade, tradeHtml } from './tradeUi';

const JOB_LABEL: Record<WorkJob, string> = {
  priest: 'Priest', healer: 'Healer', baker: 'Bakers', miller: 'Millers', farmer: 'Farmers', woodcutter: 'Woodcutters', builder: 'Builders',
  gravedigger: 'Gravedigger', smith: 'Smiths', smelter: 'Smelters', burner: 'Charcoal burners', digger: 'Ore diggers', miner: 'Silver miners',
};
/** Work list categories, matching the build bar's groups. */
const JOB_CAT: Record<WorkJob, 'food' | 'wood' | 'serv' | 'build'> = {
  farmer: 'food', miller: 'food', baker: 'food', woodcutter: 'wood', smith: 'wood', smelter: 'wood', burner: 'wood', digger: 'wood', miner: 'wood',
  priest: 'serv', healer: 'serv', gravedigger: 'serv', builder: 'build',
};
/** Short build-bar labels so a group fits in one row on the phone. */
const SHORT: Partial<Record<Kind, string>> = { silvermine: 'Silver mine', field: 'Field', diggings: 'Diggings', charcoal: 'Charcoal', woodcutter: 'Woodcutter', healer: 'Healer', green: 'Green' };
const $ = (id: string) => document.getElementById(id)!;
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** Quality word for a skill level: bread quality for baking, a rank for other trades. */
const skillLabel = (t: Trade, n: number) => t === 'baking'
  ? (n >= 75 ? 'masterwork' : n >= 40 ? 'fine' : 'crude')
  : (n >= 75 ? 'master' : n >= 40 ? 'skilled' : 'novice');
const first = (name: string) => name.split(' ')[0];
const MAX_PINS = 2;

export interface UIHandlers {
  speed(v: number): void;
  skip(): void;
  build(kind: Kind | 'road'): void;
  decide(card: string, option: string): void;
  quota(id: number, delta: number): void;
  sendBread(): void;
  follow(id: number | null): void;
  closeInfo(): void;
  placeConfirm(): void;
  placeRotate(dir: 1 | -1): void;
  modeCancel(): void;
  roadUndo(): void;
  newGame(): void;
  continueGame(): void;
  /** Toggle a pin on a villager (keeps them among the key people). */
  pin(id: number): void;
  policy(key: PolicyKey, value: string): void;
  gov(act: 'calm' | 'council' | 'assembly'): void;
  trade(good: TradeGood, qty: number): void;
  jobOrder(order: WorkJob[]): void;
  /** Move the camera to a building and open its card (the steward points at it). */
  look(id: number): void;
  demolish(id: number): void;
  /** The UI changed the selected villager itself (People panel, relative links); keep the map in step. */
  selected(id: number | null): void;
}

export class UI {
  state: UIState | null = null;
  selVillager: number | null = null;
  selBuilding: number | null = null;
  following: number | null = null;
  /** People panel (shares the info card's spot; only one of them shows at a time). */
  peopleOpen = false;
  peopleTab: 'key' | 'fam' | 'work' | 'laws' | 'money' = 'key';
  private buildGroup = 0;
  /** Villager card was opened from the People panel: show a back button. */
  fromPeople = false;
  private famOpen = new Set<number>();
  /** Eastmere panel expanded; the steward issue whose detail is open; last season's summary shown in the info card. */
  private eastOpen = false;
  private stewOpen: string | null = null;
  private showSummary = false;
  private confirmDemolish: number | null = null;
  /** Road mode: erase instead of draw. */
  roadErase = false;
  private html = new Map<string, string>();
  private toastTimer = 0;

  constructor(private h: UIHandlers) {
    document.body.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!el) return;
      const a = el.dataset.act!, v = el.dataset.v ?? '';
      switch (a) {
        case 'speed': h.speed(Number(v)); break;
        case 'skip': h.skip(); break;
        case 'build': h.build(v as Kind | 'road'); break;
        case 'opt': h.decide(el.dataset.card!, v); break;
        case 'quota': h.quota(Number(el.dataset.id), Number(v)); break;
        case 'send': h.sendBread(); break;
        case 'follow': h.follow(this.following === Number(v) ? null : Number(v)); break;
        case 'close': h.closeInfo(); break;
        case 'place': h.placeConfirm(); break;
        case 'rotate': h.placeRotate(v === 'l' ? -1 : 1); break;
        case 'cancel': h.modeCancel(); break;
        case 'undo': h.roadUndo(); break;
        case 'chron': $('side').classList.toggle('collapsed'); break;
        case 'new': h.newGame(); break;
        case 'continue': h.continueGame(); break;
        case 'pick': this.pickVillager(Number(v), this.fromPeople); break;
        case 'ppick': this.pickVillager(Number(v), true); break;
        case 'people': this.togglePeople(); break;
        case 'pback': this.openPeople(); break;
        case 'ptab': this.peopleTab = (['fam', 'work', 'laws', 'money'] as const).find((t) => t === v) ?? 'key'; this.render(); break;
        case 'jobup': case 'jobdown': {
          const order = this.state?.work.map((r) => r.job);
          const i = order?.indexOf(v as WorkJob) ?? -1, j = a === 'jobup' ? i - 1 : i + 1;
          if (!order || i < 0 || j < 0 || j >= order.length) break;
          [order[i], order[j]] = [order[j], order[i]];
          h.jobOrder(order);
          break;
        }
        case 'law': h.policy(el.dataset.key as PolicyKey, v); break;
        case 'gov': h.gov(v as 'calm' | 'council' | 'assembly'); break;
        case 'trade': h.trade(v as TradeGood, Number(el.dataset.n ?? 0)); break;
        case 'bgroup': this.buildGroup = Number(v); this.render(); break;
        case 'fam': {
          const id = Number(v);
          if (this.famOpen.has(id)) this.famOpen.delete(id); else this.famOpen.add(id);
          this.render();
          break;
        }
        case 'pin': h.pin(Number(v)); break;
        case 'demolish':
          if (this.confirmDemolish === Number(v)) { this.confirmDemolish = null; h.demolish(Number(v)); h.closeInfo(); }
          else { this.confirmDemolish = Number(v); this.render(); }
          break;
        case 'erase': this.roadErase = !this.roadErase; this.setMode('road'); break;
        case 'east': this.eastOpen = !this.eastOpen; this.render(); break;
        case 'stew': this.stewOpen = this.stewOpen === v ? '' : v; this.render(); break;
        case 'sact': {
          const st = this.state?.steward;
          const act = v === 'aim' ? st?.aim?.act : v.startsWith('check-') ? st?.aim?.checks?.[Number(v.slice(6))]?.act : st?.issues.find((i) => i.id === v)?.act;
          if (act) this.doAct(act);
          break;
        }
        case 'lastsum': this.selVillager = null; this.selBuilding = null; this.peopleOpen = false; this.showSummary = true; this.render(); break;
      }
    });
  }

  private set(id: string, html: string) {
    if (this.html.get(id) === html) return;
    this.html.set(id, html);
    $(id).innerHTML = html;
  }

  title(saveLabel: string | null) {
    const el = $('title');
    el.hidden = false;
    el.innerHTML = `<div class="box"><h1>CityBuilder</h1><p>Five families, a road, and the generations who keep the town.</p>
      ${saveLabel ? `<button data-act="continue">Continue — ${saveLabel}</button><br>` : ''}
      <button data-act="new">${saveLabel ? 'New game' : 'Begin'}</button>
      <p class="dim" style="font-size:12px">Tip: Share → Add to Home Screen for full-screen play.</p></div>`;
  }
  hideTitle() { $('title').hidden = true; }

  toast(text: string) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), 2200);
  }

  showCard(card: Card | null) {
    const wrap = $('cardwrap');
    if (!card) { wrap.hidden = true; return; }
    wrap.hidden = false;
    const el = $('card');
    el.className = `panel kind-${card.kind}`;
    el.innerHTML = `<h2>${card.title}</h2>${card.body}<div class="opts">${card.options.map((o) =>
      `<button data-act="opt" data-card="${card.id}" data-v="${o.id}">${o.label}${o.hint ? `<small>${o.hint}</small>` : ''}</button>`).join('')}</div>`;
    el.scrollTop = 0;
  }

  setMode(mode: 'none' | 'place' | 'road', hint = '', settle = false) {
    const el = $('mode');
    $('build').hidden = mode !== 'none';
    $('crosshair').hidden = mode !== 'place';
    if (mode === 'none') { el.hidden = true; return; }
    el.hidden = false;
    el.className = 'panel';
    el.innerHTML = mode === 'place'
      ? `<span class="hint">${hint}</span><button data-act="rotate" data-v="l" title="Turn 15° left">↺</button><span class="rotdeg" id="rotdeg">0°</span><button data-act="rotate" data-v="r" title="Turn 15° right">↻</button><button data-act="place" class="on">✓ ${settle ? 'Settle here' : 'Build'}</button>${settle ? '' : '<button data-act="cancel">✕</button>'}`
      : `<span class="hint">${this.roadErase ? 'Tap a road to remove it.' : 'Drag to draw a road. Ends snap onto roads and doors.'}</span><button data-act="erase" class="${this.roadErase ? 'on' : ''}">Erase</button><button data-act="undo">Undo</button><button data-act="cancel" class="on">Done</button>`;
  }

  setRotLabel(deg: number) { const el = document.getElementById('rotdeg'); if (el) el.textContent = `${deg}°`; }

  /** Selection from the map (or clearing it): closes the People panel. */
  private doAct(a: StewardAct) {
    if (a.kind === 'build') this.h.build(a.what);
    else if (a.kind === 'tab') { this.peopleTab = a.tab; this.openPeople(); }
    else if (a.kind === 'trade') { this.eastOpen = true; openTrade(); this.render(); }
    else if (a.kind === 'building') this.h.look(a.id);
    else this.h.build('house'); // zone tool: the UI team replaces this
  }

  selectVillager(id: number | null) { this.showSummary = false; this.selVillager = id; this.selBuilding = null; this.peopleOpen = false; this.fromPeople = false; this.render(); }
  selectBuilding(id: number | null) { this.confirmDemolish = null; this.showSummary = false; this.selBuilding = id; this.selVillager = null; this.peopleOpen = false; this.fromPeople = false; this.render(); }

  /** Selection made inside the UI (People panel rows, relative links). */
  private pickVillager(id: number, fromPeople: boolean) {
    if (this.following !== id) this.following = null;
    this.h.selected(id);
    this.selVillager = id; this.selBuilding = null;
    this.peopleOpen = false; this.fromPeople = fromPeople;
    this.render();
  }

  openPeople() {
    this.showSummary = false;
    this.following = null;
    this.h.selected(null);
    this.selVillager = null; this.selBuilding = null;
    this.peopleOpen = true; this.fromPeople = false;
    this.render();
  }

  togglePeople() {
    if (this.peopleOpen) { this.peopleOpen = false; this.render(); } else this.openPeople();
  }

  render(s: UIState | null = this.state) {
    if (!s) return;
    this.state = s;
    this.renderTop(s);
    this.renderSteward(s);
    this.renderEast(s);
    this.renderChron(s);
    this.renderBuild(s);
    this.renderInfo(s);
    this.renderPeople(s);
  }

  private renderTop(s: UIState) {
    const st = s.stock;
    const bread = st.bread[0] + st.bread[1] + st.bread[2];
    const dayT = sunT((s.t % DAY_SECS) / DAY_SECS);
    const night = !s.skipping && (dayT < 0.24 || dayT > 0.76);
    const day = Math.floor((s.t % SEASON_SECS) / DAY_SECS) + 1;
    const sp = (v: number, l: string) => `<button data-act="speed" data-v="${v}" class="${s.speed === v && !s.skipping ? 'on' : ''}">${l}</button>`;
    const low = (n: number, lim: number) => (n < lim ? ' class="low"' : '');
    this.set('top', `<span class="date">${night ? '🌙' : '☀️'} ${SEASONS[s.season % 4]}, Year ${Math.floor(s.season / 4) + 1} <small class="dim">day ${day}/${DAYS_PER_SEASON}</small></span>
      <span class="speed">${sp(0, '⏸')}${sp(1, '1×')}${sp(2, '2×')}${sp(4, '4×')}${sp(8, '8×')}<button data-act="skip" class="skip${s.skipping ? ' on' : ''}" title="Skip to the next event">⏭</button></span>
      <span class="res">
        <span${low(st.wheat, 10)}>🌾 ${Math.floor(st.wheat)}</span>
        <span${low(st.flour, 5)} title="Flour">🥣 ${Math.floor(st.flour)}</span>
        <span${low(bread, 15)} title="Bread: ${st.bread[0]} crude, ${st.bread[1]} fine, ${st.bread[2]} masterwork">🍞 ${bread}</span>
        <span>🥕 ${Math.floor(st.veg)}</span>
        <span${low(st.wood, 10)}>🪵 ${Math.floor(st.wood)}</span>${industryTopItem(s)}${economyTopItem(s)}
        <button data-act="people" class="pop${this.peopleOpen ? ' on' : ''}" title="People, families and laws. The town is ${moodLabel(s.mood)}; ✦ is its influence">👥 ${s.pop} ${s.unrest.stage >= 1 ? `<span title="The commons: ${s.unrest.strike ? 'on strike' : ['', 'grumbling', 'petitioning', 'close to striking', 'ready to rise'][s.unrest.stage]}">✊</span>` : ''}${s.mood >= 55 ? '🙂' : s.mood >= 40 ? '😐' : '☹️'}<small class="inf">✦${s.gov.influence}</small></button>
      </span>`);
  }

  private renderSteward(s: UIState) {
    const st = s.steward;
    const ACT_LABEL = (a: StewardAct | undefined) => !a ? '' : a.kind === 'zone' ? 'Mark a zone' : a.kind === 'build' ? `Build ${DEFS[a.what].label.toLowerCase()}` : a.kind === 'trade' ? 'Trade' : a.kind === 'building' ? 'Show me'
      : ({ work: 'Work list', laws: 'Laws', money: 'Money', fam: 'Families' } as const)[a.tab];
    const actBtn = (id: string, a: StewardAct | undefined) => (a ? `<button class="sact" data-act="sact" data-v="${id}">${ACT_LABEL(a)} ›</button>` : '');
    // One explanation open at a time: the first issue (or the aim, when all is well) unless the player chose another.
    const openId = this.stewOpen === null ? (st.issues[0]?.id ?? 'aim') : this.stewOpen === 'aim' || st.issues.some((i) => i.id === this.stewOpen) ? this.stewOpen : null;
    const a = st.aim;
    const checks = a?.checks ? `<ul class="checks">${a.checks.map((c, i) => `<li class="${c.done ? 'done' : ''}">${c.done ? '✓' : '○'} ${c.text}${!c.done && c.act ? ` <button class="sact mini" data-act="sact" data-v="check-${i}">${ACT_LABEL(c.act)} ›</button>` : ''}</li>`).join('')}</ul>` : '';
    const aim = a ? `<div class="aim"><button class="ahead" data-act="stew" data-v="aim"><small>${s.settling ? 'A new start' : s.stage.label}${a.checks || a.of <= 1 ? '' : ` · aim ${a.n} of ${a.of}`}</small><b>${a.text}</b></button>
      <div class="bar"><i style="width:${Math.round(a.progress * 100)}%"></i></div>
      ${openId === 'aim' || (a.checks && !st.issues.some((i) => i.level === 'bad') && this.stewOpen === null) ? `<div class="why">${a.why}</div>${checks || actBtn('aim', a.act)}` : ''}</div>` : `<div class="aim"><small class="stg">${s.stage.label}</small><b>Every aim reached.</b> The town is yours to grow.</div>`;
    const item = (i: StewardIssue) => `<li class="${i.level}${i.id === openId ? ' open' : ''}"><button class="itext" data-act="stew" data-v="${i.id}"><i class="dot"></i>${i.text}</button>
      ${i.id === openId ? `<div class="why">${i.why}</div>${actBtn(i.id, i.act)}` : ''}</li>`;
    const issues = st.issues.length ? `<ul class="issues">${st.issues.map(item).join('')}</ul>` : s.settling ? '' : '<div class="calm">All is well. Nothing needs you right now.</div>';
    this.set('steward', `${aim}${issues}${s.lastSummary ? '<button class="lastsum" data-act="lastsum">Last season\'s report</button>' : ''}`);
  }

  private renderEast(s: UIState) {
    const e = s.east;
    const r = e.request;
    let body = '';
    if (r && r.accepted) body = `<div>Promised: <b>${r.need} fine bread</b> before winter.</div><button data-act="send" ${s.canSend ? 'class="on"' : 'disabled'}>${s.canSend ? 'Send the bread' : `Need ${r.need} fine+ bread`}</button>`;
    else if (e.married) body = `<div class="dim">${e.married} married into Eastmere.</div>`;
    else body = '<div class="dim">A village to the east, along the road.</div>';
    const orders = s.trade?.rows.filter((x) => x.order !== 0).length ?? 0;
    const head = `<button class="ehead" data-act="east"><b>Eastmere</b><span class="dim">opinion ${Math.round(e.opinion)}${orders ? ` · ${orders} order${orders > 1 ? 's' : ''}` : ''}</span><span class="chev">${this.eastOpen ? '▾' : '▸'}</span></button>`;
    if (!this.eastOpen && !(r && r.accepted)) { this.set('east', head); return; }
    this.set('east', `${head}<div class="bar"><i style="width:${Math.round(e.opinion)}%"></i></div>${body}${this.eastOpen ? tradeHtml(s) : ''}`);
  }

  private renderChron(s: UIState) {
    const items = [...s.chronicle].reverse().map((c) => `<li class="${c.big ? 'big' : ''}"><small>${c.date}</small>${c.text}</li>`).join('');
    this.set('chron', `<div class="head"><h3>Chronicle</h3><button data-act="chron">Hide/show</button></div><ul>${items}</ul>`);
  }

  private renderBuild(s: UIState) {
    const btn = (k: Kind) => {
      const d = DEFS[k];
      const lock = s.stage.locked[k];
      if (lock) return `<button class="locked" disabled title="Unlocks when the settlement becomes a ${lock.toLowerCase()}">${SHORT[k] ?? d.label}<small>🔒 ${lock}</small></button>`;
      return `<button data-act="build" data-v="${k}" ${s.stock.wood < d.cost ? 'disabled' : ''}>${SHORT[k] ?? d.label}<small>${d.cost ? `🪵 ${d.cost}` : 'free'}</small></button>`;
    };
    const groups = BUILD_GROUPS.map((g, i) => `<button data-act="bgroup" data-v="${i}" class="grp${i === this.buildGroup ? ' on' : ''}">${['🏠', '⚒', '✚'][i] ?? '•'}<small>${g.label.split(' ')[0]}</small></button>`).join('');
    const kinds = BUILD_GROUPS[this.buildGroup]?.kinds ?? BUILDABLE;
    this.set('build', `<button data-act="build" data-v="road">Road<small>free</small></button>${groups}${kinds.map(btn).join('')}`);
  }

  private renderInfo(s: UIState) {
    const el = $('info');
    if (this.showSummary && s.lastSummary) {
      el.hidden = false;
      const c = s.lastSummary;
      this.set('info', `<div class="head"><h3>${c.title}</h3><button data-act="close">✕</button></div><div class="sumbody">${c.body}</div>`);
    } else if (this.selVillager != null) {
      const v = s.villagers.find((x) => x.id === this.selVillager);
      if (!v) { this.selVillager = null; el.hidden = true; return; }
      el.hidden = false;
      this.set('info', this.villagerHtml(v, s));
    } else if (this.selBuilding != null) {
      const b = s.buildings.find((x) => x.id === this.selBuilding);
      if (!b) { this.selBuilding = null; el.hidden = true; return; }
      el.hidden = false;
      this.set('info', this.buildingHtml(b, s));
    } else {
      el.hidden = true;
    }
  }

  /** A relative or colleague: a link if they can be opened, otherwise plain text marked dead / left. */
  private refHtml(p: PersonRef, s: UIState) {
    if (p.alive && !p.gone && s.villagers.some((x) => x.id === p.id)) return `<a class="lnk" data-act="pick" data-v="${p.id}">${p.name}</a>`;
    return `<span class="dim">${p.name}${!p.alive ? ' †' : p.gone ? ' (left town)' : ''}</span>`;
  }

  private villagerHtml(v: VillagerView, s: UIState) {
    const fam = s.families.find((f) => f.id === v.familyId);
    const chips = [
      ...v.roles.map((r) => `<span class="chip role">${r}</span>`),
      v.pinned ? '<span class="chip role">📌 Pinned</span>' : '',
      ...v.traits.map((t) => `<span class="chip" title="${TRAITS[t]?.desc ?? ''}">${t}</span>`),
      v.sick ? '<span class="chip bad">Sick</span>' : '', v.hungry ? '<span class="chip bad">Hungry</span>' : '',
    ].join('');
    const traitText = v.traits.map((t) => TRAITS[t]?.desc).filter(Boolean).join('. ');
    const skills = (Object.entries(v.skills) as [Trade, number][])
      .filter(([, n]) => n >= 1).sort((a, b) => b[1] - a[1])
      .map(([t, n]) => `<div class="row">${cap(t)} ${n} · ${skillLabel(t, n)}<div class="skill"><i style="width:${Math.min(100, n)}%"></i></div></div>`).join('');
    const ref = (p: PersonRef) => this.refHtml(p, s);
    const lines = [
      v.master ? `Apprenticed to ${ref(v.master)}` : '',
      v.apprentices.length ? `Teaching: ${v.apprentices.map(ref).join(', ')}` : '',
      v.spouse ? `${v.male ? 'Wife' : 'Husband'}: ${ref(v.spouse)}` : '',
      v.parents.length ? `Parents: ${v.parents.map(ref).join(', ')}` : '',
      v.children.length ? `Children: ${v.children.map(ref).join(', ')}` : '',
    ].filter(Boolean).map((x) => `<div class="row">${x}</div>`).join('');
    const pins = s.villagers.filter((x) => x.pinned).length;
    const pinOff = !v.pinned && pins >= MAX_PINS;
    return `${this.fromPeople ? '<button class="back" data-act="pback">← People</button>' : ''}
      <h3><span class="dot" style="background:${fam?.color}"></span>${v.notable ? '★ ' : ''}${v.name}</h3>
      ${v.bornFamily ? `<div class="row dim">born a ${v.bornFamily}</div>` : ''}
      <div class="row">${v.age} years old · ${v.job}</div>
      <div class="chips">${chips}</div>${traitText ? `<div class="row dim" style="font-size:12px">${traitText}.</div>` : ''}
      ${skills}${toolLine(v.tool, v.age) ? `<div class="row">${toolLine(v.tool, v.age)}</div>` : ''}${wageLine(v) ? `<div class="row">${wageLine(v)}</div>` : ''}
      <div class="row">Mood: ${moodLabel(v.mood)} (${v.mood})</div>
      <div class="thought">“${v.thought}”</div>
      ${lines}<div class="row dim">Home: ${v.home}</div>
      <div class="btns"><button data-act="follow" data-v="${v.id}" class="${this.following === v.id ? 'on' : ''}">${this.following === v.id ? 'Following' : 'Follow'}</button><button data-act="pin" data-v="${v.id}" class="${v.pinned ? 'on' : ''}" ${pinOff ? 'disabled title="Unpin someone first"' : ''}>${v.pinned ? '📌 Unpin' : '📌 Pin'}</button><button data-act="close">Close</button></div>`;
  }

  private renderPeople(s: UIState) {
    const el = $('people');
    if (!this.peopleOpen) { el.hidden = true; return; }
    el.hidden = false;
    const tab = (id: 'key' | 'fam' | 'work' | 'laws' | 'money', label: string) => `<button data-act="ptab" data-v="${id}" class="${this.peopleTab === id ? 'on' : ''}">${label}</button>`;
    const body = this.peopleTab === 'key' ? this.keyHtml(s) : this.peopleTab === 'fam' ? this.familiesHtml(s) : this.peopleTab === 'work' ? this.workHtml(s) : this.peopleTab === 'money' ? this.moneyHtml(s) : this.lawsHtml(s);
    this.set('people', `<div class="phead"><div class="tabs">${tab('key', 'Key')}${tab('fam', 'Families')}${tab('work', 'Work')}${tab('laws', 'Laws')}${tab('money', '◎')}</div><button data-act="people" class="x" title="Close">✕</button></div>${body}`);
  }

  private workHtml(s: UIState) {
    const n = s.work.length;
    const rows = s.work.map((r, i) => {
      const short = r.workers < r.places;
      const count = r.places || r.workers ? `<span class="${short ? 'low' : 'dim'}">${r.workers} / ${r.places}</span>` : '<span class="dim">—</span>';
      return `<div class="jrow cat-${JOB_CAT[r.job]}"><span class="jn">${i + 1}.</span><span class="jl">${JOB_LABEL[r.job]}</span>${count}
        <button data-act="jobup" data-v="${r.job}" ${i === 0 ? 'disabled' : ''} title="Higher">▲</button><button data-act="jobdown" data-v="${r.job}" ${i === n - 1 ? 'disabled' : ''} title="Lower">▼</button></div>`;
    }).join('');
    const idle = s.villagers.filter((v) => v.job === 'gardener' && v.age < 64).length;
    return `${rows}<div class="note">Jobs at the top are filled first; a job takes all the workers it wants before the next gets any. Workers / places${idle ? ` · ${idle} free, tending gardens` : ''}.</div>`;
  }

  private moneyHtml(s: UIState) {
    const m = s.money;
    const sign = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.round(Math.abs(x))}`;
    const trend = m.delta > 0.5 ? `<span class="good">${sign(m.delta)} last season</span>`
      : m.delta < -0.5 ? `<span class="bad">${sign(m.delta)} last season</span>` : '<span class="dim">unchanged last season</span>';
    const lasts = m.lasts != null ? `<div class="${m.lasts <= 4 ? 'bad' : 'dim'}">At this rate the treasury lasts about <b>${m.lasts}</b> season${m.lasts === 1 ? '' : 's'}.</div>` : '';
    const L = m.last;
    const lines: [string, number | undefined, string][] = [
      ['Wages', L.wages, 'what you pay (Wages law)'],
      ['Food and firewood sold', (L.food ?? 0) + (L.firewood ?? 0), 'what you charge (Prices law)'],
      ['Tools sold', L.tools, ''],
      ['Market day', L.market, 'garden veg bought, stall takings'],
      ['Taxes', L.tax, 'Taxes law'],
      ['Poor relief', L.relief, 'alms (Relief law)'],
      ['Trade with Eastmere', L.trade, 'sell your surplus'],
      ['Silver mined', L.mined, ''],
      ['Gifts and feasts', L.gifts, ''],
      ['Rent', L.rent, ''], ['Houses sold', L.houses, ''], ['Harvest festival', L.festival, ''],
    ];
    const rows = lines.filter(([, x]) => Math.abs(x ?? 0) >= 0.5)
      .map(([label, x, hint]) => `<div class="mrow"><span>${label}${hint ? ` <small class="dim">${hint}</small>` : ''}</span><b class="${(x ?? 0) > 0 ? 'good' : 'bad'}">${sign(x ?? 0)}</b></div>`).join('');
    const h = m.held;
    const famTotal = h.poor[1] + h.comfortable[1] + h.rich[1];
    const all = Math.max(1, famTotal + Math.max(0, s.treasury));
    const pct = (x: number) => `${Math.round((x / all) * 100)}%`;
    const bar = `<div class="mbar"><span style="width:${pct(Math.max(0, s.treasury))};background:var(--accent)"></span><span style="width:${pct(h.rich[1])};background:#c9a227"></span><span style="width:${pct(h.comfortable[1])};background:#7fa36a"></span><span style="width:${pct(h.poor[1])};background:#a35a4a"></span></div>`;
    return `<div class="lawgroup"><div class="row"><b>Treasury ◎ ${Math.floor(s.treasury)}</b> ${trend}</div>
      <div class="dim">Next season's wages ≈ ${Math.round(s.wagesDue)} ◎</div>${lasts}</div>
      <div class="lawgroup"><b>Last season</b>${rows || '<div class="dim">Nothing yet: the books close at the end of the season.</div>'}</div>
      <div class="lawgroup"><b>Where the town's silver is</b>${bar}
        <div class="mrow"><span>Treasury</span><span>${Math.floor(s.treasury)}</span></div>
        <div class="mrow"><span>Rich families (${h.rich[0]})</span><span>${Math.round(h.rich[1])}</span></div>
        <div class="mrow"><span>Comfortable (${h.comfortable[0]})</span><span>${Math.round(h.comfortable[1])}</span></div>
        <div class="mrow"><span>Poor (${h.poor[0]})</span><span>${Math.round(h.poor[1])}</span></div>
        ${m.imports >= 0.5 ? `<div class="dim">Families spent ${Math.round(m.imports)} ◎ on goods from away last season: that silver has left town.</div>` : ''}
      </div>
      <div class="note">Silver goes round: you pay wages, families buy food and firewood from the town store. It leaks out on goods from away and with families who leave; only <b>trade with Eastmere</b> and the <b>silver mine</b> bring new silver in. Taxes, prices and wages decide who holds it, and each has someone who resents it.</div>`;
  }

  private lawsHtml(s: UIState) {
    const p = s.policies;
    const year = Math.floor(s.season / 4) + 1;
    const locked = p.changedYear === year;
    const group = (key: PolicyKey, title: string) => {
      const lockedAt = s.stage.lawsLocked[key];
      if (lockedAt) return `<div class="lawgroup lockedlaw"><div class="row"><b>${title}</b> <span class="dim">🔒 when the settlement is a ${lockedAt.toLowerCase()}</span></div></div>`;
      const opts = Object.entries(LAWS[key]).filter(([id]) => id !== 'wealth' || s.stage.tithe || p[key] === id).map(([id, o]) => {
        const on = p[key] === id;
        const react = on ? '' : (s.lawReactions[key]?.[id] ?? []).filter(([, d]) => d).map(([fid, d]) => {
          if (fid === -1) return `<span class="react ${d > 0 ? 'pro' : 'con'}">✊ Commons ${d > 0 ? '▲' : '▼'}</span>`;
          const f = s.families.find((x) => x.id === fid);
          return f ? `<span class="react ${d > 0 ? 'pro' : 'con'}"><span class="dot" style="background:${f.color}"></span>${f.name}s ${d > 0 ? '▲' : '▼'}</span>` : '';
        }).join('');
        const cost = on ? null : s.gov.lawCosts[key]?.[id] ?? null;
        const price = cost == null ? '' : cost === 0 ? ` <span class="cost free">${s.gov.type === 'commune' || s.gov.type === 'assembly' ? 'the families would vote yes' : 'the council would vote yes'}</span>` : ` <span class="cost${cost > s.gov.influence ? ' short' : ''}">${cost} ✦</span>`;
        return `<button data-act="law" data-key="${key}" data-v="${id}" class="law${on ? ' on' : ''}" ${locked && !on ? 'disabled' : ''}>${on ? '● ' : '○ '}${o.label}${price}<small>${o.desc}</small>${react ? `<small class="reacts">${react}</small>` : ''}</button>`;
      }).join('');
      return `<div class="lawgroup"><div class="row"><b>${title}</b></div>${opts}</div>`;
    };
    const seats = s.council.map((c) => {
      const f = s.families.find((x) => x.id === c.id);
      return f ? `<span class="seat${c.seat === 'ruler' ? ' ruler' : ''}"><span class="dot" style="background:${f.color}"></span>${c.seat === 'ruler' ? '👑 ' : ''}${f.name}s <span class="dim">${c.standing}</span></span>` : '';
    }).join('');
    const u = s.unrest;
    const stageName = ['Calm', 'Grumbling', 'Petitioning', 'On the edge of a strike', 'Ready to rise'][u.stage] ?? 'Calm';
    const unrestHtml = `<div class="row"><b>✊ The commons</b> <span class="dim">families off the council</span></div>
      <div>Unrest: <b class="${u.stage >= 2 ? 'low' : ''}">${u.strike ? 'On strike' : stageName}</b>${u.why.length ? ` <span class="dim">(${u.why.join(', ')})</span>` : ''}</div>
      <div class="skill unrest"><i style="width:${u.level}%"></i></div>`;
    const councilHtml = `<div class="lawgroup">${seats ? `<div class="row"><b>The council</b></div><div class="seats">${seats}</div>` : ''}${unrestHtml}<div class="note">▲▼ on a law: who would welcome or resent the change. Resentful families are less happy; angry commons petition, strike, and in the end rise up.</div></div>`;
    const g = s.gov;
    const govHtml = `<div class="lawgroup"><div class="row"><b>Government: ${g.label}</b> <span class="dim">since Year ${g.since || 1}</span></div>
      <div class="dim">${g.desc}</div>
      <div>The town's voice: <b>✦ ${g.influence}</b> <span class="dim">influence, earned by a content, fed town and kept promises</span></div>
      <div class="govacts">${!s.stage.politics ? '<span class="dim">The families will argue about how the town is ruled once it is a village.</span>' : ''}${s.unrest.level > 0 ? `<button data-act="gov" data-v="calm" ${g.influence < g.calmCost ? 'disabled' : ''}>Calm the commons (${g.calmCost} ✦)</button>` : ''}${s.stage.politics && ['chieftain', 'lord', 'tyrant', 'oligarchy', 'elected', 'theocracy'].includes(g.type) ? `<button data-act="gov" data-v="council" ${g.influence < g.reformCost ? 'disabled' : ''}>Call a council of elders (${g.reformCost} ✦)</button>` : ''}${s.stage.politics && g.type !== 'assembly' && g.type !== 'tyrant' ? `<button data-act="gov" data-v="assembly" ${g.influence < g.assemblyCost ? 'disabled' : ''}>Call a town assembly (${g.assemblyCost} ✦)</button>` : ''}</div>
      ${g.pending ? `<div class="note">The assembly is debating <b>${g.pending}</b>; it passes at the end of the season.</div>` : ''}</div>`;
    return `${govHtml}${councilHtml}${group('wages', 'Wages')}${group('prices', 'Prices at the town store')}${group('tax', 'Taxes')}${group('relief', 'Families who cannot pay for food')}${group('residence', 'Marriage: whose family?')}${group('inheritance', 'When a head of family dies')}
      <div class="note">${locked ? 'The laws were changed this year. They can change again next year.' : 'Laws can change once a year.'}</div>`;
  }

  private keyHtml(s: UIState) {
    const color = (fid: number) => s.families.find((f) => f.id === fid)?.color ?? '#888';
    const rows = s.key.map((id) => s.villagers.find((v) => v.id === id)).filter((v): v is VillagerView => !!v).map((v) => {
      const chips = [...v.roles.map((r) => `<span class="chip role">${r}</span>`), v.pinned ? '<span class="chip role">📌</span>' : ''].join('');
      return `<div class="prow" data-act="ppick" data-v="${v.id}"><div><span class="dot" style="background:${color(v.familyId)}"></span><b>${v.name}</b> <span class="dim">${v.age}</span></div>${chips ? `<div class="chips">${chips}</div>` : ''}</div>`;
    }).join('');
    return `${rows || '<div class="dim row">No one yet.</div>'}<div class="note">Key people are heads of families, masters of a trade, and anyone caught up in events. Pin up to ${MAX_PINS} others from their card.</div>`;
  }

  private familiesHtml(s: UIState) {
    const vil = (id: number | null) => (id == null ? undefined : s.villagers.find((v) => v.id === id));
    const block = (f: FamilyView) => {
      const head = vil(f.headId);
      const best = f.bestSkill ? vil(f.bestSkill.id) : undefined;
      const open = this.famOpen.has(f.id);
      const members = open ? `<div class="members">${f.members.map((id) => vil(id)).filter((v): v is VillagerView => !!v)
        .map((v) => `<div class="prow mem" data-act="ppick" data-v="${v.id}">${f.headId === v.id ? '★ ' : ''}${v.name} <span class="dim">${v.age} · ${v.job}</span></div>`).join('')}</div>` : '';
      return `<div class="fam${open ? ' open' : ''}"><div class="prow" data-act="fam" data-v="${f.id}">
          <div><span class="caret">${open ? '▾' : '▸'}</span><span class="dot" style="background:${f.color}"></span><b>The ${f.name}s</b> <span class="dim">${f.trade}</span>${f.seat === 'ruler' ? ' <span class="chip role">👑 Leads</span>' : f.seat === 'council' ? ' <span class="chip role">Council</span>' : ''}</div>
          ${f.allies.length || f.feuds.length ? `<div class="dim">${f.allies.length ? `Allies: ${f.allies.map((id) => s.families.find((x) => x.id === id)?.name + 's').join(', ')}` : ''}${f.allies.length && f.feuds.length ? ' · ' : ''}${f.feuds.length ? `<span class="low">Feud: ${f.feuds.map((id) => s.families.find((x) => x.id === id)?.name + 's').join(', ')}</span>` : ''}</div>` : ''}
          ${f.owes.length || f.lent.length ? `<div class="dim">${f.owes.map(([id, n]) => `<span class="low">owes ${n} ◎ to the ${s.families.find((x) => x.id === id)?.name}s</span>`).join(' · ')}${f.owes.length && f.lent.length ? ' · ' : ''}${f.lent.map(([id, n]) => `lent ${n} ◎ to the ${s.families.find((x) => x.id === id)?.name}s`).join(' · ')}</div>` : ''}
          <div class="dim">Cares for ${f.ambition}${f.promises.map(([l, left]) => ` · <span class="${left <= 2 ? 'low' : ''}">promised ${l.split(':')[0]} (${Math.ceil(left / 4)} yr)</span>`).join('')}</div>
          <div class="dim">Standing <b>${f.standing}</b>${f.owns ? ` · owns ${f.owns} ${f.owns === 1 ? 'house' : 'houses'}${f.rents ? ` (${f.rents} let)` : ''}` : f.houses.length ? ' · rents' : ''}${f.favor >= 10 ? ' · <span class="good">Pleased</span>' : f.favor <= -10 ? ' · <span class="low">Resentful</span>' : ''}</div>
          <div class="dim">${f.members.length} ${f.members.length === 1 ? 'person' : 'people'} · ${f.houses.length} ${f.houses.length === 1 ? 'house' : 'houses'}${head ? ` · ★ ${head.name}` : ''}</div>
          ${f.bestSkill ? `<div class="dim">Best: ${f.bestSkill.trade} ${f.bestSkill.skill}${best ? ` (${first(best.name)})` : ''}</div>` : ''}
          ${familyWealthHtml(f)}
        </div>${members}</div>`;
    };
    return s.familyViews.map(block).join('') || '<div class="dim row">No families.</div>';
  }

  private buildingHtml(b: Building, s: UIState) {
    const def = DEFS[b.kind];
    const workers = (s.workers[b.id] ?? []).map((id) => s.villagers.find((v) => v.id === id)).filter((v): v is VillagerView => !!v);
    const lines: string[] = [];
    const bar = (label: string, f: number) => `${label}: <b>${Math.round(f * 100)}%</b><div class="skill"><i style="width:${Math.round(f * 100)}%"></i></div>`;
    if (b.built < 1) lines.push(bar(workers.length ? 'Construction' : 'Construction (waiting for builders)', b.built));
    else if (s.progress[b.id] != null) lines.push(bar(b.kind === 'bakehouse' ? 'Current batch of bread' : b.kind === 'woodcutter' ? 'Chopping' : 'Current batch', s.progress[b.id]));
    if (b.kind === 'house') {
      const fam = s.families.find((f) => f.id === b.familyId);
      const people = s.villagers.filter((v) => v.homeId === b.id);
      lines.push(fam ? `Family: <span class="dot" style="background:${fam.color}"></span>${fam.name}` : 'Nobody lives here.');
      const owner = b.ownerId != null ? s.families.find((f) => f.id === b.ownerId) : undefined;
      lines.push(`<span class="dim">Owned by ${owner ? `the ${owner.name}s` : 'the town'}${b.familyId != null && b.familyId !== b.ownerId ? ` · rent 2 ◎ a season` : ''}</span>`);
      if (people.length) lines.push(people.map((v) => `<a data-act="pick" data-v="${v.id}" style="text-decoration:underline">${v.name.split(' ')[0]}</a>`).join(', '));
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
    if (b.status && b.built >= 1 && b.kind !== 'house') lines.push(`<span class="dim">${b.status}</span>`);
    if (b.made) lines.push(`<span class="dim">Made so far: ${b.made}</span>`);
    const slots = def.slots && b.built >= 1
      ? `<div class="row">Workers: ${workers.map((v) => `<a data-act="pick" data-v="${v.id}" style="text-decoration:underline">${v.name.split(' ')[0]}</a>`).join(', ') || '<span class="dim">none</span>'}</div>
         <div class="row quota">Wanted: <button data-act="quota" data-id="${b.id}" data-v="-1">−</button> ${b.quota} / ${def.slots} <button data-act="quota" data-id="${b.id}" data-v="1">+</button></div>`
      : '';
    return `<h3>${b.name}</h3><div class="hist">${b.history || def.desc}</div>${lines.map((l) => `<div class="row">${l}</div>`).join('')}${slots}
      <div class="btns">${this.confirmDemolish === b.id
        ? `<button data-act="demolish" data-v="${b.id}" class="danger">Tap again: tear down${b.built >= 1 ? ` (+${Math.floor(def.cost / 2)} wood)` : ''}</button>`
        : `<button data-act="demolish" data-v="${b.id}">Tear down</button>`}<button data-act="close">Close</button></div>`;
  }
}
