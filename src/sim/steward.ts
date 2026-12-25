// The steward: what's happening and what to do. Each update, the town's most pressing problems in plain words,
// each with where to fix it, and one aim at a time to work toward. Computed in the worker, shown in the side panel.
import { regionIssues } from './region';
import type { Sim } from './sim';
import { woodOutlook } from './staffing';
import type { Kind, StewardAct, StewardAim, StewardIssue, WorkRow } from './types';
import { DAYS_PER_SEASON, DEFS, EAT, LIFE, WINTER_WOOD_PER_HOUSE } from './data';
import { housingNeeds } from './housing';
import { forecastYear, wagesDue } from './economy';
import { priestOf } from './faith';
import { kindUnlocked, stageAim } from './progress';

const plural = (name: string) => (/(s|sh|ch|x)$/.test(name) ? name + 'es' : name + 's');
const JOB_NAME: Record<string, string> = {
  priest: 'Priest', healer: 'Healer', baker: 'Bakers', miller: 'Millers', farmer: 'Farmers', woodcutter: 'Woodcutters', builder: 'Builders',
  gravedigger: 'Gravedigger', smith: 'Smiths', smelter: 'Smelters', burner: 'Charcoal burners', digger: 'Ore diggers', miner: 'Silver miners', soldier: 'Soldiers', quarrier: 'Quarriers', brewer: 'Brewers', taverner: 'Taverner',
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

  // --- Fire: right now, before anything else.
  for (const f of s.fires ?? []) {
    const b = sim.bById(f.b);
    if (!b) continue;
    const wellNear = built('well').some((w) => Math.hypot(w.x - b.x, w.z - b.z) <= 30);
    const post = built('firepost').some((w) => Math.hypot(w.x - b.x, w.z - b.z) <= 55);
    add('bad', `fire-${b.id}`, `Fire at the ${b.name.replace(/ \(.*\)$/, '').replace(/^the /i, '').toLowerCase()}!`,
      `${Math.round(f.heat * 100)}% burned. Everyone nearby is fighting it.${wellNear ? '' : ' There is no well close by, so they carry water from the stream: slow.'}${post ? '' : ' A fire watch post would bring more people, faster.'}`,
      { kind: 'building', id: b.id });
  }

  // --- Food: the first thing that kills a town.
  const hungry = people.filter((v) => v.hungry > 0).length;
  const flourLow = st.flour < 10, wheatLow = st.wheat < 20;
  let foodWhy = '', foodAct: StewardAct | undefined;
  const bakers = row('baker'), millers = row('miller');
  if (flourLow && !wheatLow && millers && millers.workers < Math.max(1, millers.places)) { foodWhy = 'There is wheat but no flour: the mill needs millers. Move Millers up the Work list.'; foodAct = { kind: 'tab', tab: 'work' }; }
  else if (flourLow && !wheatLow && !built('mill').length) { foodWhy = kindUnlocked(sim, 'mill') ? 'Wheat is ground by hand, far too slowly. Build a mill.' : 'Wheat is ground by hand at the camp, slowly. Grow into a hamlet to build a mill; until then keep the quern busy.'; foodAct = { kind: 'build', what: 'mill' }; }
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
  const wc = row('woodcutter'), wo = woodOutlook(sim);
  // The fix: staff the woodcutters (keep one, then move them up), or build another camp when they're all at work.
  const woodFix = (): [string, StewardAct] => !wc || wc.places <= 0 ? ['Build a woodcutter\'s camp.', { kind: 'build', what: 'woodcutter' }]
    : wc.workers >= wc.places ? ['The woodcutters are all at work: build another camp.', { kind: 'build', what: 'woodcutter' }]
    : !wc.keep && wc.workers === 0 ? ['Nobody cuts wood: keep at least one woodcutter at work.', { kind: 'keep', job: 'woodcutter' }]
    : ['The jobs above them take their people: move Woodcutters to the top.', { kind: 'jobtop', job: 'woodcutter' }];
  if ((season === 1 || season === 2) && st.wood < woodNeed) {
    const [why, act] = woodFix();
    add(season === 2 ? 'bad' : 'warn', 'wood', 'Not enough firewood for winter', `Winter burns about ${woodNeed} wood; you have ${Math.floor(st.wood)}. ${why}`, act);
  } else if (season !== 3 && wo.daysLeft < DAYS_PER_SEASON * 2) {
    const [why, act] = woodFix();
    add(wo.daysLeft < DAYS_PER_SEASON ? 'bad' : 'warn', 'woodfall', `Wood runs out in about ${Math.max(1, Math.round(wo.daysLeft))} days`,
      `The store loses about ${Math.round(-wo.perDay)} a day (ovens, building, fires); ${Math.floor(st.wood)} left. ${why}`, act);
  } else if (season === 3 && st.wood < homes * 3) add('bad', 'cold', 'The woodpiles are nearly empty', 'Houses without firewood freeze: people fall sick. Put Woodcutters at the top of the Work list.', { kind: 'tab', tab: 'work' });

  // --- Money.
  const bill = wagesDue(sim);
  const delta = typeof s.flags.lastDelta === 'number' ? s.flags.lastDelta : 0;
  if (s.unpaid > 0) add('bad', 'unpaid', 'Wages are going unpaid', 'Unpaid workers strike and families leave. Raise taxes or prices, sell goods to Eastmere, or lower wages.', { kind: 'tab', tab: 'money' });
  else {
    // Judge by the year ahead, not one season: the treasury always dips in spring and summer (everyone is paid,
    // the farmers too) and refills in autumn and winter (the harvest is sold), so a low spring is normal.
    const fc = forecastYear(sim);
    const SEAS = ['spring', 'summer', 'autumn', 'winter'];
    if (fc) {
      if (fc.low < 0) add('bad', 'broke', `The treasury runs out in ${SEAS[fc.lowQ]}`, `At last year's pace it reaches about −${Math.abs(fc.low)} ◎ by the end of ${SEAS[fc.lowQ]}. The Money page shows the year ahead and what each law would change.`, { kind: 'tab', tab: 'money' });
      else if (fc.net < -0.5 && s.treasury / -fc.net <= 2) add('warn', 'drain', `The treasury is shrinking ${Math.abs(fc.net)} ◎ a year`, `At this pace it lasts about ${Math.max(1, Math.floor(s.treasury / -fc.net))} year${s.treasury / -fc.net >= 2 ? 's' : ''}. Sell surplus to Eastmere, mine silver, or change taxes, prices or wages.`, { kind: 'tab', tab: 'money' });
    } else if (s.treasury < bill) add('bad', 'broke', 'The treasury can\'t cover next season\'s wages', `◎ ${Math.floor(s.treasury)} against about ${Math.round(bill)} in wages.`, { kind: 'tab', tab: 'money' });
    else if (delta < -0.5 && s.treasury / -delta <= 3) add('warn', 'drain', `The treasury runs dry in about ${Math.max(1, Math.floor(s.treasury / -delta))} seasons`, `It lost ${Math.round(-delta)} ◎ last season (spring and summer always cost most).`, { kind: 'tab', tab: 'money' });
  }

  // --- The commons.
  const u = s.unrest;
  if (u && u.stage >= 2) add(u.stage >= 3 ? 'bad' : 'warn', 'unrest', `The commons are ${['', '', 'petitioning', 'close to striking', 'ready to rise'][u.stage]}`, `Their grievances: ${u.why.slice(0, 3).join(', ')}.`, { kind: 'tab', tab: 'laws' });

  // --- Promises with time running out.
  for (const a of s.asks ?? []) {
    const left = a.until - s.season;
    if (left > 2) continue;
    const f = s.families.find((x) => x.id === a.familyId);
    const act: StewardAct | undefined = a.kind === 'build' ? { kind: 'build', what: a.target as Kind } : a.kind === 'well' ? { kind: 'build', what: 'well' }
      : a.kind === 'house' ? { kind: 'zone' } : a.kind === 'law' ? { kind: 'tab', tab: 'laws' } : undefined;
    add('warn', `ask-${a.id}`, `You promised the ${f ? plural(f.name) : 'family'} ${a.label}`, `${left <= 0 ? 'Due now' : `${left} season${left > 1 ? 's' : ''} left`}. A broken promise costs their favor and your influence.`, act);
  }
  // Eastmere's request.
  const r = s.east.request;
  if (r?.accepted) add(season === 2 ? 'bad' : 'warn', 'east', `Eastmere expects ${r.need} fine bread before winter`, sim.s.stock.bread[1] + sim.s.stock.bread[2] >= r.need ? 'You have enough: send it from the Eastmere panel.' : 'Fine bread takes a skilled baker. Keep the best baker at the ovens.', { kind: 'trade' });

  out.push(...regionIssues(sim));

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
    if (job === 'woodcutter' && out.some((i) => i.id === 'wood' || i.id === 'woodfall')) continue; // already said
    const basic = job === 'woodcutter' || job === 'baker' || job === 'miller';
    empties++;
    add('warn', `empty-${job}`, `Nobody works as ${JOB_NAME[job].toLowerCase()}`, free
      ? `Jobs higher on the Work list are filled first. ${basic && !rw.keep ? `Keep one ${JOB_NAME[job].toLowerCase().replace(/s$/, '')} at work whatever the list says.` : `Move ${JOB_NAME[job]} up.`}`
      : `There are more jobs than hands: every job above it takes its people first. ${basic && !rw.keep ? `Keep one at work, or move ${JOB_NAME[job]} up.` : `Move ${JOB_NAME[job]} up if it matters more, or grow the town.`}`,
      basic ? (rw.keep ? { kind: 'jobtop', job: rw.job } : { kind: 'keep', job: rw.job }) : { kind: 'tab', tab: 'work' });
  }
  if (free >= 3) add('tip', 'free', `${free} people have no work`, 'They tend gardens for a little food. New workplaces (fields, a woodcutter\'s camp, a mine) would put them to work.', { kind: 'build', what: 'field' });
  // Homes: families build their own, but only on land the player zones for housing.
  const hn = housingNeeds(sim);
  const camp = s.buildings.find((b) => b.kind === 'camp');
  const tents = camp ? people.filter((v) => v.homeId === camp.id).length : 0;
  const fams = (n: number) => (n === 1 ? '1 family wants' : `${n} families want`);
  if (hn.seekers.length && !hn.free) {
    const why = hn.zones ? 'Your housing zones are full. Mark another zone near work and water: families choose their own plots and build.'
      : 'Families build their own houses, but only inside a housing zone. Mark one near work and water: they choose plots near their trade and their kin.';
    add(tents && season >= 2 ? 'bad' : hn.needy ? 'warn' : 'tip', 'land', `${fams(hn.seekers.length)} land to build on`, `${why}${tents ? ` ${tents} people still sleep in tents.` : ''}`, { kind: 'zone' });
  } else if (hn.needy && hn.noTimber) {
    const wc = row('woodcutter');
    add('warn', 'timber', `${fams(hn.needy)} to build, but there is no timber`, `Each house takes ${DEFS.house.cost} wood from the store, and the ovens and winter fires come first. ${wc && wc.workers < wc.places ? 'Move Woodcutters up the Work list.' : 'Build another woodcutter\'s camp.'}`,
      wc && wc.workers < wc.places ? { kind: 'tab', tab: 'work' } : { kind: 'build', what: 'woodcutter' });
  }
  const crowded = s.buildings.filter((b) => b.kind === 'house' && people.filter((v) => v.homeId === b.id).length > 6).length;
  if (crowded && !hn.free && !hn.seekers.length && !s.buildings.some((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null)) add('tip', 'crowded', `${crowded} house${crowded > 1 ? 's are' : ' is'} crowded`, 'Crowded families are unhappy and can\'t grow. Mark a housing zone so the young can build homes of their own; newcomers need land too.', { kind: 'zone' });

  // --- Chances.
  const surplus = st.wheat > need * 3 ? 'wheat' : bread > need * 1.5 ? 'bread' : null;
  if (surplus) add('tip', 'sell', `You have ${surplus} to spare`, `Eastmere pays silver for it${s.trade.orders.length ? '' : ': set a sell order on the Eastmere panel'}. Silver from outside is how the town grows richer.`, { kind: 'trade' });
  if ((s.influence ?? 0) >= 60) add('tip', 'influence', `The town's voice is strong (✦ ${Math.floor(s.influence ?? 0)})`, 'Influence fades above 40. Spend it on a law, or calming the commons.', { kind: 'tab', tab: 'laws' });

  // Never point at a building the settlement can't build yet.
  for (const i of out) if (i.act?.kind === 'build' && !kindUnlocked(sim, i.act.what)) i.act = undefined;
  const rank = { bad: 0, warn: 1, tip: 2 };
  // --- Fire watch and granary (tips, once there is something to lose).
  const houses = built('house').length;
  if (kindUnlocked(sim, 'firepost') && !built('firepost').length && (houses >= 6 || Number(s.flags.fires) > 0))
    add('tip', 'firepost', Number(s.flags.fires) > 0 ? 'Fire has struck once: build a fire watch' : 'No fire watch yet', 'Hearths, ovens and forges catch fire now and then, and fire leaps between buildings set close together. A fire watch near the houses (with a well close by) gets fires out before they spread.', { kind: 'build', what: 'firepost' });
  if (kindUnlocked(sim, 'granary') && Number(s.flags.spoiled) >= 20)
    add('tip', 'granary', `${s.flags.spoiled} food spoiled last season`, `Bread goes stale, vegetables rot, and damp gets at flour and grain. A granary keeps ${150} of it fresh${built('granary').length ? '; yours are full, so another would keep more' : ''}.`, { kind: 'build', what: 'granary' });

  return out.sort((a, b) => rank[a.level] - rank[b.level]).slice(0, 5);
}

interface AimDef { id: string; text: string; why: string; act?: StewardAct; progress: (sim: Sim) => number }
/** Once the settlement is a town, open-ended aims follow. */
const AIMS: AimDef[] = [
  { id: 'chapel', text: 'Build a chapel and find a priest', why: 'The devout need somewhere to pray; a priest comforts the whole town.', act: { kind: 'build', what: 'chapel' }, progress: (sim) => (priestOf(sim) ? 1 : sim.s.buildings.some((b) => b.kind === 'chapel') ? 0.5 : 0) },
  { id: 'pop50', text: 'Grow to 50 people', why: 'More houses, more fields, more trades: and keep them fed, paid and calm.', progress: (sim) => sim.present().length / 50 },
  { id: 'mine', text: 'Open a silver mine', why: 'Silver from the ground pays wages without trade. Miners need charcoal to refine it.', act: { kind: 'build', what: 'silvermine' }, progress: (sim) => (sim.s.buildings.some((b) => b.kind === 'silvermine' && b.built >= 1) ? 1 : 0) },
  { id: 'pop75', text: 'Grow to 75 people', why: 'A market town of the east road.', progress: (sim) => sim.present().length / 75 },
];

/** The current aim: the stage checklist while the settlement grows, then open-ended aims. Once done, an aim stays done. */
export function stewardAim(sim: Sim): StewardAim | null {
  const sa = stageAim(sim);
  if (sa) return sa;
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
