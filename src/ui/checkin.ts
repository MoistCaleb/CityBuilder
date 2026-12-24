// Portrait check-in: the town at a glance when the phone is folded (outer screen) or held upright. No map, no
// building: the date and the town's state, the decision waiting (answer it here), what needs you, the treasury's year
// ahead, what happened since you last looked, and the people worth knowing. The town can be paused, run or skipped
// ahead from here. Turning sideways goes back to the map.
//
// Buttons use the same data-act names as the landscape UI (opt, speed, skip), so ui.ts's one click handler serves both.
import type { Card, UIState } from '../sim/types';
import { glyphs, icon } from './icons';
import { yearAhead } from './ledger';

const SEEN_KEY = 'citybuilder-checkin-seen';
const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'];

export class CheckIn {
  readonly root: HTMLElement;
  private state: UIState | null = null;
  private card: Card | null = null;
  private portrait = window.matchMedia('(orientation: portrait)');
  /** How many chronicle entries had happened when the player last turned back to the map. */
  private seen: { n: number; text: string } | null = null;
  private wasOpen = false;

  constructor() {
    this.root = document.getElementById('checkin')!;
    try { this.seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null'); } catch { this.seen = null; }
    this.portrait.addEventListener('change', () => this.onTurn());
  }

  /** True while the check-in covers the screen (the map needn't be drawn). */
  get open() { return this.portrait.matches && !document.body.classList.contains('attitle'); }

  setState(s: UIState) { this.state = s; if (this.open) this.render(); }
  setCard(c: Card | null) { this.card = c; if (this.open) this.render(); }

  private onTurn() {
    if (this.open) { this.wasOpen = true; this.render(); this.root.scrollTop = 0; return; }
    // Back to the map: everything up to now counts as seen.
    if (this.wasOpen && this.state) {
      const ch = this.state.chronicle;
      this.seen = { n: ch.length, text: ch[ch.length - 1]?.text ?? '' };
      try { localStorage.setItem(SEEN_KEY, JSON.stringify(this.seen)); } catch { /* storage full */ }
    }
    this.wasOpen = false;
  }

  render() {
    const s = this.state;
    document.body.classList.toggle('checkin', this.open);
    if (this.open) this.wasOpen = true;
    if (!s) { this.root.innerHTML = '<div class="ci-empty">Loading the town…</div>'; return; }
    const year = Math.floor(s.season / 4) + 1;
    const face = s.mood >= 65 ? 'happy' : s.mood >= 40 ? 'content' : 'sad';
    const head = `<header class="ci-head">
      <div class="ci-date"><span class="when">${SEASONS[s.season % 4]}</span><span class="yr">Year ${year}</span></div>
      <div class="ci-stats"><span>${icon('people')}${s.pop}</span><span>${icon(face)}</span><span class="${s.forecast && s.forecast.low < 0 ? 'bad' : ''}">${icon('silver', 'g')}${Math.floor(s.treasury)}</span><span>${icon('bread')}${Math.floor(s.stock.bread[0] + s.stock.bread[1] + s.stock.bread[2])}</span><span>${icon('wood')}${Math.floor(s.stock.wood)}</span></div>
      <div class="ci-speed">
        <button data-act="speed" data-v="0" class="${s.speed === 0 && !s.skipping ? 'on' : ''}">${icon('pause')}</button>
        <button data-act="speed" data-v="1" class="${s.speed === 1 && !s.skipping ? 'on' : ''}">${icon('play')}</button>
        <button data-act="skip" class="${s.skipping ? 'on' : ''}">${icon('skip')}<span>Next event</span></button>
      </div>
    </header>`;

    // The decision waiting: answered right here.
    const c = this.card;
    const decision = c ? `<section class="ci-card"><h3>${c.title}</h3><div class="cbody">${glyphs(c.body)}</div><div class="opts">${c.options.map((o) =>
      `<button data-act="opt" data-card="${c.id}" data-v="${o.id}"><span>${glyphs(o.label)}</span>${o.hint ? `<small>${glyphs(o.hint)}</small>` : ''}</button>`).join('')}</div></section>` : '';

    // What needs you (the steward's list, without the map buttons: those wait for landscape).
    const issues = s.steward.issues.filter((i) => i.level !== 'tip');
    const needs = issues.length ? `<section><h2>Needs you</h2>${issues.map((i) =>
      `<div class="ci-issue ${i.level}"><i></i><div><b>${glyphs(i.text)}</b>${i.why ? `<p>${glyphs(i.why)}</p>` : ''}</div></div>`).join('')}</section>`
      : `<section><h2>Needs you</h2><p class="dim">Nothing pressing. The town is getting on with things.</p></section>`;
    const aim = s.steward.aim ? `<p class="ci-aim"><span class="faint">${s.stage.label} · aim</span> ${glyphs(s.steward.aim.text)}</p>` : '';

    // Since you last looked: chronicle entries after the mark (found by its text, in case old ones were dropped).
    const ch = s.chronicle;
    let from = 0;
    if (this.seen) {
      const at = this.seen.text ? ch.map((e) => e.text).lastIndexOf(this.seen.text) : -1;
      from = at >= 0 ? at + 1 : Math.max(0, ch.length - 12);
    } else from = Math.max(0, ch.length - 8);
    const fresh = ch.slice(from).reverse();
    const older = ch.slice(Math.max(0, from - 4), from).reverse();
    const entry = (e: { date: string; text: string; big?: boolean }, cls = '') => `<div class="ci-entry${e.big ? ' big' : ''}${cls}"><small>${e.date}</small>${glyphs(e.text)}</div>`;
    const news = `<section><h2>Since you last looked</h2>${fresh.length ? fresh.slice(0, 30).map((e) => entry(e)).join('') : '<p class="dim">Nothing new yet.</p>'}${older.map((e) => entry(e, ' old')).join('')}</section>`;

    // People worth knowing: the key people, with how they are.
    const key = s.key.map((id) => s.villagers.find((v) => v.id === id)).filter((v): v is NonNullable<typeof v> => !!v).slice(0, 8);
    const fam = (id: number) => s.families.find((f) => f.id === id);
    const people = key.length ? `<section><h2>People to know</h2>${key.map((v) => {
      const f = fam(v.familyId);
      const flags = [v.sick ? `${icon('sick', 'sm')}sick` : '', v.hungry ? 'hungry' : ''].filter(Boolean).join(' · ');
      return `<div class="ci-person"><span class="dot" style="background:${f?.color ?? '#888'}"></span><div><b>${v.name}</b> <span class="faint">${v.age}${v.roles[0] ? ` · ${v.roles[0]}` : ''}</span>${flags ? ` <span class="bad">${flags}</span>` : ''}<p>${glyphs(v.thought)}</p></div></div>`;
    }).join('')}</section>` : '';

    // The families: who has the silver, who rules, how they feel about the town's leadership.
    const fv = s.familyViews.slice(0, 10);
    const feel = (x: number) => (x >= 10 ? 'pleased' : x <= -10 ? 'resentful' : x <= -3 ? 'uneasy' : 'content');
    const families = fv.length ? `<section><h2>Families</h2>${fv.map((f) => `<div class="ci-fam"><span class="dot" style="background:${f.color}"></span><div class="nm"><b>${f.name}</b>${f.seat === 'ruler' ? ` ${icon('crown', 'sm')}` : f.seat === 'council' ? ' <span class="faint">council</span>' : ''} <span class="faint">${f.members.length} · ${f.tier}</span></div><span class="r ${f.net < -1 ? 'bad' : ''}">${icon('silver', 'g')}${Math.floor(f.purse)}</span><p>${feel(f.favor)}${f.ambition ? ` · cares for ${f.ambition}` : ''}</p></div>`).join('')}</section>` : '';

    // The neighbours, one line each.
    const towns = s.region?.towns ?? [];
    const neighbours = towns.length ? `<section><h2>Neighbours</h2>${towns.map((t) => `<div class="ci-fam"><span class="dot" style="background:${({ friendly: '#93d46c', warm: '#c3d46a', cool: '#e9c45a', wary: '#e8955a', hostile: '#ec6a48' } as Record<string, string>)[t.attitude]}"></span><div class="nm"><b>${t.name}</b> <span class="faint">${t.title} ${t.leader.name}</span></div><span class="r">${t.attitude}</span>${t.plan || t.envoy || t.pacts.length ? `<p>${[t.plan ? `<span class="bad">${t.plan}</span>` : '', t.envoy ?? '', ...t.pacts].filter(Boolean).join(' · ')}</p>` : ''}</div>`).join('')}</section>` : '';

    // Last season's report (the routine summary card), folded away.
    const L = s.lastSummary;
    const report = L ? `<section><details class="ci-report"><summary><h2>${L.title}</h2></summary><div class="cbody">${glyphs(L.body)}</div></details></section>` : '';

    // Market day, when it's today.
    const mk = s.market;
    const market = mk.today ? `<p class="ci-aim"><span class="faint">Today</span> Market day${s.buildings.some((b) => b.kind === 'market' && (b.traders ?? 0) > 0) ? ', with traders from Eastmere' : ''}: the stalls are up till dusk.</p>`
      : mk.built && mk.last ? `<p class="ci-aim"><span class="faint">Market</span> next in ${mk.nextIn} day${mk.nextIn === 1 ? '' : 's'} · last took ${Math.round(mk.last.sales)} ◎</p>` : '';

    const money = `<section class="ci-money"><h2>Treasury</h2>${yearAhead(s) || `<p class="dim">The year ahead shows once the first season's books close.</p>`}</section>`;

    this.root.innerHTML = `${head}<div class="ci-body">${aim}${market}${decision}${needs}${money}${news}${report}${people}${families}${neighbours}
      <p class="ci-turn">${icon('arrow', 'sm')}Turn sideways for the map and to build.</p></div>`;
  }
}
