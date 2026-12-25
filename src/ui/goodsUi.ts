// The Goods page of the ledger: each production line, link by link. For every good: what the town holds, what was
// made last season and what went (eaten, burned, sold, spoiled), and this season so far; under it, each building
// that makes it, with its workers, its output and what it is doing. At the top, where the lines are short.
import { DEFS } from '../sim/data';
import { oreWord, richOf } from '../sim/geology';
import type { GoodCount, ProdGood } from '../sim/production';
import type { Building, Kind, UIState } from '../sim/types';
import { icon } from './icons';

interface Link { good: ProdGood; label: string; ic: string; from: Kind[]; needs?: ProdGood[]; note?: string }
const LINES: { title: string; links: Link[] }[] = [
  { title: 'Food', links: [
    { good: 'wheat', label: 'Wheat', ic: 'wheat', from: ['field'], note: 'reaped in autumn: it must last the year' },
    { good: 'flour', label: 'Flour', ic: 'flour', from: ['mill', 'house', 'camp'], needs: ['wheat'] },
    { good: 'bread', label: 'Bread', ic: 'bread', from: ['bakehouse'], needs: ['flour', 'wood'] },
    { good: 'veg', label: 'Vegetables', ic: 'veg', from: [], note: 'from the house gardens, at the end of each season but winter' },
  ] },
  { title: 'Fuel and iron', links: [
    { good: 'wood', label: 'Wood', ic: 'wood', from: ['woodcutter'], note: 'also burned in winter hearths and used for building' },
    { good: 'charcoal', label: 'Charcoal', ic: 'charcoal', from: ['charcoal'], needs: ['wood'] },
    { good: 'ore', label: 'Iron ore', ic: 'ore', from: ['diggings'] },
    { good: 'iron', label: 'Iron', ic: 'iron', from: ['bloomery'], needs: ['ore', 'charcoal'] },
    { good: 'tools', label: 'Tools', ic: 'tools', from: ['smithy'], needs: ['iron', 'wood'] },
    { good: 'stone', label: 'Stone', ic: 'quarry', from: ['quarry'], note: 'for stone walls' },
  ] },
  { title: 'Silver', links: [
    { good: 'ale', label: 'Ale', ic: 'tavern', from: ['brewhouse'], needs: ['wheat'], note: 'casks go straight to the store; poured at the tavern' },
    { good: 'silver', label: 'Silver', ic: 'silver', from: ['silvermine'], needs: ['charcoal'], note: 'refined at the mine, straight to the treasury' },
  ] },
];
const GOOD_LABEL: Record<ProdGood, string> = { wheat: 'wheat', flour: 'flour', bread: 'bread', veg: 'vegetables', wood: 'wood', charcoal: 'charcoal', ore: 'ore', iron: 'iron', tools: 'tools', silver: 'silver', ale: 'ale', stone: 'stone' };

const n = (v?: number) => Math.round(v ?? 0);
/** How a workshop's workers spent their time: last season's book, or this season's once it has a few minutes in it. */
function timeOf(b: Building) {
  const u = b.timeLast && b.timeLast.work + b.timeLast.fetch + b.timeLast.wait > 30 ? b.timeLast : b.timeNow;
  const tot = u ? u.work + u.fetch + u.wait : 0;
  if (!u || tot < 30) return null;
  return { share: { work: u.work / tot, fetch: u.fetch / tot, wait: u.wait / tot } };
}
function timeLine(b: Building) {
  const t = timeOf(b);
  if (!t) return '';
  const p = (v: number) => `${Math.round(v * 100)}%`;
  return `<small class="gt">working ${p(t.share.work)} · <span class="${t.share.fetch >= 0.5 ? 'bad' : ''}">fetching ${p(t.share.fetch)}</span>${t.share.wait >= 0.05 ? ` · waiting ${p(t.share.wait)}` : ''}</small>`;
}
const done = (b: Building) => b.built >= 1;
/** Stopped on purpose: the store has enough of what it makes, so its workers went elsewhere. */
const resting = (b: Building) => /^Enough/i.test(b.status);

/** What happened to a good over a closed season: made, and what went out of the town's hands. */
function season(h: { made: GoodCount; start: GoodCount; end: GoodCount } | undefined, g: ProdGood) {
  if (!h) return null;
  const made = n(h.made[g]);
  const went = g === 'silver' ? 0 : Math.max(0, n(h.start[g]) + made - n(h.end[g]));
  return { made, went };
}

export function goodsHtml(s: UIState): string {
  const P = s.prod;
  const last = P.hist[P.hist.length - 1];
  const workers = (b: Building) => s.workers[b.id]?.length ?? 0;
  const builtOf = (k: Kind[]) => s.buildings.filter((b) => k.includes(b.kind) && done(b) && (b.kind !== 'house' || (b.lastTally?.flour || b.tally?.flour)));

  // Where the line is short: buildings waiting on an input, buildings nobody works, goods running down.
  const short: string[] = [];
  const waitingFor = new Map<string, Building[]>();
  for (const b of s.buildings) {
    if (!done(b)) continue;
    if (/^Waiting for a delivery/i.test(b.status)) continue; // the carters are behind: said below
    const m = /^Waiting for ([a-z ]+)/i.exec(b.status);
    if (m && !/builder/i.test(m[1])) { const k = m[1].trim(); (waitingFor.get(k) ?? waitingFor.set(k, []).get(k)!).push(b); }
  }
  for (const [what, list] of waitingFor) short.push(`<b>${what[0].toUpperCase()}${what.slice(1)}</b> is short: ${list.map((b) => b.name).join(', ')} ${list.length > 1 ? 'are' : 'is'} waiting for it.`);
  // Transport: workshops waiting for a carter, and workshops whose workers spend most of their time fetching.
  const carters = s.villagers.filter((v) => v.job === 'carter').length;
  const late = s.buildings.filter((b) => done(b) && /^Waiting for a delivery/i.test(b.status));
  if (late.length) short.push(`<b>The carters can't keep up</b>: ${late.map((b) => b.name).join(', ')} ${late.length > 1 ? 'are' : 'is'} waiting for a delivery. More carters, or a store nearer the workshops, would help.`);
  const walkers = s.buildings.filter((b) => { const u = timeOf(b); return u && u.share.fetch >= 0.5 && workers(b) > 0; });
  if (walkers.length) short.push(`<b>Fetching</b>: ${walkers.map((b) => `the ${b.name.toLowerCase()} (${Math.round(timeOf(b)!.share.fetch * 100)}%)`).join(', ')} spend${walkers.length > 1 ? '' : 's'} most of the day carrying instead of working. ${carters ? 'More carters' : 'Carters (Work list)'} or a store closer by would help.`);
  const idle = s.buildings.filter((b) => done(b) && DEFS[b.kind].slots > 0 && b.kind !== 'house' && b.kind !== 'camp' && LINES.some((l) => l.links.some((k) => k.from.includes(b.kind))) && !workers(b) && b.kind !== 'field' && !resting(b));
  if (idle.length) short.push(`Nobody works ${idle.map((b) => `the ${b.name.toLowerCase()}`).join(', ')}. <button class="ghost sm" data-act="ltab" data-v="work">${icon('work', 'sm')}Work</button>`);
  for (const line of LINES) for (const k of line.links) {
    const r = season(last, k.good);
    if (!r || k.good === 'silver' || k.good === 'wheat') continue;
    const now = n(P.held[k.good]);
    if (r.went > r.made && r.went > 0 && now < r.went) short.push(`<b>${k.label}</b> is running down: ${r.went} went last season, ${r.made} made; ${now} left.`);
  }

  const head = `<div class="sec"><h3>Where the lines are short</h3></div>${short.length ? short.map((t) => `<p class="gshort">${t}</p>`).join('') : '<p class="dim">Nothing is waiting on anything. Every line is keeping up.</p>'}`;

  const col = `<div class="grow ghead"><span></span><span>held</span><span>made</span><span>went</span><span>so far</span></div>`;
  const body = LINES.map((line) => {
    const rows = line.links.map((k) => {
      const r = season(last, k.good);
      const makers = builtOf(k.from);
      const planned = s.buildings.filter((b) => k.from.includes(b.kind) && !done(b) && b.kind !== 'house');
      if (!makers.length && !planned.length && !r?.made && !n(P.held[k.good]) && !n(P.now[k.good])) return '';
      const row = `<div class="grow"><span>${icon(k.ic, 'sm')}<b>${k.label}</b></span><span>${k.good === 'silver' ? '—' : n(P.held[k.good])}</span><span class="up">${r ? `+${r.made}` : '—'}</span><span class="${r && r.went > r.made && k.good !== 'wheat' ? 'bad' : ''}">${r && k.good !== 'silver' ? `−${r.went}` : '—'}</span><span>+${n(P.now[k.good])}</span></div>`;
      const bl = makers.filter((b) => b.kind !== 'house' && b.kind !== 'camp').map((b) => {
        const w = workers(b), slots = DEFS[b.kind].slots;
        const bad = (/^Waiting for|worked out/i.test(b.status) && !/builder/i.test(b.status)) || (!w && b.kind !== 'field' && !resting(b));
        const ore = b.kind === 'diggings' || b.kind === 'silvermine' ? ` · ${oreWord(richOf(b))} ground` : '';
        return `<button class="gb" data-act="lookb" data-v="${b.id}"><span>${b.name}${b.kind !== 'field' ? ` <small>${Math.min(w, slots)}/${slots} working${ore}</small>` : ''}${timeLine(b)}</span><span class="${bad ? 'bad' : 'dim'}">${b.status}</span><span>${b.lastTally ? `+${n(b.lastTally[k.good])}` : '—'} · +${n(b.tally?.[k.good])}</span></button>`;
      }).join('');
      const querns = makers.filter((b) => b.kind === 'house' || b.kind === 'camp');
      const qn = querns.reduce((a, b) => a + n(b.lastTally?.flour), 0), qnow = querns.reduce((a, b) => a + n(b.tally?.flour), 0);
      const qrow = querns.length ? `<div class="gb q"><span>Hand querns <small>at ${querns.length} hearth${querns.length > 1 ? 's' : ''}, slow</small></span><span></span><span>+${qn} · +${qnow}</span></div>` : '';
      const pl = planned.length ? `<div class="gb q"><span class="dim">${planned.length} more being built</span></div>` : '';
      const none = !makers.length && k.from.length && !planned.length ? `<div class="gb q"><span class="dim">Nothing makes ${GOOD_LABEL[k.good]} yet.</span></div>` : '';
      const needs = k.needs ? `<small class="gneeds">from ${k.needs.map((g) => GOOD_LABEL[g]).join(' + ')}</small>` : '';
      return `<div class="glink">${row}${needs || k.note ? `<div class="gsub">${needs}${k.note ? `<small>${k.note}</small>` : ''}</div>` : ''}${bl}${qrow}${pl}${none}</div>`;
    }).join('');
    return rows ? `<div class="sec"><h3>${line.title}</h3></div>${col}${rows}` : '';
  }).join('');

  const foot = `<p class="note">Held: in the stores and waiting at the workshops. Made / went: last season (went = eaten, burned, used up, sold or spoiled). So far: this season. Each building shows last season · this season.${last ? '' : ' Last season fills in when the first season ends.'}</p>`;
  return head + body + foot;
}
