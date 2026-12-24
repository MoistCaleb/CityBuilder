// Smarter staffing. Two things on top of the player's Work list (sim.assignJobs):
//  - "Keep one": jobs the player pins (woodcutters and bakers by default) get one worker at each of their workplaces
//    before the list is filled, so a basic trade can't be emptied by the jobs above it.
//  - An earlier wood alarm: the town watches how fast its firewood is going (a few days' trend, plus what the coming
//    winter will burn), and pulls a woodcutter in before the stock is gone, not when it is.
import type { Sim } from './sim';
import type { WorkJob } from './types';
import { DAY_SECS, DAYS_PER_SEASON, WINTER_WOOD_PER_HOUSE } from './data';

export const DEFAULT_KEEP: WorkJob[] = ['woodcutter', 'baker'];
const HIST_DAYS = 6;

export const keepList = (sim: Sim): WorkJob[] => (sim.s.keepOne ??= [...DEFAULT_KEEP]);

/** Each morning: remember the wood in store. */
export function noteDay(sim: Sim) {
  const h = (sim.s.woodDays ??= []);
  h.push(Math.round(sim.s.stock.wood));
  if (h.length > HIST_DAYS) h.shift();
}

/** How the firewood is going: change per day (negative = falling), days until it's gone, and the winter's need. */
export function woodOutlook(sim: Sim) {
  const s = sim.s, h = s.woodDays ?? [], wood = s.stock.wood;
  const perDay = h.length >= 3 ? (h[h.length - 1] - h[0]) / (h.length - 1) : 0;
  const homes = s.buildings.filter((b) => b.kind === 'house' && b.familyId != null).length;
  const winterNeed = homes * WINTER_WOOD_PER_HOUSE;
  const season = s.season % 4;
  // Days until winter starts (0 in winter); the winter's fires come on top of the daily trend.
  const daysToWinter = season === 3 ? 0 : (2 - season) * DAYS_PER_SEASON + DAYS_PER_SEASON - ((s.t / DAY_SECS) % DAYS_PER_SEASON);
  const daysLeft = perDay < -0.5 ? wood / -perDay : Infinity;
  const shortForWinter = season !== 3 && wood + Math.min(0, perDay) * daysToWinter < winterNeed * 1.5; // the ovens and building go on through winter too
  return { perDay, daysLeft, winterNeed, shortForWinter, daysToWinter };
}

/** Should woodcutters be staffed ahead of the list? */
export function woodShort(sim: Sim) {
  const o = woodOutlook(sim), homes = o.winterNeed / WINTER_WOOD_PER_HOUSE;
  return sim.s.stock.wood < Math.max(40, homes * WINTER_WOOD_PER_HOUSE) || o.daysLeft < DAYS_PER_SEASON * 1.5 || o.shortForWinter;
}
