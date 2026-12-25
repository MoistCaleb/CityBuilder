// The war screen (sim side: src/sim/war.ts). Full screen over the map while a war is on:
//  - preview: both armies, the lanes' ground, who is at risk (exempt them), the forecast, and the choices;
//  - battle: three lanes across the screen, ours on the left. Tap one of our units, then an order. A unit in
//    reserve is sent in by tapping it, then a lane. Pause any time; auto-resolve fights it out at once;
//  - after: what it cost.
// Unit blocks are kept between updates (keyed by id) so they glide rather than jump.
import type { Battle, Unit, War } from '../sim/types';
const LANE_NAMES = ['left', 'middle', 'right'];
const ABILITY_HINT: Record<string, string> = { Charge: 'Hits much harder for a few seconds', 'Shield wall': 'Takes half the losses while holding', Rally: 'Restores morale; can turn back a rout', Feint: 'Shakes the enemy in this lane' };

type Send = (act: string, id?: number, v?: string) => void;
const W = 10;
const TERRAIN: Record<string, string> = { open: 'Open ground', hill: 'Hill: the defenders hold it', forest: 'Forest: arrows do half', ford: 'Ford: attackers wade slowly', wall: 'The wall: they climb, our archers shoot from above', gate: 'The gate: they must force it' };
const KIND: Record<string, string> = { levy: 'Levy', archers: 'Archers', warriors: 'Warriors', allies: 'Allies' };
const kindOf = (u: Unit) => (u.name === 'Sellswords' ? 'Hired' : KIND[u.kind]);
const ORDERS: [string, string][] = [['advance', 'Advance'], ['hold', 'Hold'], ['flank', 'Flank'], ['retreat', 'Retreat']];
const marks = (q: number) => '●'.repeat(q) + '○'.repeat(3 - q);

export class BattleView {
  readonly root = document.createElement('div');
  private war: War | null = null;
  private sel: number | null = null;
  private key = '';
  private els = new Map<number, HTMLElement>();
  private field: HTMLElement | null = null;

  constructor(private send: Send) {
    this.root.id = 'battle';
    this.root.hidden = true;
    document.body.append(this.root);
    this.root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest('[data-w]') as HTMLElement | null;
      if (!el) return;
      const act = el.dataset.w!, id = el.dataset.id != null ? Number(el.dataset.id) : undefined, v = el.dataset.v;
      if (act === 'sel') { this.sel = this.sel === id ? null : id ?? null; this.paint(true); return; }
      if (act === 'commit') { if (this.sel != null) this.send('commit', this.sel, v); this.sel = null; return; }
      this.send(act, id, v);
    });
  }

  get open() { return !!this.war; }

  set(w: War | null) {
    this.war = w;
    document.body.classList.toggle('atwar', !!w);
    this.root.hidden = !w;
    if (!w) { this.key = ''; this.els.clear(); this.field = null; this.root.innerHTML = ''; return; }
    this.paint(false);
  }

  private paint(force: boolean) {
    const w = this.war!;
    if (w.phase === 'preview') {
      const k = JSON.stringify([w.phase, w.exempt, w.odds, w.mercs, w.battle?.units.map((u) => [u.id, u.max])]);
      if (k !== this.key || force) { this.key = k; this.root.className = 'preview'; this.root.innerHTML = this.previewHtml(w); this.els.clear(); this.field = null; }
      return;
    }
    if (w.phase === 'after') {
      if (this.key !== 'after') { this.key = 'after'; this.root.className = 'after'; this.root.innerHTML = this.afterHtml(w); this.els.clear(); this.field = null; }
      return;
    }
    // The battle.
    const b = w.battle!;
    if (this.key !== 'battle') { this.key = 'battle'; this.root.className = 'fight'; this.root.innerHTML = this.frameHtml(b); this.field = this.root.querySelector('.bfield'); this.els.clear(); }
    this.update(b);
  }

  private previewHtml(w: War) {
    const b = w.battle!, ours = b.units.filter((u) => u.side === 0), theirs = b.units.filter((u) => u.side === 1);
    const n = (us: Unit[]) => us.reduce((a, u) => a + u.max, 0);
    const row = (u: Unit) => `<div class="pu ${u.side ? 'them' : 'us'}"><b>${u.name}</b> <span class="dim">${kindOf(u)} · ${u.max} · ${marks(u.q)}</span><small>${u.lane == null ? 'in reserve' : `${LANE_NAMES[u.lane]} lane`} · led by ${u.captain}${u.ability ? ` · ${u.ability}` : ''}</small></div>`;
    const risk = w.atRisk.length ? `<div class="sect">Who's at risk</div><div class="risk">${w.atRisk.map((r) => `<button data-w="exempt" data-id="${r.id}" class="${w.exempt.includes(r.id) ? 'on' : ''}"><b>${r.name}</b><small>${r.why}</small><i>${w.exempt.includes(r.id) ? 'Stays home' : 'Marches'}</i></button>`).join('')}</div><p class="dim sm">Tap to keep someone home: the army is weaker, and other families may resent it.</p>` : '';
    const defending = w.attacker === 1;
    return `<div class="bbox">
      <h2>${w.walls ? (b.gear?.stone ? 'They come at the walls' : 'They come at the palisade') : defending ? 'An army marches on the town' : 'The town marches to war'}</h2>
      <p class="dim">${b.name.charAt(0).toUpperCase() + b.name.slice(1)} · ${defending ? 'they must break us by sunset, or go home' : 'we must break them by sunset, or turn back'}</p>
      <div class="cols"><div><div class="sect">Our army · ${n(ours)}</div>${ours.map(row).join('') || '<p class="dim">Nobody to fight.</p>'}</div>
      <div><div class="sect">Theirs · ${n(theirs)}</div>${theirs.map(row).join('')}</div></div>
      <div class="sect">The ground</div><div class="lanes">${b.lanes.map((t, i) => `<span class="chip">${LANE_NAMES[i]}: ${TERRAIN[t]}</span>`).join('')}</div>
      ${b.gear ? `<p class="dim sm">${b.gear.stone ? 'Stone walls: hard to climb, and the gate is oak and iron.' : 'A palisade of stakes.'} ${b.gear.ram ? '<span class="bad">They bring a ram to the gate: it will not hold shut.</span>' : 'They have no ram.'} ${b.gear.ladders ? `${b.gear.ladders} set${b.gear.ladders === 1 ? '' : 's'} of siege ladders.` : 'Only the ladders they carried.'}</p>` : ''}
      ${w.deserters?.length ? `<p class="bad sm">${w.deserters.length} captive ${w.deserters.length === 1 ? 'man has' : 'men have'} gone over to ${w.town.charAt(0).toUpperCase() + w.town.slice(1)}: they never took to the town.</p>` : ''}
      ${risk}
      ${w.mercs && !w.mercs.hired ? `<div class="merc"><button data-w="hire">Hire ${w.mercs.men} sellswords · ${w.mercs.price} ◎</button><span class="dim">Hard men from the road, seasoned (●●○). They fight for silver, not the town: their dead are not ours.</span></div>` : ''}
      ${w.mercs?.hired ? `<p class="dim">${w.mercs.men} sellswords stand with the levy.</p>` : ''}
      <p class="odds">${w.odds}</p>
      <div class="bbtns">
        <button class="go" data-w="fight" ${ours.length ? '' : 'disabled'}>Fight</button>
        ${defending ? `<button data-w="pay">Pay them off (${w.ask} ◎)</button><button data-w="yield">Let them raid</button>` : '<button data-w="yield">Turn back</button>'}
        <button class="ghost" data-w="auto" ${ours.length ? '' : 'disabled'}>Fight it out (auto)</button>
      </div></div>`;
  }

  private afterHtml(w: War) {
    const r = w.result!;
    const list = (t: string, l: string[]) => (l.length ? `<div class="sect">${t} · ${l.length}</div><p>${l.join(', ')}</p>` : '');
    return `<div class="bbox">
      <h2 class="${r.winner === 0 ? 'win' : 'lose'}">${r.winner === 0 ? 'Victory' : 'Defeat'}</h2>
      ${r.lines.map((l) => `<p>${l}</p>`).join('')}
      ${list('Fell', r.killed)}${list('Wounded', r.wounded)}${list('Taken', r.taken)}
      <p class="dim">The enemy lost about ${r.theirLoss}${r.captives ? `; we hold ${r.captives} of them` : ''}. Those who came home are veterans now.</p>
      <div class="bbtns"><button class="go" data-w="close">Continue</button></div></div>`;
  }

  private frameHtml(b: Battle) {
    return `<header><b class="bname">${b.name.charAt(0).toUpperCase() + b.name.slice(1)}</b><div class="sun"><i></i></div>
        <button data-w="pause" class="bp"></button><button class="ghost" data-w="auto">Auto-resolve</button></header>
      <div class="bfield${b.home === 1 ? ' home1' : ''}">${b.lanes.map((t, i) => `<div class="blane t-${t}" style="top:${i * 33.333}%" data-w="commit" data-v="${i}"><span class="tl">${LANE_NAMES[i]} · ${TERRAIN[t]}</span></div>`).join('')}</div>
      <footer></footer><div class="bmsg"></div>`;
  }

  private update(b: Battle) {
    const f = this.field!;
    // Units.
    const seen = new Set<number>();
    for (const u of b.units) {
      if (u.state === 'fled' || (u.lane == null && u.toLane == null)) continue;
      seen.add(u.id);
      let el = this.els.get(u.id);
      if (!el) { el = document.createElement('div'); el.dataset.w = u.side === 0 ? 'sel' : ''; el.dataset.id = String(u.id); f.append(el); this.els.set(u.id, el); }
      const lane = u.toLane ?? u.lane ?? 1;
      el.className = `bu ${u.side ? 'them' : 'us'} k-${u.kind}${u.state === 'broken' ? ' broken' : ''}${u.id === this.sel ? ' sel' : ''}${u.toLane != null ? ' moving' : ''}${(u.boostT ?? 0) > 0 ? ' boost' : ''}`;
      el.style.left = `${(Math.max(0, Math.min(W, u.x)) / W) * 84 + 1}%`;
      el.style.top = `calc(${lane * 33.333}% + ${u.kind === 'archers' ? 52 : 18}px)`;
      const pips = Math.min(30, Math.round(u.men));
      el.innerHTML = `<b>${u.name}</b><span class="men">${Math.round(u.men)}<small>/${u.max}</small> ${marks(u.q)}</span>
        <div class="pips">${'<i></i>'.repeat(pips)}</div><div class="mor"><i style="width:${Math.max(0, Math.min(100, u.morale))}%"></i></div>
        ${u.state === 'broken' ? '<em>Broken</em>' : u.side === 0 ? `<em>${u.order}</em>` : ''}${u.fallen ? '<em class="cf">captain fallen</em>' : ''}`;
    }
    for (const [id, el] of this.els) if (!seen.has(id)) { el.remove(); this.els.delete(id); }
    // Clash marks where two lines meet.
    f.querySelectorAll('.clash').forEach((c) => c.remove());
    for (const u of b.units) if (u.side === 0 && u.state === 'ok' && u.lane != null) {
      const o = b.units.find((x) => x.side === 1 && x.state !== 'fled' && x.lane === u.lane && Math.abs(x.x - u.x) <= 0.85);
      if (o) { const c = document.createElement('div'); c.className = 'clash'; c.style.left = `${(((u.x + o.x) / 2) / W) * 84 + 6.5}%`; c.style.top = `calc(${u.lane * 33.333}% + 30px)`; c.textContent = '⚔'; f.append(c); }
    }
    // Header, footer and message.
    (this.root.querySelector('.sun i') as HTMLElement).style.width = `${Math.min(100, (b.t / b.sunset) * 100)}%`;
    const bp = this.root.querySelector('.bp') as HTMLElement;
    bp.textContent = b.paused ? '▶ Resume' : '❚❚ Pause';
    bp.classList.toggle('on', b.paused);
    const msg = this.root.querySelector('.bmsg') as HTMLElement;
    msg.textContent = b.msg; msg.hidden = !b.msg;
    const foot = this.root.querySelector('footer') as HTMLElement;
    const html = this.footHtml(b);
    if (foot.dataset.k !== html) { foot.dataset.k = html; foot.innerHTML = html; }
    this.root.classList.toggle('committing', !!b.units.find((u) => u.id === this.sel && u.lane == null && u.toLane == null));
  }

  private footHtml(b: Battle) {
    const reserve = b.units.filter((u) => u.side === 0 && u.state === 'ok' && u.lane == null && u.toLane == null);
    const res = reserve.length ? `<div class="res">Reserve: ${reserve.map((u) => `<button data-w="sel" data-id="${u.id}" class="${u.id === this.sel ? 'on' : ''}">${u.name} · ${Math.round(u.men)}</button>`).join('')}${reserve.some((u) => u.id === this.sel) ? '<span class="dim">then tap a lane</span>' : ''}</div>` : '';
    const u = b.units.find((x) => x.id === this.sel && x.side === 0 && x.lane != null);
    if (!u) return `${res}<div class="hint dim">Tap one of our units to give it an order.</div>`;
    if (u.state !== 'ok') return `${res}<div class="hint"><b>${u.name}</b> <span class="bad">${u.state === 'broken' ? 'is broken and running' : 'has left the field'}</span>${u.ability === 'Rally' && !u.used && u.state === 'broken' ? ` <button data-w="ability" data-id="${u.id}">Rally!</button>` : ''}</div>`;
    return `${res}<div class="ord"><span class="un"><b>${u.name}</b><small>${kindOf(u)} · ${u.captain}${u.fallen ? ' (fallen)' : ''}</small></span>
      ${ORDERS.map(([o, l]) => `<button data-w="order" data-id="${u.id}" data-v="${o}" class="${u.order === o ? 'on' : ''}">${l}</button>`).join('')}
      ${u.ability ? `<button class="ab" data-w="ability" data-id="${u.id}" ${u.used ? 'disabled' : ''} title="${ABILITY_HINT[u.ability] ?? ''}">${u.ability}${u.used ? ' (used)' : ''}<small>${ABILITY_HINT[u.ability] ?? ''}</small></button>` : ''}</div>`;
  }
}
