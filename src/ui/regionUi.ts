// The Region page of the ledger: a small map of the town and its neighbours, each coloured by how it feels about
// us, and the chosen town's page (its ruler, people, pacts, news) with the envoy controls. Eastmere's page keeps its
// trade sheet and requests. The sim side is src/sim/region.ts.
import type { NeighbourView, TownId, UIState } from '../sim/types';
import { glyphs, icon } from './icons';

const ATT_COL: Record<string, string> = { friendly: '#93d46c', warm: '#c3d46a', cool: '#e9c45a', wary: '#e8955a', hostile: '#ec6a48' };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function mapSvg(s: UIState, sel: TownId) {
  const r = s.region!;
  const roads = r.towns.map((t) => `<path d="M50 50 Q ${(50 + t.x) / 2 + (t.y - 50) * 0.12} ${(50 + t.y) / 2 - (t.x - 50) * 0.12} ${t.x} ${t.y}" class="road"/>`).join('');
  const marks = r.towns.map((t) => {
    const c = ATT_COL[t.attitude] ?? '#ccc', on = t.id === sel;
    const below = t.y < 80;
    return `<g class="town${on ? ' on' : ''}" data-act="rtown" data-v="${t.id}">
      <circle cx="${t.x}" cy="${t.y}" r="9" class="hit"/>
      ${on ? `<circle cx="${t.x}" cy="${t.y}" r="6.2" class="sel"/>` : ''}
      <circle cx="${t.x}" cy="${t.y}" r="4.2" fill="${c}" class="dot"/>
      ${t.plan ? `<text x="${t.x + 4.5}" y="${t.y - 3.5}" class="warn">!</text>` : ''}
      ${t.envoy ? `<circle cx="${(50 + t.x) / 2}" cy="${(50 + t.y) / 2}" r="1.6" class="envoy"/>` : ''}
      <text x="${t.x}" y="${below ? t.y + 10 : t.y - 7}" class="lbl">${t.name}</text></g>`;
  }).join('');
  return `<svg class="regionmap" viewBox="-4 0 108 100" preserveAspectRatio="xMidYMid meet">${roads}${s.region?.siege ? '<circle cx="50" cy="50" r="8" class="besieged"/>' : ''}
    <rect x="46.5" y="46.5" width="7" height="7" class="us"/><text x="50" y="61" class="lbl us">The town</text>${marks}${marchMark(s)}</svg>`;
}

/** An army on the road: a red banner partway along the road (same curve as the road). */
function marchMark(s: UIState) {
  const m = s.region?.march, t = m && s.region!.towns.find((x) => x.id === m.town);
  if (!m || !t) return '';
  const cx = (50 + t.x) / 2 + (t.y - 50) * 0.12, cy = (50 + t.y) / 2 - (t.x - 50) * 0.12, u = 1 - m.frac;
  const x = (1 - u) ** 2 * 50 + 2 * (1 - u) * u * cx + u * u * t.x, y = (1 - u) ** 2 * 50 + 2 * (1 - u) * u * cy + u * u * t.y;
  return `<g class="army"><circle cx="${x}" cy="${y}" r="3.4"/><text x="${x}" y="${y + 1.5}">⚔</text></g>`;
}

function townHtml(s: UIState, t: NeighbourView, who: number | null) {
  const r = s.region!;
  const ruler = `${t.title} ${t.leader.name}, ${t.leader.age} <span class="dim">· ${t.leader.traits.map((x) => x.toLowerCase()).join(', ')}</span>`;
  const heir = t.heir ? `<div class="row dim">Heir: ${t.heir.name}, ${t.heir.age}${t.heir.traits.length ? ` · ${t.heir.traits.map((x) => x.toLowerCase()).join(', ')}` : ''}</div>` : '';
  const pacts = t.pacts.length ? `<div class="pacts">${t.pacts.map((p) => `<span class="chip">${p}</span>`).join('')}</div>` : '';
  const m = s.region!.march;
  const plan = m?.town === t.id ? `<div class="row bad"><b>Their army is on the road: about ${m.men} men, here in ${m.days} day(s).</b></div>` : t.plan ? `<div class="row bad"><b>${t.plan}</b></div>` : '';
  const envoy = t.envoy ? `<div class="row">${icon('east', 'sm')} ${t.envoy}</div>` : '';
  const chosen = r.envoys.find((e) => e.id === who) ?? r.envoys[0];
  const envoys = r.envoys.length
    ? `<div class="row dim">Envoy:</div><div class="envoys">${r.envoys.map((e) => `<button class="ghost sm${e.id === chosen?.id ? ' on' : ''}" data-act="rwho" data-v="${e.id}">${e.name}${e.traits.length ? ` <span class="dim">${e.traits.join(', ').toLowerCase()}</span>` : ''}</button>`).join('')}</div>`
    : '<div class="row dim">Nobody free to go as envoy.</div>';
  const aims = t.aims.map((a) => `<button class="aim" data-act="envoy" data-v="${a.aim}" ${a.ok && chosen ? '' : 'disabled'}><span>${glyphs(a.label)}</span><small>${a.ok ? (a.odds ? cap(a.odds) : 'Warms them') : a.why}</small></button>`).join('');
  const news = t.news.length ? `<div class="news">${t.news.map((n) => `<div>${glyphs(n)}</div>`).join('')}</div>` : '';
  return `<div class="rtown">
    <div class="rhead"><h3>${t.name}</h3><span class="dim">${t.dir} · ${t.days} day${t.days > 1 ? 's' : ''} on the road</span></div>
    <div class="row">${cap(t.attitude)} <span class="dim">(${t.opinion} of 100)</span></div>
    <div class="bar"><i style="width:${t.opinion}%;background:${ATT_COL[t.attitude]}"></i></div>
    ${t.why.length ? `<div class="why">${t.why.slice(0, 5).map(([d, w]) => `<span class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '+' : ''}${d} ${w}</span>`).join('')}</div>` : ''}
    ${plan}${pacts}
    <div class="row">${ruler}</div>${heir}
    <div class="row dim">${t.gov} · families ${t.families.join(', ')}</div>
    <div class="row">${t.pop} people <span class="dim">· can field about ${t.soldiers} (our levy: ${r.levy}) · ${t.food} · ${t.mood}</span></div>
    ${envoy}
    <div class="sect">Send an envoy</div>${envoys}<div class="aims">${aims}</div>
    <div class="sect">War</div><div class="aims"><button class="aim war" data-act="declare" data-v="${t.id}" ${t.war ? 'disabled' : ''}><span>March on ${t.name}</span><small>${t.war ?? `About ${t.soldiers} would meet our levy of ${r.levy}. Other towns think worse of an attacker.`}</small></button></div>
    ${news ? `<div class="sect">News</div>${news}` : ''}
  </div>`;
}

function siegeHtml(s: UIState) {
  const g = s.region!.siege;
  if (!g) return '';
  const n = s.region!.towns.find((x) => x.id === g.town)!;
  const works = [g.ram ? 'a ram' : '', g.ladders ? `${g.ladders} set${g.ladders === 1 ? '' : 's'} of ladders` : ''].filter(Boolean).join(' and ');
  return `<div class="siege"><b>${n.name} besieges the town</b> <span class="dim">· day ${g.day} · about ${g.men} men camped outside the walls${works ? ` · they have built ${works}` : ''}</span>
    <p class="dim">They burn what lies outside the walls and wait for hunger to open the gates. When their own food runs low they storm the walls, or go home.</p>
    <div class="btns"><button data-act="war" data-v="sally">Sally out and fight</button><button data-act="war" data-v="pay" ${g.canPay ? '' : 'disabled'}>Pay them off (${g.ask} ◎)</button></div></div>`;
}

/** Rebuild the palisade in stone: what it takes, and whether the town has it. */
export function stoneBtn(s: UIState, need: number) {
  const have = Math.floor(s.stock.stone ?? 0);
  return `<button class="ghost sm" data-act="stonewall" ${have >= need ? '' : 'disabled'}>Rebuild in stone · ${need} stone</button> <span class="dim">${have >= need ? 'Far harder to storm; rams and ladders do less.' : `The town has ${have}. A quarry cuts stone.`}</span>`;
}

function defenceHtml(s: UIState) {
  const w = s.region!.walls;
  const line = !w ? 'No palisade. A ring of stakes round the houses makes the town fight at its walls, and lets it sit out a siege.'
    : w.built < 1 ? `Palisade going up: ${Math.round(w.built * 100)}% of ${w.length} m.`
    : `${w.stone != null && w.stone >= 1 ? 'Stone walls' : 'Palisade'}: ${w.length} m, ${w.gates} gate${w.gates === 1 ? '' : 's'}, ${Math.round(w.share * 100)}% of houses inside${w.walled ? '' : ' <span class="bad">(too many outside to count as walled)</span>'}.${w.stone != null && w.stone < 1 ? ` Rebuilding in stone: ${Math.round(w.stone * 100)}%.` : ''}`;
  const btn = !w ? '<button class="ghost sm" data-act="build" data-v="palisade">Raise a palisade</button>' : w.built >= 1 && w.outside > 0 ? `<button class="ghost sm" data-act="build" data-v="palisade">Extend it round ${w.outside} house${w.outside === 1 ? '' : 's'}</button>`
    : w.built >= 1 && w.stone == null && !s.stage.locked.quarry ? stoneBtn(s, w.stoneNeed) : '';
  return `<div class="sect">The town's defences</div><div class="row">${line}</div>${btn ? `<div class="row">${btn}</div>` : ''}`;
}

export function regionHtml(s: UIState, sel: TownId, who: number | null, eastExtra: () => string) {
  if (!s.region) return '<p class="dim">The road leads on to other towns.</p>';
  const t = s.region.towns.find((x) => x.id === sel) ?? s.region.towns[0];
  return `${siegeHtml(s)}${mapSvg(s, t.id)}${townHtml(s, t, who)}${defenceHtml(s)}${t.id === 'eastmere' ? `<div class="sect">Trade and requests</div>${eastExtra()}` : ''}`;
}
