// Tuning data and the starting town.
import type { Kind } from './types';

export const DAY_SECS = 60; // one day at 1x speed
export const DAYS_PER_SEASON = 5;
export const SEASON_SECS = DAY_SECS * DAYS_PER_SEASON; // 5 minutes at 1x
export const WORK_START = 0.16; // fraction of the day: dawn
export const WORK_END = 0.86; // dusk; night is the short remainder

/** Maps time of day to sun position so daylight matches working hours (short nights). */
export function sunT(dayT: number) {
  if (dayT < WORK_START) return (dayT / WORK_START) * 0.25;
  if (dayT <= WORK_END) return 0.25 + ((dayT - WORK_START) / (WORK_END - WORK_START)) * 0.5;
  return 0.75 + ((dayT - WORK_END) / (1 - WORK_END)) * 0.25;
}
export const SEASONS = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const END_SEASON = 20; // the prototype ends after year 5

export const WALK = { grass: 2.4, road: 3.6, field: 2.0 };
export const CARRY_MAX = 10;
export const MAP_HALF = 80;
export const EAST_EDGE = { x: 78, z: -3 };

export interface Def {
  label: string;
  w: number;
  d: number;
  cost: number; // wood
  work: number; // builder-seconds to finish
  slots: number;
  quota?: number; // default workers wanted, if fewer than slots
  desc: string;
}

export const DEFS: Record<Kind, Def> = {
  house: { label: 'House', w: 5, d: 5, cost: 0, work: 0, slots: 0, desc: 'A family home with a garden.' },
  storehouse: { label: 'Storehouse', w: 7, d: 5, cost: 15, work: 25, slots: 0, desc: 'Goods are carried here. A storehouse near work saves long walks.' },
  field: { label: 'Wheat field', w: 12, d: 10, cost: 0, work: 12, slots: 2, desc: 'Plant in spring, harvest in autumn. Unharvested wheat rots in winter.' },
  mill: { label: 'Mill', w: 5, d: 5, cost: 15, work: 30, slots: 2, desc: 'Grinds wheat into flour, much faster than a hand quern.' },
  bakehouse: { label: 'Bakehouse', w: 6, d: 5, cost: 20, work: 30, slots: 2, desc: 'Bakes flour and firewood into bread. Quality depends on the baker.' },
  woodcutter: { label: 'Woodcutter', w: 4, d: 4, cost: 5, work: 15, slots: 2, quota: 1, desc: 'Cuts wood for building, ovens and winter fires.' },
};

export const BUILDABLE: Kind[] = ['field', 'mill', 'bakehouse', 'woodcutter', 'storehouse'];

// Production
export const MILL = { in: 5, out: 5, secs: 8 };
export const QUERN = { in: 5, out: 5, secs: 26 }; // hand quern at home
export const BAKE = { flour: 5, wood: 1, out: 10, secs: 14 };
export const CHOP = { secs: 12, out: 4 };
export const FIELD = { plantWork: 110, tendMax: 110, baseYield: 125, harvestSecs: 4, harvestStep: 5 };
export const GARDEN_PER_HOUSE = 5;
export const GARDEN_PER_GARDENER = 3;
export const WINTER_WOOD_PER_HOUSE = 10;
export const EAT = { adult: 8.5, child: 4.25, vegShare: 0.3 };
export const SPOIL = { bread: 0.35, veg: 0.25 };

export const TRAITS: Record<string, { desc: string; speed?: number; learn?: number }> = {
  Clever: { desc: 'Learns fast', learn: 14 },
  Steady: { desc: 'Learns at an even pace', learn: 9 },
  'Slow learner': { desc: 'Learns slowly', learn: 5 },
  Strong: { desc: 'Works fast', speed: 1.25 },
  Frail: { desc: 'Works slowly; may fall sick in winter', speed: 0.8 },
  Hardworking: { desc: 'Works a little faster', speed: 1.12 },
  Charming: { desc: 'Liked by everyone, even in Eastmere' },
  Gruff: { desc: 'Few words, good bread' },
  Kind: { desc: 'Comforts others' },
  Devout: { desc: 'Prays for good harvests' },
  Stubborn: { desc: 'Set in his ways' },
  Shrewd: { desc: 'Drives a hard bargain' },
  Restless: { desc: 'Wants to see the world' },
  Cheerful: { desc: 'Lifts the mood around her' },
};

export const BOY_NAMES = ['Ned', 'Tom', 'Hal', 'Rob', 'Jack', 'Will', 'Gil', 'Ralph', 'Simon', 'Alf'];
export const GIRL_NAMES = ['Ivy', 'Rose', 'Meg', 'Nell', 'Joan', 'Cecily', 'Mabel', 'Kate', 'Lettice', 'Ann'];

export interface StartVillager {
  key: string;
  name: string;
  fam: number;
  male: boolean;
  age: number;
  traits: string[];
  skill?: number;
  spouse?: string;
  parents?: string[];
}

export const START_FAMILIES = [
  { id: 1, name: 'Ashford', color: '#b5652f', trade: 'baker' as const },
  { id: 2, name: 'Cobb', color: '#d0aa2c', trade: 'farmer' as const },
  { id: 3, name: 'Fenwick', color: '#5f8a3a', trade: 'farmer' as const },
  { id: 4, name: 'Harrow', color: '#5f78b0', trade: 'miller' as const },
  { id: 5, name: 'Thorne', color: '#86558a', trade: 'woodcutter' as const },
];
export const EAST_FAMILY = { id: 6, name: 'Marlow', color: '#3d8f8a', trade: 'farmer' as const };

export const START_VILLAGERS: StartVillager[] = [
  { key: 'bren', name: 'Bren', fam: 1, male: true, age: 58, traits: ['Gruff'], skill: 85, spouse: 'edda' },
  { key: 'edda', name: 'Edda', fam: 1, male: false, age: 55, traits: ['Kind'], skill: 25, spouse: 'bren' },
  { key: 'wat', name: 'Wat', fam: 2, male: true, age: 38, traits: ['Strong'], spouse: 'agnes' },
  { key: 'agnes', name: 'Agnes', fam: 2, male: false, age: 35, traits: ['Devout'], spouse: 'wat' },
  { key: 'tilly', name: 'Tilly', fam: 2, male: false, age: 13, traits: ['Clever', 'Frail'], skill: 5, parents: ['wat', 'agnes'] },
  { key: 'ned', name: 'Ned', fam: 2, male: true, age: 7, traits: [], parents: ['wat', 'agnes'] },
  { key: 'hugh', name: 'Hugh', fam: 3, male: true, age: 42, traits: ['Stubborn'], spouse: 'maud' },
  { key: 'maud', name: 'Maud', fam: 3, male: false, age: 39, traits: ['Hardworking'], spouse: 'hugh' },
  { key: 'osric', name: 'Osric', fam: 3, male: true, age: 14, traits: ['Strong', 'Slow learner'], skill: 5, parents: ['hugh', 'maud'] },
  { key: 'bess', name: 'Bess', fam: 3, male: false, age: 9, traits: [], parents: ['hugh', 'maud'] },
  { key: 'alda', name: 'Alda', fam: 4, male: false, age: 44, traits: ['Shrewd'] },
  { key: 'piers', name: 'Piers', fam: 4, male: true, age: 19, traits: ['Restless'], parents: ['alda'] },
  { key: 'wren', name: 'Wren', fam: 4, male: false, age: 13, traits: ['Charming', 'Steady'], skill: 10, parents: ['alda'] },
  { key: 'godric', name: 'Godric', fam: 5, male: true, age: 30, traits: ['Hardworking'], spouse: 'elsbeth' },
  { key: 'elsbeth', name: 'Elsbeth', fam: 5, male: false, age: 27, traits: ['Cheerful'], spouse: 'godric' },
  { key: 'alys', name: 'Alys', fam: 5, male: false, age: 1, traits: [], parents: ['godric', 'elsbeth'] },
];
export const CANDIDATES = ['Tilly', 'Osric', 'Wren'];

export interface StartBuilding {
  kind: Kind;
  x: number;
  z: number;
  rot: number;
  name: string;
  history: string;
  fam?: number;
}

// Main track runs along z = 0 toward Eastmere in the east.
export const START_BUILDINGS: StartBuilding[] = [
  { kind: 'storehouse', x: 0, z: -5, rot: 0, name: 'Old storehouse', history: 'Built by the founders of the town.' },
  { kind: 'bakehouse', x: -12, z: -5, rot: 0, name: 'Ashford bakehouse', history: 'Built by Bren Ashford 30 years ago. Its ovens have never gone cold.' },
  { kind: 'house', x: -22, z: -5, rot: 0, name: 'Ashford house', history: 'Home of the Ashfords, bakers.', fam: 1 },
  { kind: 'house', x: -6, z: 6, rot: 2, name: 'Cobb house', history: 'Home of the Cobbs, farmers.', fam: 2 },
  { kind: 'house', x: 6, z: 13, rot: 2, name: 'Fenwick house', history: 'Home of the Fenwicks, farmers.', fam: 3 },
  { kind: 'house', x: 12, z: 5, rot: 2, name: 'Harrow house', history: 'Home of the Harrows, millers. Their mill burned last winter.', fam: 4 },
  { kind: 'house', x: -26, z: 7, rot: 2, name: 'Thorne house', history: 'Home of the Thornes, woodcutters.', fam: 5 },
  { kind: 'house', x: 22, z: -5, rot: 0, name: 'Empty cottage', history: 'Its family moved away. It stands empty.' },
  { kind: 'field', x: 22, z: 20, rot: 0, name: 'Long field', history: 'Ploughed by the Cobbs and Fenwicks for three generations.' },
  { kind: 'woodcutter', x: -40, z: 4, rot: 1, name: "Thorne's woodlot", history: 'The Thornes have cut wood here since the old empire fell.' },
];

export const START_ROADS: number[][] = [
  [-44, 0, -20, 0, 0, 0, 20, 0, 40, -1, 60, -2, 78, -3],
  [16, 0, 18, 7, 20, 13],
];

export const START_STOCK = { wheat: 110, flour: 25, wood: 80, veg: 50, bread: [25, 80, 0] as [number, number, number] };
export const EAST_REQUESTS = [40, 55, 55];
export const ALLIANCE_WHEAT = 55;

/** Front direction for a quarter-turn rotation. */
export function front(rot: number): [number, number] {
  return [[0, 1], [1, 0], [0, -1], [-1, 0]][((rot % 4) + 4) % 4] as [number, number];
}

/** Footprint size after rotation. */
export function footprint(kind: Kind, rot: number): [number, number] {
  const d = DEFS[kind];
  return rot % 2 === 0 ? [d.w, d.d] : [d.d, d.w];
}
