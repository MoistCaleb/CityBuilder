// UI lines for services. (Owned by the services work.)
import { stoneBtn } from './regionUi';
import { graveCapacity, graveDates, HEALER_RADIUS, isNotableGrave, WELL_RADIUS } from '../sim/services';
import type { Building, UIState } from '../sim/types';

const SHOW_GRAVES = 12;
const dist = (a: Building, b: Building) => Math.hypot(a.x - b.x, a.z - b.z);

/** Extra rows for a service building's (or a house's water) info card (HTML strings, one per row). */
export function serviceBuildingLines(b: Building, s: UIState): string[] {
  const lines: string[] = [];
  switch (b.kind) {
    case 'house':
      if (b.water === undefined) break;
      lines.push(b.water ? 'Water: from the well' : '<span class="bad">No well nearby</span> <span class="dim">— they drink from the stream</span>');
      break;
    case 'well': {
      if (b.built < 1) break;
      const houses = s.buildings.filter((h) => h.kind === 'house' && dist(h, b) <= WELL_RADIUS);
      lines.push(`Waters ${houses.length} house${houses.length === 1 ? '' : 's'} <span class="dim">(within ${WELL_RADIUS} m)</span>`);
      break;
    }
    case 'cemetery': {
      const graves = b.graves ?? [];
      const cap = graveCapacity(b);
      lines.push(`Graves: <b>${graves.length}</b> / ${cap}${graves.length >= cap ? ' <span class="bad">— full</span>' : ''}`);
      for (const g of [...graves].reverse().slice(0, SHOW_GRAVES)) {
        const name = isNotableGrave(g) ? `<b>† ${g.name}</b>` : g.name;
        lines.push(`${name}, <span class="dim">${graveDates(g)}${g.note ? ` · ${g.note}` : ''}</span>`);
      }
      if (graves.length > SHOW_GRAVES) lines.push(`<span class="dim">…and ${graves.length - SHOW_GRAVES} older graves</span>`);
      break;
    }
    case 'shrine': {
      if (b.built < 1) break;
      const houses = s.buildings.filter((h) => h.kind === 'house' && dist(h, b) <= 24);
      lines.push(`Blesses ${houses.length} house${houses.length === 1 ? '' : 's'} <span class="dim">(within 24 m)</span>`);
      break;
    }
    case 'chapel': {
      if (b.built < 1) break;
      lines.push(s.faith.priest ? `Priest: ${s.faith.priest}` : '<span class="bad">No priest</span> <span class="dim">— put Priest higher in the Work list</span>');
      lines.push(`<span class="dim">${s.faith.devout} devout ${s.faith.devout === 1 ? 'soul' : 'souls'} in town; the whole town is comforted while a priest serves</span>`);
      break;
    }
    case 'palisade': {
      const w = s.region?.walls;
      if (!w) break;
      lines.push(b.built < 1 ? `Going up: <b>${Math.round(b.built * 100)}%</b> of ${w.length} m <span class="dim">· the builders raise it all round</span>` : `${w.length} m of ${w.stone != null && w.stone >= 1 ? 'stone wall' : 'stakes'}, ${w.gates} gate${w.gates === 1 ? '' : 's'} <span class="dim">(gates follow the paths)</span>`);
      if (w.stone != null && w.stone < 1) lines.push(`Rebuilding in stone: <b>${Math.round(w.stone * 100)}%</b> <span class="dim">· the stakes stand until it's done</span>`);
      lines.push(`${Math.round(w.share * 100)}% of houses inside${w.outside ? ` · <span class="${w.walled ? 'dim' : 'bad'}">${w.outside} outside</span>` : ''}`);
      lines.push(w.walled ? '<span class="dim">The town counts as walled: attackers must storm the palisade or lay siege, and raiders take less.</span>' : `<span class="dim">Counts as walled when finished with three houses in four inside.</span>`);
      if (b.built >= 1 && w.outside) lines.push(`<button class="ghost sm" data-act="build" data-v="palisade">Extend it round the new houses</button>`);
      else if (b.built >= 1 && w.stone == null && !s.stage.locked.quarry) lines.push(stoneBtn(s, w.stoneNeed));
      break;
    }
    case 'barracks': {
      if (b.built < 1) break;
      const men = s.villagers.filter((v) => (s.workers[b.id] ?? []).includes(v.id));
      lines.push(men.length ? `Men-at-arms: ${men.map((v) => v.name.split(' ')[0]).join(', ')}` : '<span class="bad">No soldiers</span> <span class="dim">— put Soldiers higher in the Work list (men 18–45)</span>');
      lines.push('<span class="dim">Paid a wage from the treasury. They drill all day (seasoned in a season, hardened in two), take turns guarding the gates, and fight as one unit, first into the line.</span>');
      break;
    }
    case 'drillyard': {
      if (b.built < 1 || !s.drill) break;
      const d = s.drill;
      lines.push(`${d.men} men of fighting age · drill <b>${d.avg}</b>/100 <span class="dim">(veterans count 60)</span>`);
      lines.push(`${d.archers} can stand with the archers <span class="dim">(drill 40+)</span>`);
      lines.push(`Next drill: <b>${d.next}</b> <span class="dim">· late afternoon on two days a season; it fades a little each season</span>`);
      lines.push(`<span class="dim">In war: drill 40+ makes a unit seasoned (●●○), 80+ hardened (●●●)</span>`);
      break;
    }
    case 'tavern': {
      if (b.built < 1) break;
      const t = s.tavern, keeper = s.villagers.find((v) => (s.workers[b.id] ?? []).includes(v.id));
      lines.push(keeper ? `Taverner: ${keeper.name.split(' ')[0]}` : '<span class="bad">Closed: no taverner</span> <span class="dim">— put Taverner higher in the Work list</span>');
      lines.push(t.ale ? `Ale in store: <b>${t.ale}</b> <span class="dim">· a cup ${t.price} ◎, paid by the drinker's family</span>` : '<span class="bad">No ale</span> <span class="dim">— build a brewhouse, or brewing families brew a little at home</span>');
      lines.push(`Cups poured this season: <b>${t.now}</b>${t.last ? ` <span class="dim">· last season ${t.last.served} (${Math.round(t.last.takings)} ◎), ${t.last.regulars} regulars</span>` : ''}`);
      lines.push(`<span class="dim">${t.talk}</span>`);
      break;
    }
    case 'brewhouse': {
      if (b.built < 1) break;
      lines.push(`Wheat ${b.inp.wheat} → ale <span class="dim">(4 wheat brews 6 ale)</span> · <b>${s.tavern.ale}</b> ale in store`);
      lines.push(`<span class="dim">Leaves ${s.tavern.keep} wheat in store for bread (4 a head); stops at 40 ale</span>`);
      break;
    }
    case 'market': {
      if (b.built < 1) break;
      const m = s.market, L = m.last;
      lines.push(m.today ? `<b>Market day today</b>${b.traders ? ` <span class="dim">· ${b.traders} trader${b.traders > 1 ? 's' : ''} from Eastmere</span>` : ''} <span class="dim">— the stalls are up till dusk</span>` : `Next market day in <b>${m.nextIn}</b> day${m.nextIn === 1 ? '' : 's'} <span class="dim">(the last day of each season)</span>`);
      if (m.ready.length) lines.push(`Ready to sell: ${m.ready.map((r) => `<b>${r.name}</b> <span class="dim">${r.goods}</span>`).join(' · ')}`);
      else lines.push('<span class="dim">Nobody has anything to sell yet: gardens, fine bread, good tools and home wares fill the stalls</span>');
      if (s.east.opinion < 15) lines.push('<span class="dim">Eastmere\'s traders stay away: they think too little of the town (opinion under 15)</span>');
      if (L) {
        lines.push(`Last market: <b>${Math.round(L.sales)} ◎</b> taken at ${L.stalls.length} stall${L.stalls.length === 1 ? '' : 's'}; toll <b>${Math.round(L.toll)} ◎</b> <span class="dim">(${Math.round(m.toll * 100)}% by law)</span>`);
        if (L.stalls.length) lines.push(`<span class="dim">${L.stalls.slice(0, 3).map((x) => `${x.name}s ${Math.round(x.take)} ◎`).join(' · ')}</span>`);
        if (L.traders) lines.push(`Eastmere traders came (${L.traders}): bought <b>${Math.round(L.tradersBought ?? 0)} ◎</b> of goods with silver from outside`);
        if (L.waresOffered >= 1) lines.push(`Home wares: ${Math.round(L.waresSold)} of ${Math.round(L.waresOffered)} sold at ${L.waresPrice.toFixed(1)} ◎ <span class="dim">${L.waresPrice >= 1.6 ? '— dear: room for more stalls' : L.waresPrice <= 0.6 ? '— cheap: more on offer than families will buy' : ''}</span>`);
      }
      break;
    }
    case 'green': {
      if (b.built < 1) break;
      lines.push(s.faith.festivalYears ? `Harvest festival kept <b>${s.faith.festivalYears}</b> year${s.faith.festivalYears > 1 ? 's' : ''} running` : 'No harvest festival kept yet <span class="dim">— asked when the harvest is in</span>');
      if (s.faith.festivalMood > 0) lines.push(`Festival spirits: <b>+${s.faith.festivalMood}</b> mood, fading`);
      break;
    }
    case 'healer': {
      if (b.built < 1) break;
      const byId = new Map(s.buildings.map((h) => [h.id, h]));
      const inReach = s.villagers.filter((v) => { const h = byId.get(v.homeId); return h && dist(h, b) <= HEALER_RADIUS; });
      const sick = inReach.filter((v) => v.sick);
      const healer = s.villagers.find((v) => (s.workers[b.id] ?? []).includes(v.id));
      lines.push(healer ? `Healer: ${healer.name.split(' ')[0]} <span class="dim">(healing ${healer.skills.healing})</span>` : '<span class="bad">No healer</span>');
      lines.push(`Patients in reach: <b>${sick.length}</b> sick <span class="dim">of ${inReach.length} people within ${HEALER_RADIUS} m</span>`);
      if (sick.length) lines.push(`<span class="dim">${sick.map((v) => v.name.split(' ')[0]).join(', ')}</span>`);
      break;
    }
  }
  return lines;
}
