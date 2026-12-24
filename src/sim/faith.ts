// Faith and festivals: shrines and the chapel (a priest), the festival green and the harvest festival whose tradition
// grows each year it is kept. Theocracy (the priest's family rules) is offered from here. GAME_DESIGN 11.11.4, 11A.3.
import type { Sim } from './sim';
import type { Building, Villager } from './types';
import { gainInfluence, changeGov, govType } from './gov';
import { DAY_SECS } from './data';

/** A shrine blesses houses within this distance. */
export const SHRINE_RADIUS = 24;
/** Festival costs and effects. */
export const FEST = {
  grand: { wheat: 1, silver: 10, fair: 1, mood: 8, unrest: 15, influence: 4 },
  modest: { wheat: 0.5, silver: 0, fair: 0.5, mood: 4, unrest: 8, influence: 2 },
};
/** Wheat a head that must stay in store after the festival (for the year's bread). */
const KEEP_WHEAT = 4;
/** Share of the fair's takings that goes to the treasury as stall fees. */
const FAIR_FEES = 0.3;
/** The festival lifts spirits for this many seasons, fading. */
const FEST_SEASONS = 4;
/** Each year the festival is kept adds this much to its effects, up to double. */
const TRADITION_STEP = 0.1, TRADITION_MAX = 2;

const built = (sim: Sim, k: string) => sim.s.buildings.filter((b) => b.kind === k && b.built >= 1);
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const r1 = (n: number) => Math.round(n * 10) / 10;
export const devout = (v: Villager) => v.traits.includes('Devout');

/** The priest at work in a chapel (not sick), if any. */
export function priestOf(sim: Sim): Villager | undefined {
  const chapels = new Set(built(sim, 'chapel').map((b) => b.id));
  return sim.present().find((v) => v.job === 'priest' && v.jobB != null && chapels.has(v.jobB) && v.sick <= 0);
}

/** Does a house have a shrine nearby? */
function nearShrine(sim: Sim, home: Building | undefined) {
  return !!home && built(sim, 'shrine').some((b) => dist(b, home) <= SHRINE_RADIUS);
}

/** Mood from faith and festivals. */
export function faithMood(sim: Sim, v: Villager): number {
  const s = sim.s;
  const home = sim.bById(v.homeId);
  const priest = !!priestOf(sim);
  const shrine = nearShrine(sim, home ?? undefined);
  let m = 0;
  if (priest) m += devout(v) ? 6 : 3;
  else if (shrine) m += devout(v) ? 4 : 2;
  else if (devout(v)) m -= 4; // nowhere to pray
  // Theocracy: the devout are glad, the families with no devout adult are looked at sideways.
  if (govType(sim) === 'theocracy') {
    if (devout(v)) m += 3;
    else if (!sim.present().some((o) => o.familyId === v.familyId && o.age >= 16 && devout(o))) m -= 3;
  }
  const f = s.festival;
  if (f && f.mood > 0) m += f.mood;
  return m;
}

/** Priest work: services in the chapel, or visiting houses. */
export function planPriest(sim: Sim, v: Villager, b: Building | undefined): boolean {
  if (v.job !== 'priest' || !b || b.kind !== 'chapel' || b.built < 1) return false;
  const day = Math.floor(sim.s.t / 60) % 3;
  if (day === 0) {
    v.plan = [sim.walkB(b), { t: 'work', b: b.id, secs: 20, op: 'pray' }];
    b.status = 'Holding a service';
  } else if (day === 1) {
    const houses = sim.s.buildings.filter((h) => h.kind === 'house' && h.built >= 1);
    const h = houses[Math.floor(sim.rand() * houses.length)];
    v.plan = h ? [sim.walkB(h), { t: 'wait', secs: 6 }, sim.walkB(b), { t: 'work', b: b.id, secs: 8, op: 'pray' }] : [sim.walkB(b), { t: 'work', b: b.id, secs: 10, op: 'pray' }];
    b.status = h ? 'Visiting the faithful' : 'At prayer';
  } else {
    // The chapel garden: vegetables for the town, like any garden work.
    const a = sim.rand() * Math.PI * 2, r = 5 + sim.rand() * 3;
    v.plan = [sim.walkTo(b.x + Math.cos(a) * r, b.z + Math.sin(a) * r), { t: 'work', b: b.id, secs: 6, op: 'garden' }];
    b.status = 'Tending the chapel garden';
  }
  return true;
}

export function faithNewGame(sim: Sim) {
  sim.s.festival = { tradition: 0, mood: 0, kept: 0 };
}

/** End of each season: the festival's glow fades; a priest's town takes pride; autumn brings the harvest festival. */
export function faithSeason(sim: Sim) {
  const s = sim.s;
  s.festival ??= { tradition: 0, mood: 0, kept: 0 };
  const f = s.festival;
  f.mood = r1(Math.max(0, f.mood - f.mood / FEST_SEASONS - 0.5));
  const priest = priestOf(sim);
  if (priest) {
    gainInfluence(sim, 1); // pride in the chapel
    offerings(sim, priest);
  }
  // End of autumn: the harvest is in; time for the festival (card), if the town has a green.
  if (s.season % 4 === 2 && built(sim, 'green').length && !s.cards.some((c) => c.id === 'festival')) festivalCard(sim);
}

/** Offering a head each season (the devout give double); the priest lives on these, not on the treasury. */
const OFFERING = 0.3;
function offerings(sim: Sim, priest: Villager) {
  const s = sim.s;
  const pf = s.families.find((f) => f.id === priest.familyId);
  if (!pf) return;
  let total = 0;
  for (const f of s.families) {
    if (f === pf) continue;
    const ms = sim.present().filter((v) => v.familyId === f.id);
    const give = r1(Math.min(Math.max(0, f.purse), ms.reduce((a, v) => a + (v.age < 16 ? 0 : devout(v) ? 2 : 1), 0) * OFFERING));
    if (give <= 0) continue;
    f.purse = r1(f.purse - give); f.spent = r1(f.spent + give);
    total += give;
  }
  pf.purse = r1(pf.purse + total); pf.earned = r1(pf.earned + total);
}

function festivalCard(sim: Sim) {
  const s = sim.s;
  const f = s.festival!;
  const n = sim.present().length;
  const mult = tradition(sim);
  const opt = (k: 'grand' | 'modest') => `${Math.ceil(FEST[k].wheat * n)} wheat${FEST[k].silver ? `, ${FEST[k].silver} ◎ from the treasury` : ''}; visitors spend at the fair`;
  const years = f.kept;
  s.cards.push({
    id: 'festival', kind: 'decision', title: 'The harvest festival',
    body: `<p>The harvest is in, and the town looks to the green.${years ? ` The festival has been kept <b>${years} year${years > 1 ? 's' : ''}</b> running; the longer it runs, the more it means to people (×${mult.toFixed(1)}).` : ' This would be the first.'}${priestOf(sim) ? ' The priest will bless it.' : ''}</p>${years >= 3 ? '<p>Skipping it now would <b>break the tradition</b>.</p>' : ''}`,
    options: [
      { id: 'grand', label: 'A grand festival', hint: `${opt('grand')}. Spirits lift, the commons calm, the town takes pride.` },
      { id: 'modest', label: 'A modest festival', hint: `${opt('modest')}. Half the effect; still keeps the tradition.` },
      { id: 'skip', label: 'Not this year', hint: years >= 3 ? 'Costs nothing, but the tradition is broken: people are upset.' : 'Costs nothing.' },
    ],
  });
}

/** How much the tradition multiplies the festival's effects. */
export function tradition(sim: Sim) {
  return Math.min(TRADITION_MAX, 1 + (sim.s.festival?.kept ?? 0) * TRADITION_STEP);
}

/** Handles the festival card; returns false if it isn't ours. */
export function decideFaith(sim: Sim, id: string, option: string): boolean {
  if (id !== 'festival') return false;
  const s = sim.s;
  const f = (s.festival ??= { tradition: 0, mood: 0, kept: 0 });
  const afford = (k: 'grand' | 'modest') => {
    const n = sim.present().length;
    return s.stock.wheat - Math.ceil(FEST[k].wheat * n) >= KEEP_WHEAT * n && s.treasury >= FEST[k].silver;
  };
  if (option === 'grand' && !afford('grand')) { if (afford('modest')) sim.log('The town can\'t afford a grand festival; it holds a modest one.'); option = 'modest'; }
  if (option === 'modest' && !afford('modest')) {
    sim.log('The larder and the treasury are too bare for a festival this year. People understand: the tradition waits.');
    return true;
  }
  if (option === 'grand' || option === 'modest') {
    const c = FEST[option];
    const n = sim.present().length;
    const wheat = Math.ceil(c.wheat * n);
    s.stock.wheat -= wheat; // baked, brewed and eaten on the green
    // The fair: visitors from Eastmere and the farms around spend silver at the stalls.
    // A share goes to the treasury as stall fees, the rest to the families who sell.
    const visitors = r1(n * c.fair * tradition(sim));
    const fees = r1(visitors * FAIR_FEES);
    const ppl = sim.present();
    for (const fam of s.families) {
      const ms = ppl.filter((v) => v.familyId === fam.id).length;
      if (!ms) continue;
      const got = r1((visitors - fees) * ms / Math.max(1, ppl.length));
      fam.purse = r1(fam.purse + got); fam.earned = r1(fam.earned + got);
    }
    s.treasury = r1(s.treasury - c.silver + fees);
    s.ledger.festival = r1((s.ledger.festival ?? 0) - c.silver + fees);
    const mult = tradition(sim) * (priestOf(sim) ? 1.25 : 1) * (govType(sim) === 'theocracy' ? 1.25 : 1);
    f.mood = r1(Math.max(f.mood, c.mood * mult));
    if (s.unrest) s.unrest.level = Math.max(0, s.unrest.level - c.unrest * mult);
    gainInfluence(sim, c.influence * mult);
    f.kept++;
    f.tradition = Math.max(f.tradition, f.kept);
    const which = option === 'grand' ? 'a grand harvest festival' : 'a modest harvest festival';
    const ord = f.kept === 1 ? 'for the first time' : `for the ${ordinal(f.kept)} year running`;
    sim.log(`The town holds ${which} on the green ${ord}${priestOf(sim) ? ', blessed by the priest' : ''}.`, f.kept === 1 || f.kept % 5 === 0);
    { const g = built(sim, 'green')[0]; if (g) sim.moment({ b: g.id }, option === 'grand' ? 'A grand harvest festival!' : 'Harvest festival', 'star', 'joy'); }
    // Everyone (but a trader on the road) drops what they're doing and goes to the green for a day and a half.
    f.until = s.t + DAY_SECS * (option === 'grand' ? 2 : 1.5);
    for (const v of sim.present()) if (v.job !== 'trader' && v.job !== 'envoy' && !v.away && !v.inside && v.plan[0]?.t !== 'depart') { v.plan = []; v.path = []; v.pathI = 0; v.stepT = 0; }
  } else {
    if (f.kept >= 3) {
      for (const v of sim.present()) v.mood = Math.max(0, v.mood - 6);
      if (s.unrest) s.unrest.level = Math.min(100, s.unrest.level + 8);
      gainInfluence(sim, -4);
      sim.log(`No harvest festival this year. After ${f.kept} years, the tradition is broken, and people are bitter.`, true);
    } else sim.log('No harvest festival this year.');
    f.kept = 0;
  }
  return true;
}

function ordinal(n: number) {
  const w = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
  if (n < w.length) return w[n];
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s}`;
}

/** Spring: can the priest's family offer to lead? A staffed chapel, a devout priest's family, and a town in need of comfort. */
export function theocracyOffer(sim: Sim): { familyId: number; priest: Villager } | null {
  const s = sim.s;
  const t = govType(sim);
  if (!['chieftain', 'council', 'elected', 'guild', 'oligarchy'].includes(t)) return null;
  const priest = priestOf(sim);
  if (!priest) return null;
  const devoutShare = sim.present().filter((v) => v.age >= 16 && devout(v)).length / Math.max(1, sim.present().filter((v) => v.age >= 16).length);
  const troubled = (s.unrest?.level ?? 0) >= 40 || sim.present().some((v) => v.hungry > 0) || (s.festival?.kept ?? 0) >= 5;
  if (!troubled || (devoutShare < 0.2 && !devout(priest))) return null;
  return { familyId: priest.familyId, priest };
}

/** Under a theocracy, the ruling family is the priest's; with no priest, the elders take over. */
export function theocracyRuler(sim: Sim) {
  const s = sim.s;
  const priest = priestOf(sim) ?? sim.present().find((v) => v.job === 'priest');
  if (!priest) { changeGov(sim, 'council', 'With no priest in the chapel, the elders take charge.'); return; }
  if (s.power?.rulerId !== priest.familyId) {
    const old = s.power?.rulerId;
    s.power = { rulerId: priest.familyId, since: sim.year };
    if (old != null) sim.log(`The new priest, ${sim.fullName(priest)}, now leads the town.`, true);
  }
}
