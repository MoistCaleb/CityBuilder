// DOM interface: top bar, Eastmere panel, chronicle, info cards, build bar, event cards.
import { BUILDABLE, DEFS, DAY_SECS, DAYS_PER_SEASON, FIELD, SEASON_SECS, SEASONS, TRAITS, sunT } from '../sim/data';
import { moodLabel } from '../sim/sim';
import type { Building, Card, Kind, UIState, VillagerView } from '../sim/types';

const $ = (id: string) => document.getElementById(id)!;
const QUAL = (s: number) => (s >= 75 ? 'masterwork' : s >= 40 ? 'fine' : 'crude');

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
  placeRotate(): void;
  modeCancel(): void;
  roadUndo(): void;
  newGame(): void;
  continueGame(): void;
}

export class UI {
  state: UIState | null = null;
  selVillager: number | null = null;
  selBuilding: number | null = null;
  following: number | null = null;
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
        case 'rotate': h.placeRotate(); break;
        case 'cancel': h.modeCancel(); break;
        case 'undo': h.roadUndo(); break;
        case 'chron': $('side').classList.toggle('collapsed'); break;
        case 'new': h.newGame(); break;
        case 'continue': h.continueGame(); break;
        case 'pick': this.selectVillager(Number(v)); break;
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
    el.innerHTML = `<div class="box"><h1>CityBuilder</h1><p>Prototype: five families, one baker, five years.</p>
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

  setMode(mode: 'none' | 'place' | 'road', hint = '') {
    const el = $('mode');
    $('build').hidden = mode !== 'none';
    $('crosshair').hidden = mode !== 'place';
    if (mode === 'none') { el.hidden = true; return; }
    el.hidden = false;
    el.className = 'panel';
    el.innerHTML = mode === 'place'
      ? `<span class="hint">${hint}</span><button data-act="rotate">↻ Rotate</button><button data-act="place" class="on">✓ Build</button><button data-act="cancel">✕</button>`
      : `<span class="hint">Drag to draw a road.</span><button data-act="undo">Undo</button><button data-act="cancel" class="on">Done</button>`;
  }

  selectVillager(id: number | null) { this.selVillager = id; this.selBuilding = null; this.render(); }
  selectBuilding(id: number | null) { this.selBuilding = id; this.selVillager = null; this.render(); }

  render(s: UIState | null = this.state) {
    if (!s) return;
    this.state = s;
    this.renderTop(s);
    this.renderEast(s);
    this.renderChron(s);
    this.renderBuild(s);
    this.renderInfo(s);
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
        <span${low(st.flour, 5)}>Flour ${Math.floor(st.flour)}</span>
        <span${low(bread, 15)}>🍞 ${bread} <small>${st.bread[0]}·${st.bread[1]}·${st.bread[2]}</small></span>
        <span>🥕 ${Math.floor(st.veg)}</span>
        <span${low(st.wood, 10)}>🪵 ${Math.floor(st.wood)}</span>
        <span>👥 ${s.pop}</span>
        <span>${s.mood >= 55 ? '🙂' : s.mood >= 40 ? '😐' : '☹️'} ${moodLabel(s.mood)}</span>
      </span>`);
  }

  private renderEast(s: UIState) {
    const e = s.east;
    const r = e.request;
    let body = '';
    if (r && r.accepted) body = `<div>Promised: <b>${r.need} fine bread</b> before winter.</div><button data-act="send" ${s.canSend ? 'class="on"' : 'disabled'}>${s.canSend ? 'Send the bread' : `Need ${r.need} fine+ bread`}</button>`;
    else if (e.married) body = `<div class="dim">${e.married} married into Eastmere.</div>`;
    else body = '<div class="dim">A village to the east, along the road.</div>';
    this.set('east', `<h3>Eastmere</h3><div class="dim">Opinion of us: ${Math.round(e.opinion)}</div><div class="bar"><i style="width:${Math.round(e.opinion)}%"></i></div>${body}`);
  }

  private renderChron(s: UIState) {
    const items = [...s.chronicle].reverse().map((c) => `<li class="${c.big ? 'big' : ''}"><small>${c.date}</small>${c.text}</li>`).join('');
    this.set('chron', `<div class="head"><h3>Chronicle</h3><button data-act="chron">Hide/show</button></div><ul>${items}</ul>`);
  }

  private renderBuild(s: UIState) {
    const btn = (k: Kind) => {
      const d = DEFS[k];
      return `<button data-act="build" data-v="${k}" ${s.stock.wood < d.cost ? 'disabled' : ''}>${d.label}<small>${d.cost ? `🪵 ${d.cost}` : 'free'}</small></button>`;
    };
    this.set('build', `<button data-act="build" data-v="road">Road<small>free</small></button>${BUILDABLE.map(btn).join('')}`);
  }

  private renderInfo(s: UIState) {
    const el = $('info');
    if (this.selVillager != null) {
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

  private villagerHtml(v: VillagerView, s: UIState) {
    const fam = s.families.find((f) => f.id === v.familyId);
    const isBaker = v.job.toLowerCase().includes('baker') || v.apprentice || v.skill > 0;
    const chips = [
      ...v.traits.map((t) => `<span class="chip" title="${TRAITS[t]?.desc ?? ''}">${t}</span>`),
      v.sick ? '<span class="chip bad">Sick</span>' : '', v.hungry ? '<span class="chip bad">Hungry</span>' : '',
    ].join('');
    const traitText = v.traits.map((t) => TRAITS[t]?.desc).filter(Boolean).join('. ');
    const kin = [
      v.parents.length ? `Parents: ${v.parents.join(', ')}` : '',
      v.spouse ? `${v.male ? 'Wife' : 'Husband'}: ${v.spouse}` : '',
      v.children.length ? `Children: ${v.children.join(', ')}` : '',
    ].filter(Boolean).map((x) => `<div class="row dim">${x}</div>`).join('');
    return `<h3><span class="dot" style="background:${fam?.color}"></span>${v.notable ? '★ ' : ''}${v.name}</h3>
      <div class="row">${v.age} years old · ${v.job}</div>
      <div class="chips">${chips}</div>${traitText ? `<div class="row dim" style="font-size:12px">${traitText}.</div>` : ''}
      ${isBaker ? `<div class="row">Baking: ${v.skill} (${QUAL(v.skill)})<div class="skill"><i style="width:${v.skill}%"></i></div></div>` : ''}
      <div class="row">Mood: ${moodLabel(v.mood)} (${v.mood})</div>
      <div class="thought">“${v.thought}”</div>
      ${kin}<div class="row dim">Home: ${v.home}</div>
      <div class="btns"><button data-act="follow" data-v="${v.id}" class="${this.following === v.id ? 'on' : ''}">${this.following === v.id ? 'Following' : 'Follow'}</button><button data-act="close">Close</button></div>`;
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
      const people = s.villagers.filter((v) => v.home === b.name);
      lines.push(fam ? `Family: <span class="dot" style="background:${fam.color}"></span>${fam.name}` : 'Nobody lives here.');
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
    if (b.status && b.built >= 1 && b.kind !== 'house') lines.push(`<span class="dim">${b.status}</span>`);
    if (b.made) lines.push(`<span class="dim">Made so far: ${b.made}</span>`);
    const slots = def.slots && b.built >= 1
      ? `<div class="row">Workers: ${workers.map((v) => `<a data-act="pick" data-v="${v.id}" style="text-decoration:underline">${v.name.split(' ')[0]}</a>`).join(', ') || '<span class="dim">none</span>'}</div>
         <div class="row quota">Wanted: <button data-act="quota" data-id="${b.id}" data-v="-1">−</button> ${b.quota} / ${def.slots} <button data-act="quota" data-id="${b.id}" data-v="1">+</button></div>`
      : '';
    return `<h3>${b.name}</h3><div class="hist">${b.history || def.desc}</div>${lines.map((l) => `<div class="row">${l}</div>`).join('')}${slots}
      <div class="btns"><button data-act="close">Close</button></div>`;
  }
}
