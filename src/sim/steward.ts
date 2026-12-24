// The steward: what's happening and what to do. Each update, the town's most pressing problems in plain words,
// each with where to fix it, and one aim at a time to work toward. Computed in the worker, shown in the side panel.
import type { Sim } from './sim';
import type { Kind, StewardAct, StewardAim, StewardIssue, WorkRow } from './types';
import { EAT, LIFE, WINTER_WOOD_PER_HOUSE } from './data';
import { wagesDue } from './economy';
import { priestOf } from './faith';

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const JOB_NAME: Record<string, string> = {
  priest: 'Priest', healer: 'Healer', baker: 'Bakers', miller: 'Millers', farmer: 'Farmers', woodcutter: 'Woodcutters', builder: 'Builders',
  gravedigger: 'Gravedigger', smith: 'Smiths', smelter: 'Smelters', burner: 'Charcoal burners', digger: 'Ore diggers', miner: 'Silver miners',
};

/** Food the town eats in a season. */
function seasonNeed(sim: Sim) {
  return sim.present().reduce((n, v) => n + (v.age < LIFE.adult ? EAT.child : EAT.adult), 0);
}

export function stewardIssues(sim: Sim, rows: WorkRow[]): StewardIssue[] {
  const s = sim.s, st = s.stock;
  const people = sim.present();
  const out: StewardIssue[] = [];
  const add = (level: StewardIssue['level'], id: string, text: string, why: string, act?: StewardAct) => out.push({ id, level, text, why, act });
  const built = (k: Kind) => s.buildings.filter((b) => b.kind === k && b.built >= 1);
  const season = s.season % 4;
  const need = seasonNeed(sim);
  const bread = st.bread[0] + st.bread[1] + st.bread[2];
  const food = bread + st.veg + st.flour * 2; // flour is bread within days (5 flour bakes 10)
  const row = (job: string) => rows.find((r) => r.job === job);

  // --- Food: the first thing that kills a town.
  const hungry = people.filter((v) => v.hungry > 0).length;
  const flourLow = st.flour < 10, wheatLow = st.wheat < 20;
  let foodWhy = '', foodAct: StewardAct | undefined;
  const bakers = row('baker'), millers = row('miller');
  if (flourLow && !wheatLow && millers && millers.workers < Math.max(1, millers.places)) { foodWhy = 'There is wheat but no flour: the mill needs millers. Move Millers up the Work list.'; foodAct = { kind: 'tab', tab: 'work' }; }
  else if (flourLow && !wheatLow && !built('mill').length) { foodWhy = 'Wheat is ground by hand, far too slowly. Build a mill.'; foodAct = { kind: 'build', what: 'mill' }; }
  else if (wheatLow && season !== 2) { foodWhy = 'The wheat is nearly gone and the harvest is in autumn. Buy wheat or bread from Eastmere, or plant more fields.'; foodAct = { kind: 'trade' }; }
  else if (bakers && bakers.workers < bakers.places) { foodWhy = 'The bakehouse is short of bakers. Move Bakers up the Work list.'; foodAct = { kind: 'tab', tab: 'work' }; }
  else if (!flourLow && built('bakehouse').length < Math.ceil(people.length / 20)) { foodWhy = 'There is flour, but not enough ovens for this many mouths. Build another bakehouse.'; foodAct = { kind: 'build', what: 'bakehouse' }; }
  else if (s.policies.relief === 'no' && hungry) { foodWhy = 'There is food, but poor families can\'t pay for it. Poor relief or cheaper prices would feed them.'; foodAct = { kind: 'tab', tab: 'laws' }; }
  else { foodWhy = 'Plant more fields in spring and keep the mill and ovens staffed.'; foodAct = { kind: 'build', what: 'field' }; }
  if (hungry) add('bad', 'hunger', `${hungry} ${hungry === 1 ? 'person is' : 'people are'} going hungry`, foodWhy, foodAct);
  else if (food < need * 0.6) add('bad', 'food', 'Food will run short this season', `Bread, flour and vegetables for about ${Math.floor(food)} meals; the town eats about ${Math.round(need)} a season. ${foodWhy}`, foodAct);

  // --- Firewood before winter.
  const homes = new Set(people.map((v) => v.homeId)).size;
  const woodNeed = homes * WINTER_WOOD_PER_HOUSE + 10;
  if ((season === 1 || season === 2) && st.wood < woodNeed) {
    const wc = row('woodcutter');
    add(season === 2 ? 'bad' : 'warn', 'wood', 'Not enough firewood for winter',
      `Winter burns about ${woodNeed} wood; you have ${Math.floor(st.wood)}. ${wc && wc.workers < wc.places ? 'Move Woodcutters up the Work list.' : 'Build another woodcutter\'s camp.'}`,
      wc && wc.workers < wc.places ? { kind: 'tab', tab: 'work' } : { kind: 'build', what: 'woodcutter' });
  } else if (season === 3 && st.wood < homes * 3) add('bad', 'cold', 'The woodpiles are nearly empty', 'Houses without firewood freeze: people fall sick. Put Woodcutters at the top of the Work list.', { kind: 'tab', tab: 'work' });

  // --- Money.
  const bill = wagesDue(sim);
  const delta = typeof s.flags.lastDelta === 'number' ? s.flags.lastDelta : 0;
  if (s.unpaid > 0) add('bad', 'unpaid', 'Wages are going unpaid', 'Unpaid workers strike and families leave. Raise taxes or prices, sell goods to Eastmere, or lower wages.', { kind: 'tab', tab: 'money' });
  else if (s.treasury < bill) add('bad', 'broke', 'The treasury can\'t cover next season\'s wages', `◎ ${Math.floor(s.treasury)} against about ${Math.round(bill)} in wages.`, { kind: 'tab', tab: 'money' });
  else if (delta < -0.5 && s.treasury / -delta <= 6) add('warn', 'drain', `The treasury runs dry in about ${Math.max(1, Math.floor(s.treasury / -delta))} seasons`, `It lost ${Math.round(-delta)} ◎ last season. Sell surplus to Eastmere, mine silver, or change taxes, prices or wages.`, { kind: 'tab', tab: 'money' });

  // --- The commons.
  const u = s.unrest;
  if (u && u.stage >= 2) add(u.stage >= 3 ? 'bad' : 'warn', 'unrest', `The commons are ${['', '', 'petitioning', 'close to striking', 'ready to rise'][u.stage]}`, `Their grievances: ${u.why.slice(0, 3).join(', ')}.`, { kind: 'tab', tab: 'laws' });

  // --- Promises with time running out.
  for (const a of s.asks ?? []) {
    const left = a.until - s.season;
    if (left > 2) continue;
    const f = s.families.find((x) => x.id === a.familyId);
    const act: StewardAct | undefined = a.kind === 'build' ? { kind: 'build', what: a.target as Kind } : a.kind === 'well' ? { kind: 'build', what: 'well' }
      : a.kind === 'house' ? { kind: 'build', what: 'house' } : a.kind === 'law' ? { kind: 'tab', tab: 'laws' } : undefined;
    add('warn', `ask-${a.id}`, `You promised the ${f ? plural(f.name) : 'family'} ${a.label}`, `${left <= 0 ? 'Due now' : `${left} season${left > 1 ? 's' : ''} left`}. A broken promise costs their favor and your influence.`, act);
  }
  // Eastmere's request.
  const r = s.east.request;
  if (r?.accepted) add(season === 2 ? 'bad' : 'warn', 'east', `Eastmere expects ${r.need} fine bread before winter`, sim.s.stock.bread[1] + sim.s.stock.bread[2] >= r.need ? 'You have enough: send it from the Eastmere panel.' : 'Fine bread takes a skilled baker. Keep the best baker at the ovens.', { kind: 'trade' });

  // --- Health and the dead.
  const sick = people.filter((v) => v.sick > 0).length;
  if (sick >= 2 && !built('healer').length) add('warn', 'sick', `${sick} people are sick`, 'A healer\'s hut saves lives and shortens sickness.', { kind: 'build', what: 'healer' });
  if (s.burials.length >= 2 && !built('cemetery').length) add('warn', 'dead', 'The dead lie unburied', 'Their families grieve and sickness spreads. Build a cemetery.', { kind: 'build', what: 'cemetery' });
  const dry = s.buildings.filter((b) => b.kind === 'house' && b.built >= 1 && b.water === false && people.some((v) => v.homeId === b.id));
  if (dry.length) add('tip', 'water', `${dry.length} house${dry.length > 1 ? 's have' : ' has'} no well nearby`, 'They drink from the stream: unhappy, sometimes sick. A well waters houses within 24 m.', { kind: 'building', id: dry[0].id });

  // --- Workplaces standing idle.
  for (const b of s.buildings) {
    if (b.built < 1 || b.quota <= 0) continue;
    const why = sim.idleReason(b);
    if (!why || /enough|in store/i.test(why)) continue; // having enough is fine
    add('tip', `idle-${b.id}`, `${b.name}: ${why.charAt(0).toLowerCase()}${why.slice(1)}`, 'Its workers have gone to other jobs until it can work again.', { kind: 'building', id: b.id });
    if (out.filter((i) => i.id.startsWith('idle-')).length >= 2) break;
  }
  // Jobs with nobody in them (important ones), and people with nothing to do.
  const free = people.filter((v) => v.job === 'gardener' && v.age >= LIFE.adult && v.age < 64).length;
  let empties = 0;
  for (const job of ['miller', 'baker', 'woodcutter', 'healer', 'priest', 'miner', 'smith']) {
    const rw = row(job);
    if (!rw || rw.places <= 0 || rw.workers > 0 || empties >= 2) continue;
    empties++;
    add('warn', `empty-${job}`, `Nobody works as ${JOB_NAME[job].toLowerCase()}`, free
      ? `Jobs higher on the Work list are filled first. Move ${JOB_NAME[job]} up.`
      : `There are more jobs than hands: every job above it takes its people first. Move ${JOB_NAME[job]} up if it matters more, or grow the town.`, { kind: 'tab', tab: 'work' });
  }
  if (free >= 3) add('tip', 'free', `${free} people have no work`, 'They tend gardens for a little food. New workplaces (fields, a woodcutter\'s camp, a mine) would put them to work.', { kind: 'build', what: 'field' });
  // Crowded houses.
  const crowded = s.buildings.filter((b) => b.kind === 'house' && people.filter((v) => v.homeId === b.id).length > 6).length;
  if (crowded && !s.buildings.some((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null)) add('tip', 'crowded', `${crowded} house${crowded > 1 ? 's are' : ' is'} crowded`, 'Crowded families are unhappy and can\'t grow. Build a house; newcomers also need empty ones.', { kind: 'build', what: 'house' });

  // --- Chances.
  const surplus = st.wheat > need * 3 ? 'wheat' : bread > need * 1.5 ? 'bread' : null;
  if (surplus) add('tip', 'sell', `You have ${surplus} to spare`, `Eastmere pays silver for it${s.trade.orders.length ? '' : ': set a sell order on the Eastmere panel'}. Silver from outside is how the town grows richer.`, { kind: 'trade' });
  if ((s.influence ?? 0) >= 60) add('tip', 'influence', `The town's voice is strong (✦ ${Math.floor(s.influence ?? 0)})`, 'Influence fades above 40. Spend it on a law, or calming the commons.', { kind: 'tab', tab: 'laws' });

  const rank = { bad: 0, warn: 1, tip: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]).slice(0, 5);
}

interface AimDef { id: string; text: string; why: string; act?: StewardAct; progress: (sim: Sim) => number }
const AIMS: AimDef[] = [
  { id: 'winter', text: 'See everyone through the first winter', why: 'Winter has no farming: keep the ovens baking and put firewood by before it comes.', progress: (sim) => Math.min(1, sim.s.season / 4) },
  { id: 'mill', text: 'Build a mill', why: 'Alda grinds flour by hand at the Harrows\': far too slow for a growing town.', act: { kind: 'build', what: 'mill' }, progress: (sim) => (sim.s.buildings.some((b) => b.kind === 'mill' && b.built >= 1) ? 1 : 0) },
  { id: 'pop25', text: 'Grow to 25 people', why: 'Well-fed families have children; newcomers come to empty houses when the town is content and well paid.', progress: (sim) => sim.present().length / 25 },
  { id: 'store', text: 'Go into winter with a season of food in store', why: 'Bread goes stale, so keep the mill and ovens busy through autumn. Vegetables count too.', progress: (sim) => {
    if (sim.s.season % 4 !== 3) return Math.min(0.99, (sim.s.stock.bread[0] + sim.s.stock.bread[1] + sim.s.stock.bread[2] + sim.s.stock.veg) / Math.max(1, seasonNeed(sim)));
    return (sim.s.stock.bread[0] + sim.s.stock.bread[1] + sim.s.stock.bread[2] + sim.s.stock.veg) >= seasonNeed(sim) ? 1 : 0.9;
  } },
  { id: 'tools', text: 'Make your own iron tools', why: 'Tools wear out and working without one is slow. Ore diggings and a charcoal pile feed a bloomery; a smithy forges the tools.', act: { kind: 'build', what: 'diggings' },
    progress: (sim) => (['diggings', 'charcoal', 'bloomery', 'smithy'] as Kind[]).filter((k) => sim.s.buildings.some((b) => b.kind === k && b.built >= 1)).length / 4 },
  { id: 'silver', text: 'Bring 100 ◎ of new silver into town', why: 'Silver leaks out on goods from away. Sell your surplus to Eastmere (look for "short there"), or build a silver mine.', act: { kind: 'trade' },
    progress: (sim) => ((sim.s.flags.outsideSilver as number) ?? 0) / 100 },
  { id: 'festival', text: 'Hold a harvest festival', why: 'Build a festival green; when the harvest is in, the town gathers. Each year it\'s kept, it means more.', act: { kind: 'build', what: 'green' }, progress: (sim) => ((sim.s.festival?.kept ?? 0) > 0 || (sim.s.festival?.tradition ?? 0) > 0 ? 1 : 0) },
  { id: 'chapel', text: 'Build a chapel and find a priest', why: 'The devout need somewhere to pray; a priest comforts the whole town.', act: { kind: 'build', what: 'chapel' }, progress: (sim) => (priestOf(sim) ? 1 : sim.s.buildings.some((b) => b.kind === 'chapel') ? 0.5 : 0) },
  { id: 'pop50', text: 'Grow to 50 people', why: 'More houses, more fields, more trades: and keep them fed, paid and calm.', progress: (sim) => sim.present().length / 50 },
];

/** The current aim: the first one not yet done. Once done, an aim stays done. */
export function stewardAim(sim: Sim): StewardAim | null {
  const s = sim.s;
  const done = new Set(String(s.flags.aimsDone ?? '').split(',').filter(Boolean));
  for (const a of AIMS) {
    if (done.has(a.id)) continue;
    const p = Math.max(0, Math.min(1, a.progress(sim)));
    if (p >= 1) {
      done.add(a.id);
      s.flags.aimsDone = [...done].join(',');
      sim.log(`Aim reached: ${a.text.charAt(0).toLowerCase()}${a.text.slice(1)}.`, true);
      continue;
    }
    return { text: a.text, why: a.why, progress: p, act: a.act, n: AIMS.indexOf(a) + 1, of: AIMS.length };
  }
  return null;
}

/** End of season: count new silver from outside (trade sales and the mine) toward the aim. */
export function stewardSeason(sim: Sim) {
  const L = sim.s.ledger;
  const add = Math.max(0, L.trade ?? 0) + Math.max(0, L.mined ?? 0);
  sim.s.flags.outsideSilver = Math.round((((sim.s.flags.outsideSilver as number) ?? 0) + add) * 10) / 10;
}
