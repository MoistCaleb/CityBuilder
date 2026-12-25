// The ledger: one book, one page at a time. People, families, work, laws, money, Eastmere and the chronicle.
// Each page returns an HTML string; ui.ts puts it in the ledger and handles the data-act buttons.
import { LAWS } from '../sim/people';
import type { FamilyView, PolicyKey, TownId, UIState, VillagerView, WorkJob } from '../sim/types';
import { familyWealthHtml } from './economyUi';
import { glyphs, icon } from './icons';
import { tradeHtml } from './tradeUi';
import { goodsHtml } from './goodsUi';
import { regionHtml } from './regionUi';

export type LedgerTab = 'key' | 'fam' | 'work' | 'goods' | 'laws' | 'money' | 'east' | 'chron';
/** Rail order: [tab, label, icon]. */
export const LEDGER_TABS: [LedgerTab, string, string][] = [
  ['key', 'People', 'person'], ['fam', 'Families', 'family'], ['work', 'Work', 'work'], ['goods', 'Goods', 'granary'], ['laws', 'Laws', 'laws'],
  ['money', 'Money', 'coins'], ['east', 'Region', 'east'], ['chron', 'Chronicle', 'quill'],
];
/** What the ledger remembers between renders. */
export interface LedgerView { famOpen: Set<number>; lawOpen: string | null; following: number | null; town: TownId; envoy: number | null }

const JOB_LABEL: Record<WorkJob, string> = {
  priest: 'Priest', healer: 'Healer', baker: 'Bakers', miller: 'Millers', farmer: 'Farmers', woodcutter: 'Woodcutters', builder: 'Builders',
  gravedigger: 'Gravedigger', smith: 'Smiths', smelter: 'Smelters', burner: 'Charcoal burners', digger: 'Ore diggers', miner: 'Silver miners', carter: 'Carters', brewer: 'Brewers', taverner: 'Taverner', soldier: 'Soldiers', quarrier: 'Quarriers',
};
const JOB_ICON: Record<WorkJob, string> = {
  priest: 'chapel', healer: 'healer', baker: 'bakehouse', miller: 'mill', farmer: 'field', woodcutter: 'woodcutter', builder: 'tools',
  gravedigger: 'cemetery', smith: 'smithy', smelter: 'bloomery', burner: 'charcoal', digger: 'diggings', miner: 'silvermine', carter: 'storehouse', brewer: 'brewhouse', taverner: 'tavern', soldier: 'barracks', quarrier: 'quarry',
};
const LAW_TITLE: Record<PolicyKey, string> = {
  wages: 'Wages', prices: 'Prices at the town store', toll: 'Market toll', tax: 'Taxes', relief: 'Families who cannot pay for food',
  residence: 'Marriage: whose family?', inheritance: 'When a head of family dies',
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const famName = (s: UIState, id: number) => s.families.find((x) => x.id === id)?.name ?? '?';

export function ledgerTitle(tab: LedgerTab, s: UIState): string {
  const t = (h: string, side = '') => `<h2>${h}</h2><span class="dim">${side}</span>`;
  switch (tab) {
    case 'key': return t('People', `${s.pop} in town · ${s.familyViews.length} families`);
    case 'fam': return t('Families', s.housing.seeking.length ? `${s.housing.seeking.length} looking for a home` : '');
    case 'work': return t('Work', 'top of the list is filled first');
    case 'goods': return t('Goods', 'what each line makes and uses');
    case 'laws': return t('Laws', `${s.gov.label} · ${icon('influence', 'g')} ${s.gov.influence}`);
    case 'money': return t('Money', `treasury ${icon('silver', 'g')} ${Math.floor(s.treasury)}`);
    case 'east': return t('Region', s.region ? `${s.region.towns.length} neighbours · tap a town` : '');
    case 'chron': return t('Chronicle', `${s.chronicle.length} entries`);
  }
}

export function ledgerBody(tab: LedgerTab, s: UIState, lv: LedgerView): string {
  switch (tab) {
    case 'key': return keyHtml(s);
    case 'fam': return familiesHtml(s, lv);
    case 'work': return workHtml(s);
    case 'goods': return goodsHtml(s);
    case 'laws': return lawsHtml(s, lv);
    case 'money': return moneyHtml(s);
    case 'east': return regionHtml(s, lv.town, lv.envoy, () => eastHtml(s));
    case 'chron': return chronHtml(s);
  }
}

function keyHtml(s: UIState) {
  const color = (fid: number) => s.families.find((f) => f.id === fid)?.color ?? '#888';
  const rows = s.key.map((id) => s.villagers.find((v) => v.id === id)).filter((v): v is VillagerView => !!v).map((v) =>
    `<div class="lrow tap" data-act="ppick" data-v="${v.id}"><span class="dot" style="background:${color(v.familyId)}"></span>
      <div class="grow"><div><span class="nm">${v.name}</span> <span class="dim">${v.age}</span>${v.pinned ? ` ${icon('pin', 'sm')}` : ''}${v.sick ? ' <span class="bad">sick</span>' : ''}${v.hungry ? ' <span class="bad">hungry</span>' : ''}</div>
      <div class="sub">${v.roles.join(' · ') || v.job}</div></div>${icon('chev', 'sm chevr')}</div>`).join('');
  return `${rows || '<div class="dim" style="padding:8px 0">No one yet.</div>'}<div class="note">Key people: heads of families, masters of a trade and anyone caught up in events. Pin up to 2 others from their card.</div>`;
}

function familiesHtml(s: UIState, lv: LedgerView) {
  const vil = (id: number | null) => (id == null ? undefined : s.villagers.find((v) => v.id === id));
  const seek = s.housing.seeking;
  const seekBox = seek.length ? `<div class="seek"><div class="row"><b>${plural(seek.length, 'family', 'families')} looking for a home</b></div>
    ${seek.map((x) => { const f = s.families.find((y) => y.id === x.familyId); return `<div class="row">${f ? `<span class="dot" style="background:${f.color}"></span>The ${f.name}s` : 'A family'} <span class="dim">· ${x.why}</span></div>`; }).join('')}
    <button data-act="zone" style="margin-top:6px">${icon('zone')}Mark a housing zone</button></div>` : '';
  const block = (f: FamilyView) => {
    const open = lv.famOpen.has(f.id);
    const head = vil(f.headId);
    const seat = f.seat === 'ruler' ? ` ${icon('crown', 'sm')}` : f.seat === 'council' ? ' <span class="chip">Council</span>' : '';
    const mood = (f.favor >= 10 ? ' · pleased' : f.favor <= -10 ? ' · <span class="bad">resentful</span>' : '') + (f.captive ? ` · ${f.captive.bonded ? '<span class="bad">bonded</span>' : 'captives'} from ${f.captive.from}` : '') + (f.backer ? ` · <span class="bad">${f.backer}'s silver</span>` : '');
    const purse = `${icon('silver', 'g')} ${f.purse}${f.tier === 'poor' ? ' <span class="bad">poor</span>' : f.tier === 'rich' ? ' rich' : ''}`;
    const row = `<div class="lrow tap" data-act="fam" data-v="${f.id}"><span class="dot" style="background:${f.color}"></span>
      <div class="grow"><div><span class="nm">The ${f.name}s</span>${seat}</div><div class="sub">${f.trade}s · ${f.members.length} · ${plural(f.houses.length, 'house')}${mood}${f.feuds.length ? ' · <span class="bad">feud</span>' : ''}</div></div>
      <span class="meta">${purse}</span>${icon(open ? 'chevDown' : 'chev', 'sm chevr')}</div>`;
    if (!open) return `<div class="fam">${row}</div>`;
    const best = f.bestSkill ? vil(f.bestSkill.id) : undefined;
    const rel = [
      f.allies.length ? `Allies: ${f.allies.map((id) => `the ${famName(s, id)}s`).join(', ')}` : '',
      f.feuds.length ? `<span class="bad">Feud with ${f.feuds.map((id) => `the ${famName(s, id)}s`).join(', ')}</span>` : '',
      ...f.owes.map(([id, n]) => `<span class="bad">Owes ${n} ◎ to the ${famName(s, id)}s</span>`),
      ...f.lent.map(([id, n]) => `Lent ${n} ◎ to the ${famName(s, id)}s`),
    ].filter(Boolean);
    const members = f.members.map((id) => vil(id)).filter((v): v is VillagerView => !!v)
      .map((v) => `<div class="mem tap" data-act="ppick" data-v="${v.id}"><span>${f.headId === v.id ? `${icon('star', 'sm')} ` : ''}${v.name}</span><span class="dim">${v.age} · ${v.job}</span></div>`).join('');
    return `<div class="fam open">${row}<div class="famx">
      <div class="row">${head ? `Head: <b>${head.name}</b> · ` : ''}standing ${f.standing}${f.owns ? ` · owns ${plural(f.owns, 'house')}${f.rents ? ` (${f.rents} let)` : ''}` : f.houses.length ? ' · rents' : ''}</div>
      ${f.bestSkill ? `<div class="row dim">Best ${f.bestSkill.trade}: ${f.bestSkill.skill}${best ? ` (${best.name.split(' ')[0]})` : ''}</div>` : ''}
      <div class="row dim">Cares for ${f.ambition}${f.promises.map(([l, left]) => ` · <span class="${left <= 2 ? 'bad' : ''}">promised ${l.split(':')[0]} (${Math.ceil(left / 4)} yr)</span>`).join('')}</div>
      ${f.captive ? `<div class="row">Taken from ${f.captive.from} · loyalty to the town <b>${f.captive.loyalty}</b> of 100 ${f.captive.bonded ? '· <span class="bad">bonded: they work without wages</span>' : '· free folk'}</div>
      <div class="row dim sm">This season: ${f.captive.why.join(' · ')}. Below 40 their men desert in a war with ${f.captive.from}; below 25 they may rise.</div>
      ${f.captive.bonded ? `<div class="row"><button class="ghost sm" data-act="freefam" data-v="${f.id}">Free them from bond</button> <span class="dim">They'll be paid wages; loyalty +10.</span></div>` : ''}` : ''}
      ${f.backer ? `<div class="row bad">${f.backer} is slipping the family silver and stirring it against the leadership.</div>` : ''}
      ${rel.map((r) => `<div class="row">${glyphs(r)}</div>`).join('')}
      <div class="row">${glyphs(familyWealthHtml(f))}</div>
      ${members}</div></div>`;
  };
  return `${seekBox}${s.familyViews.map(block).join('') || '<div class="dim">No families.</div>'}`;
}

function workHtml(s: UIState) {
  const list = s.work.filter((r) => r.shown);
  const n = list.length;
  const rows = list.map((r, i) => {
    const short = r.workers < r.places;
    const count = r.places || r.workers ? `<span class="cnt ${short ? 'bad' : 'dim'}">${r.workers} / ${r.places}</span>` : '<span class="cnt faint">—</span>';
    const keep = r.job === 'builder' || r.job === 'gravedigger' || r.job === 'carter' ? '<span class="jk"></span>'
      : `<button class="jk${r.keep ? ' on' : ''}" data-act="keep" data-v="${r.job}" title="${r.keep ? 'Always keeps one worker at each workplace. Tap to let the list decide.' : 'Tap to always keep one worker here, whatever its place in the list.'}">Keep 1</button>`;
    return `<div class="jrow"><span class="jn">${i + 1}</span>${icon(JOB_ICON[r.job])}<span class="jl">${JOB_LABEL[r.job]}</span>${count}${keep}
      <button data-act="jobup" data-v="${r.job}" ${i === 0 ? 'disabled' : ''} title="Higher">${icon('up', 'sm')}</button><button data-act="jobdown" data-v="${r.job}" ${i === n - 1 ? 'disabled' : ''} title="Lower">${icon('down', 'sm')}</button></div>`;
  }).join('');
  const idle = s.villagers.filter((v) => v.job === 'gardener' && v.age < 64).length;
  return `${rows}<div class="note">A job takes all the workers it wants before the next gets any, except that a job marked <b>Keep 1</b> always has one worker at each of its workplaces first. Workers / places${idle ? ` · ${idle} free, tending gardens` : ''}. A building's own "Wanted" caps its places.</div>`;
}

function lawsHtml(s: UIState, lv: LedgerView) {
  const p = s.policies;
  const year = Math.floor(s.season / 4) + 1;
  const changed = p.changedYear === year;
  const vote = s.gov.type === 'commune' || s.gov.type === 'assembly' ? 'families would vote yes' : 'council would vote yes';
  const group = (key: PolicyKey) => {
    const lockedAt = s.stage.lawsLocked[key];
    if (lockedAt) return `<div class="sec"><h3>${LAW_TITLE[key]}</h3></div><div class="lawlock">${icon('lock', 'sm')}When the settlement is a ${lockedAt.toLowerCase()}</div>`;
    const opts = (Object.entries(LAWS[key]) as [string, { label: string; desc: string }][]).filter(([id]) => id !== 'wealth' || s.stage.tithe || p[key] === id).map(([id, o]) => {
      const cur = p[key] === id, k = `${key}:${id}`, open = lv.lawOpen === k;
      const cost = cur ? null : s.gov.lawCosts[key]?.[id] ?? null;
      const price = cur ? '<span class="cost">in force</span>' : cost == null ? '' : cost === 0 ? '<span class="cost">free</span>' : `<span class="cost${cost > s.gov.influence ? ' short' : ''}">${icon('influence', 'g')} ${cost}</span>`;
      const wi = cur ? null : (s.forecast?.whatIf as Record<string, Record<string, number>> | undefined)?.[key]?.[id];
      const money = wi != null && Math.abs(wi) >= 1 ? `<span class="wi${wi < 0 ? ' neg' : ''}">${wi > 0 ? '+' : '−'}${Math.abs(wi)} ◎/yr</span>` : '';
      const row = `<button class="law${cur ? ' cur' : ''}${open ? ' open' : ''}" data-act="lawx" data-v="${k}"><i class="radio"></i><span class="lbl">${o.label}</span>${money}${price}</button>`;
      if (!open) return row;
      const reacts = cur ? '' : (s.lawReactions[key]?.[id] ?? []).filter(([, d]) => d).map(([fid, d]) => {
        const name = fid === -1 ? 'The commons' : `The ${famName(s, fid)}s`;
        const f = s.families.find((x) => x.id === fid);
        return `<span class="${d > 0 ? '' : 'con'}">${f ? `<span class="dot" style="background:${f.color}"></span>` : icon('unrest', 'sm')}${name} ${d > 0 ? 'welcome it' : 'resent it'}</span>`;
      }).join('');
      const enact = cur ? '' : `<button class="go" data-act="law" data-key="${key}" data-v="${id}" ${changed ? 'disabled' : ''}>${changed ? 'Laws already changed this year' : cost === 0 ? `Enact (the ${vote})` : cost != null ? `Enact for ${cost} influence` : 'Enact'}</button>`;
      return `${row}<div class="lawx">${glyphs(o.desc)}${reacts ? `<div class="reacts">${reacts}</div>` : ''}${enact}</div>`;
    }).join('');
    return `<div class="sec"><h3>${LAW_TITLE[key]}</h3></div>${opts}`;
  };
  const g = s.gov, u = s.unrest;
  const seats = s.council.map((c) => {
    const f = s.families.find((x) => x.id === c.id);
    return f ? `<span class="seat${c.seat === 'ruler' ? ' ruler' : ''}"><span class="dot" style="background:${f.color}"></span>${c.seat === 'ruler' ? `${icon('crown', 'sm')} ` : ''}${f.name}s <span class="faint">${c.standing}</span></span>` : '';
  }).join('');
  const stageName = ['Calm', 'Grumbling', 'Petitioning', 'On the edge of a strike', 'Ready to rise'][u.stage] ?? 'Calm';
  const acts = [
    !s.stage.politics ? '<span class="dim" style="font-size:13px">The families will argue about how the town is ruled once it is a village.</span>' : '',
    u.level > 0 ? `<button data-act="gov" data-v="calm" ${g.influence < g.calmCost ? 'disabled' : ''}>Calm the commons · ${icon('influence', 'g')} ${g.calmCost}</button>` : '',
    s.stage.politics && ['chieftain', 'lord', 'tyrant', 'oligarchy', 'elected', 'theocracy'].includes(g.type) ? `<button data-act="gov" data-v="council" ${g.influence < g.reformCost ? 'disabled' : ''}>Call a council of elders · ${icon('influence', 'g')} ${g.reformCost}</button>` : '',
    s.stage.politics && g.type !== 'assembly' && g.type !== 'tyrant' ? `<button data-act="gov" data-v="assembly" ${g.influence < g.assemblyCost ? 'disabled' : ''}>Call a town assembly · ${icon('influence', 'g')} ${g.assemblyCost}</button>` : '',
  ].join('');
  return `<div class="sec"><h3>${g.label}</h3><span class="faint">since Year ${g.since || 1}</span></div>
    <div class="dim" style="font-size:13.5px">${glyphs(g.desc)}</div>
    <div class="row" style="margin:6px 0">The town's voice: <b>${icon('influence', 'g')} ${g.influence}</b> <span class="dim">influence, earned by a fed, content town and kept promises</span></div>
    ${seats ? `<div class="seats">${seats}</div>` : ''}
    <div class="row">${icon('unrest', 'sm')} The commons: <b class="${u.stage >= 2 ? 'bad' : ''}">${u.strike ? 'On strike' : stageName}</b>${u.why.length ? ` <span class="dim">(${u.why.join(', ')})</span>` : ''}</div>
    <div class="bar${u.stage >= 2 ? ' bad' : ''}"><i style="width:${u.level}%"></i></div>
    <div class="govacts">${acts}</div>
    ${g.pending ? `<div class="note">The assembly is debating <b>${g.pending}</b>; it passes at the end of the season.</div>` : ''}
    ${(['wages', 'prices', 'toll', 'tax', 'relief', 'residence', 'inheritance'] as PolicyKey[]).map(group).join('')}
    <div class="note">Tap a law to see what it does and who would welcome or resent it. ${changed ? 'The laws were changed this year; they can change again next year.' : 'Laws can change once a year.'}</div>`;
}

const SEAS = ['Spring', 'Summer', 'Autumn', 'Winter'];
/** The year ahead: where the treasury will stand at the end of each of the next four seasons, at last year's pace. */
export function yearAhead(s: UIState) {
  const f = s.forecast;
  if (!f) return '';
  const sign = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x))}`;
  const top = Math.max(1, s.treasury, ...f.seasons.map((x) => x.bal));
  const bars = f.seasons.map((x, i) => {
    const h = Math.max(0, x.bal) / top;
    return `<div class="fc${x.bal < 0 ? ' neg' : ''}${x.q === f.lowQ ? ' low' : ''}"><b>${x.bal < 0 ? '−' : ''}${Math.abs(x.bal)}</b><span class="col"><i style="height:${Math.round(h * 100)}%"></i></span><small>${i === 0 ? 'this ' : ''}${SEAS[x.q].toLowerCase()}</small><small class="${x.d < 0 ? 'bad' : ''}">${sign(x.d)}</small></div>`;
  }).join('');
  const verdict = f.low < 0
    ? `<div class="bad">Runs out in ${SEAS[f.lowQ].toLowerCase()} (about −${Math.abs(f.low)} ◎). Change a law below, sell to Eastmere, or mine silver.</div>`
    : `<div class="dim">Lowest point: <b>${f.low} ◎</b> at the end of ${SEAS[f.lowQ].toLowerCase()}. Over the year: <b class="${f.net < 0 ? 'bad' : ''}">${sign(f.net)} ◎</b>.</div>`;
  const wi = f.whatIf, p = s.policies;
  const levers = (['wages', 'prices', 'tax'] as const).flatMap((k) => Object.entries(wi[k] ?? {}).filter(([id, v]) => id !== p[k] && Math.abs(v) >= 1)
    .map(([id, v]) => `<div class="mrow"><span>${(LAWS[k] as Record<string, { label: string }>)[id]?.label ?? id} <small>${LAW_TITLE[k]}</small></span><b class="${v < 0 ? 'bad' : ''}">${sign(v)} ◎ a year</b></div>`)).join('');
  return `<div class="sec"><h3>The year ahead</h3><span class="faint">${f.known < 4 ? 'a guess until a full year has passed' : "at last year's pace"}</span></div>
    <div class="fcrow">${bars}</div>${verdict}
    <div class="dim" style="font-size:12.5px;margin-top:4px">Spring and summer pay everyone, farmers too; autumn and winter sell the harvest. A spring dip is normal: watch the lowest point.</div>
    ${levers ? `<div class="sec"><h3>What the laws would change</h3></div>${levers}<div class="dim" style="font-size:12.5px;margin-top:4px">Silver only. Lower wages and dearer bread leave families poorer (more poor relief, unrest); taxes fall on every household.</div>` : ''}`;
}
function marketBlock(s: UIState) {
  const mk = s.market, L = mk.last;
  if (!mk.built) return '';
  const head = `<div class="sec"><h3>Market day</h3></div>`;
  if (!L) return `${head}<div class="dim">The first market is ${mk.today ? 'today' : `in ${mk.nextIn} day${mk.nextIn === 1 ? '' : 's'}`}. Families will sell to each other; the town keeps ${Math.round(mk.toll * 100)}% as toll.</div>`;
  return `${head}<div class="mrow"><span>Taken at the stalls <small>to the families who sold</small></span><b>${Math.round(L.sales)}</b></div>
    <div class="mrow"><span>Toll to the treasury <small>Market toll law</small></span><b>${Math.round(L.toll)}</b></div>
    ${L.stalls.slice(0, 4).map((x) => `<div class="mrow"><span>${x.name} <small>${x.goods}</small></span><b>${Math.round(x.take)}</b></div>`).join('')}
    ${L.leftoverVeg >= 1 ? `<div class="dim" style="font-size:12.5px">${Math.round(L.leftoverVeg)} vegetables went unsold${L.storeBought >= 0.5 ? `; the store bought them cheap for ${Math.round(L.storeBought)} ◎` : ''}.</div>` : ''}`;
}
function moneyHtml(s: UIState) {
  const m = s.money;
  const sign = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.round(Math.abs(x))}`;
  const trend = m.delta > 0.5 ? `${sign(m.delta)} last season` : m.delta < -0.5 ? `<span class="bad">${sign(m.delta)} last season</span>` : 'unchanged last season';
  const lasts = m.lasts != null ? `<div class="${m.lasts <= 4 ? 'bad' : 'dim'}">At this rate the treasury lasts about <b>${m.lasts}</b> season${m.lasts === 1 ? '' : 's'}.</div>` : '';
  const L = m.last;
  const lines: [string, number | undefined, string][] = [
    ['Wages', L.wages, 'Wages law'], ['Food and firewood sold', (L.food ?? 0) + (L.firewood ?? 0), 'Prices law'], ['Tools sold', L.tools, ''],
    ['Market day', L.market, 'garden veg, stall takings'], ['Taxes', L.tax, 'Taxes law'], ['Poor relief', L.relief, 'Relief law'],
    ['Trade with Eastmere', L.trade, ''], ['Silver mined', L.mined, ''], ['Gifts and feasts', L.gifts, ''],
    ['Rent', L.rent, ''], ['The tavern', L.tavern, 'ale, by the Prices law'], ['Houses sold', L.houses, ''], ['Harvest festival', L.festival, ''],
  ];
  const rows = lines.filter(([, x]) => Math.abs(x ?? 0) >= 0.5)
    .map(([label, x, hint]) => `<div class="mrow"><span>${label}${hint ? ` <small>${hint}</small>` : ''}</span><b class="${(x ?? 0) < 0 ? 'bad' : ''}">${sign(x ?? 0)}</b></div>`).join('');
  const h = m.held;
  const all = Math.max(1, h.poor[1] + h.comfortable[1] + h.rich[1] + Math.max(0, s.treasury));
  const pct = (x: number) => `${Math.round((x / all) * 100)}%`;
  const shares: [string, number, string][] = [
    ['Treasury', Math.max(0, s.treasury), 'var(--bone)'], [`Rich families (${h.rich[0]})`, h.rich[1], 'var(--bone2)'],
    [`Comfortable (${h.comfortable[0]})`, h.comfortable[1], 'var(--bone3)'], [`Poor (${h.poor[0]})`, h.poor[1], 'var(--red)'],
  ];
  return `<div style="display:flex;align-items:baseline;gap:10px;margin-top:8px"><span class="big">${icon('silver', 'g')} ${Math.floor(s.treasury)}</span><span class="dim">${trend}</span></div>
    ${yearAhead(s) || `<div class="dim">Next season's wages ≈ ${Math.round(s.wagesDue)} ◎</div>${lasts}`}
    <div class="sec"><h3>Last season</h3></div>${rows || '<div class="dim">Nothing yet: the books close at the end of the season.</div>'}
    <div class="sec"><h3>Where the silver is</h3></div>
    <div class="mbar">${shares.map(([, x, c]) => `<span style="width:${pct(x)};background:${c}"></span>`).join('')}</div>
    ${shares.map(([l, x, c]) => `<div class="mrow"><span><span class="dot" style="background:${c}"></span>${l}</span><b>${Math.round(x)}</b></div>`).join('')}
    ${marketBlock(s)}
    ${m.imports >= 0.5 ? `<div class="dim" style="margin-top:4px">Families spent ${Math.round(m.imports)} ◎ on goods from away last season: that silver has left town.</div>` : ''}
    <div class="note">You pay wages; families buy food and firewood from the town store. Silver leaks out on goods from away and with families who leave. Only <b>trade with Eastmere</b> and a <b>silver mine</b> bring new silver in.</div>`.replace(/◎/g, icon('silver', 'g'));
}

function eastHtml(s: UIState) {
  const e = s.east, r = e.request;
  let req = '';
  if (r && r.accepted) req = `<div class="seek"><div class="row"><b>Promised: ${r.need} fine bread before winter.</b></div>
    <button data-act="send" class="${s.canSend ? 'go' : ''}" ${s.canSend ? '' : 'disabled'}>${icon('bread')}${s.canSend ? 'Send the bread' : `Need ${r.need} fine or better bread`}</button></div>`;
  else if (e.married) req = `<div class="row dim">${e.married} married into Eastmere.</div>`;
  return `${req}${tradeHtml(s)}`;
}

function chronHtml(s: UIState) {
  const items = [...s.chronicle].reverse().map((c) => `<li class="${c.big ? 'big' : ''}"><small>${c.date}</small>${glyphs(c.text)}</li>`).join('');
  return `<div class="keepcopy"><span class="dim">The town saves itself each season on this phone. Safari can clear it after a long while unplayed: keep a copy in Files or iCloud.</span><span class="btns"><button class="ghost sm" data-act="savefile">Save to file</button><button class="ghost sm" data-act="totitle" title="Saves the town, then opens the title: continue, load, or begin a new town">Title screen</button></span></div><ul class="chron">${items}</ul>`;
}
