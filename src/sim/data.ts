// Tuning data and the starting town.
import type { Job, Kind, Trade } from './types';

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

export const WALK = { grass: 2.4, path: 2.9, road: 3.6, field: 2.0 }; // path: a trodden desire path (paths.ts)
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
  house: { label: 'House', w: 5, d: 5, cost: 20, work: 40, slots: 0, desc: 'A family home with a garden. Families build their own in housing zones, choosing plots near their work, kin and water.' },
  storehouse: { label: 'Storehouse', w: 7, d: 5, cost: 15, work: 25, slots: 0, desc: 'Goods are carried here. A storehouse near work saves long walks.' },
  field: { label: 'Wheat field', w: 12, d: 10, cost: 0, work: 12, slots: 2, desc: 'Plant in spring, harvest in autumn. Unharvested wheat rots in winter.' },
  mill: { label: 'Mill', w: 5, d: 5, cost: 15, work: 30, slots: 2, desc: 'Grinds wheat into flour, much faster than a hand quern.' },
  bakehouse: { label: 'Bakehouse', w: 6, d: 5, cost: 20, work: 30, slots: 2, desc: 'Bakes flour and firewood into bread. Quality depends on the baker.' },
  woodcutter: { label: 'Woodcutter', w: 4, d: 4, cost: 5, work: 15, slots: 2, quota: 1, desc: 'Cuts wood for building, ovens and winter fires.' },
  // Tools chain (src/sim/industry.ts) — numbers are starting values for that work to tune
  quarry: { label: 'Stone quarry', w: 6, d: 6, cost: 10, work: 20, slots: 3, quota: 1, desc: 'Quarriers cut building stone out of the ground: heavy, slow work. Stone is for walls (the palisade can be rebuilt in stone). Faster on high, rocky ground.' },
  diggings: { label: 'Bog iron diggings', w: 5, d: 5, cost: 5, work: 15, slots: 2, quota: 1, desc: 'Digs iron ore out of the wet ground. Slow, muddy work.' },
  charcoal: { label: 'Charcoal pile', w: 4, d: 4, cost: 5, work: 10, slots: 1, desc: 'Burns wood slowly into charcoal for smelting and smithing.' },
  silvermine: { label: 'Silver mine', w: 5, d: 5, cost: 25, work: 40, slots: 2, quota: 2, desc: 'Miners dig silver ore and refine it with charcoal at the mine. The silver goes to the treasury. Every vein runs out in the end.' },
  bloomery: { label: 'Bloomery', w: 4, d: 4, cost: 15, work: 30, slots: 2, quota: 1, desc: 'Smelts ore with charcoal into iron.' },
  smithy: { label: 'Smithy', w: 5, d: 4, cost: 20, work: 30, slots: 2, quota: 1, desc: 'Forges iron and wood into tools. A good smith makes tools that last.' },
  // Services (src/sim/services.ts)
  well: { label: 'Well', w: 2, d: 2, cost: 5, work: 10, slots: 0, desc: 'Clean water for the houses within 24 m. Houses without it drink from the stream: unhappy, and sometimes sick.' },
  cemetery: { label: 'Cemetery', w: 10, d: 8, cost: 5, work: 10, slots: 1, desc: 'Where the town buries its dead; room for 28 graves. A gravedigger works only when someone needs burying.' },
  shrine: { label: 'Shrine', w: 2, d: 2, cost: 5, work: 8, slots: 0, desc: 'A wayside shrine: houses within 24 m have somewhere to pray. The devout are unhappy without one.' },
  chapel: { label: 'Chapel', w: 6, d: 8, cost: 40, work: 60, slots: 1, desc: 'A priest holds services and visits the faithful: the whole town is comforted, the devout most of all. The town takes pride in it (✦), and the priest blesses festivals.' },
  granary: { label: 'Granary', w: 5, d: 5, cost: 20, work: 25, slots: 0, desc: 'A raised, dry store for food: keeps 150 bread, vegetables, flour and grain from spoiling (to a quarter of the usual rate). No workers.' },
  firepost: { label: 'Fire watch', w: 4, d: 3, cost: 10, work: 15, slots: 0, desc: 'Buckets, hooks, ladders and a bell. Fires within 55 m are fought far faster, by people from twice as far away. Needs a well near the houses to draw water.' },
  market: { label: 'Market', w: 10, d: 8, cost: 12, work: 20, slots: 0, desc: 'Stalls round a market cross. On the last day of each season families sell to each other: vegetables, fine bread and good tools from their makers, home wares. The town takes a toll. Without it, the treasury buys the garden produce.' },
  brewhouse: { label: 'Brewhouse', w: 5, d: 4, cost: 15, work: 25, slots: 2, quota: 1, desc: 'Brews wheat into ale for the tavern. Bread comes first: the brewer leaves 4 wheat a head in store.' },
  tavern: { label: 'Tavern', w: 6, d: 5, cost: 25, work: 40, slots: 1, desc: 'A taverner keeps it; in the evening townsfolk drop in for a cup of ale on the way home. Lifts spirits and calms a contented town, but it is where grumbling spreads when the commons are angry.' },
  palisade: { label: 'Palisade', w: 4, d: 2, cost: 0, work: 100, slots: 0, desc: 'A ring of sharpened stakes round the houses, with gates where the paths run. Planned by the town (fields and far-off mines stay outside); half a wood a metre, raised by the builders. In war the town is fought over at its walls, and enemies may besiege it instead.' },
  barracks: { label: 'Barracks', w: 7, d: 5, cost: 30, work: 45, slots: 4, quota: 2, desc: 'Full-time men-at-arms, paid from the treasury and taken from other work. They drill every day (hardened in a season or two), stand guard at the gates, and fight as one unit in war. Only men of fighting age serve.' },
  watchtower: { label: 'Watchtower', w: 3, d: 3, cost: 12, work: 20, slots: 0, desc: 'A tall timber tower on the edge of town. Armies on the road are seen a day sooner, and fires are seen at once.' },
  drillyard: { label: 'Training ground', w: 8, d: 6, cost: 10, work: 15, slots: 0, desc: 'Archery butts, pells and a rack of spears. Twice a season, men of fighting age leave work early to drill here. Drilled men fight better and make archers; skill fades without practice.' },
  green: { label: 'Festival green', w: 8, d: 8, cost: 8, work: 10, slots: 0, desc: 'Where the town holds its harvest festival each autumn. Each year it is kept, the tradition means more.' },
  camp: { label: 'Camp', w: 8, d: 6, cost: 0, work: 1, slots: 0, desc: 'The cart and tents the families came with. Goods are kept here; families sleep here until they have houses. Tents are cold and crowded in winter.' },
  healer: { label: "Healer's hut", w: 4, d: 4, cost: 15, work: 25, slots: 1, desc: 'A healer cares for the sick and helps at births for houses within 40 m. A skilled healer saves more lives.' },
};

/** What the player can place. Houses aren't here: families build them in housing zones (housing.ts). */
export const BUILDABLE: Kind[] = ['field', 'mill', 'bakehouse', 'woodcutter', 'storehouse', 'diggings', 'charcoal', 'bloomery', 'smithy', 'silvermine', 'well', 'cemetery', 'healer', 'shrine', 'chapel', 'green', 'granary', 'firepost', 'market', 'brewhouse', 'tavern', 'drillyard', 'palisade', 'watchtower', 'barracks', 'quarry'];
/** Build menu groups. */
export const BUILD_GROUPS: { label: string; kinds: Kind[] }[] = [
  { label: 'Food & stores', kinds: ['field', 'mill', 'bakehouse', 'storehouse', 'granary', 'market', 'brewhouse'] },
  { label: 'Wood & iron', kinds: ['woodcutter', 'quarry', 'diggings', 'charcoal', 'bloomery', 'smithy', 'silvermine'] },
  { label: 'Services', kinds: ['well', 'firepost', 'cemetery', 'healer', 'shrine', 'chapel', 'green', 'tavern', 'drillyard', 'watchtower', 'palisade', 'barracks'] },
];

// People and generations
export const HOUSE_CAP = 7; // more people than this and a house is crowded
export const JOB_TRADE: Partial<Record<Job, Trade>> = {
  baker: 'baking', miller: 'milling', farmer: 'farming', woodcutter: 'woodcutting', builder: 'building',
  smelter: 'smithing', smith: 'smithing', healer: 'healing', brewer: 'milling',
};
export const TRADE_NOUN: Record<Trade, string> = { baking: 'baker', milling: 'miller', farming: 'farmer', woodcutting: 'woodcutter', building: 'builder', smithing: 'smith', healing: 'healer' };
/** How far someone gets in a trade with nobody better to learn from. Fine bread has to be taught. */
export const SELF_CAP: Record<Trade, number> = { baking: 35, milling: 50, farming: 50, woodcutting: 50, building: 50, smithing: 35, healing: 40 };
export const MASTER_SKILL = 75; // "master" from here
export const LIFE = {
  adult: 14, // starts work
  apprenticeMin: 10, apprenticeMax: 16,
  familyApprentice: 12, // children start learning the family trade from a parent at this age
  marryMin: 16, marryMax: 35, widowMax: 42,
  fertileMin: 18, fertileMax: 40, birthChance: 0.05,
  oldAge: 55, oldAgeRisk: 0.012, // per season, times years past oldAge
  infantRisk: 0.006, // per season, under 5
};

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
export const SPOIL = { bread: 0.35, veg: 0.25, flour: 0.04, wheat: 0.04 }; // per season; a granary cuts it to a quarter
export const GRANARY_CAP = 150; // food a granary keeps
export const GRANARY_SLOW = 0.25;

/** Traits earned in life, never born with or passed on. */
export const EARNED_TRAITS = ['Veteran', 'Scarred'];
export const TRAITS: Record<string, { desc: string; speed?: number; learn?: number }> = {
  Clever: { desc: 'Learns fast', learn: 4.5 }, // skill points per season at a master's side (default 3)
  Steady: { desc: 'Learns at an even pace', learn: 3.5 },
  'Slow learner': { desc: 'Learns slowly', learn: 2 },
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
  Veteran: { desc: 'Fought in a battle and lived' },
  Scarred: { desc: 'Wounded in battle; works a little slower', speed: 0.9 },
};

export const BOY_NAMES = ['Ned', 'Tom', 'Hal', 'Rob', 'Jack', 'Will', 'Gil', 'Ralph', 'Simon', 'Alf', 'Adam', 'Walter', 'Roger', 'Giles',
  'Hob', 'Peter', 'Martin', 'Robin', 'Colin', 'Dunstan', 'Edmund', 'Oswin', 'Aldo', 'Benet', 'Cuthbert', 'Gerard', 'Jem', 'Lambert', 'Miles', 'Rafe'];
export const GIRL_NAMES = ['Ivy', 'Rose', 'Meg', 'Nell', 'Joan', 'Cecily', 'Mabel', 'Kate', 'Lettice', 'Ann', 'Alice', 'Emma', 'Isolde', 'Margery',
  'Avice', 'Beatrix', 'Hawise', 'Juliana', 'Sabina', 'Edith', 'Amice', 'Godiva', 'Elena', 'Petra', 'Clemence', 'Gwen', 'Matilda', 'Ida', 'Lora', 'Tamsin'];

export interface StartVillager {
  key: string;
  name: string;
  fam: number;
  male: boolean;
  age: number;
  traits: string[];
  skills?: Partial<Record<Trade, number>>;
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
  { key: 'bren', name: 'Bren', fam: 1, male: true, age: 58, traits: ['Gruff'], skills: { baking: 85 }, spouse: 'edda' },
  { key: 'edda', name: 'Edda', fam: 1, male: false, age: 55, traits: ['Kind'], skills: { baking: 25, farming: 20, healing: 45 }, spouse: 'bren' },
  { key: 'wat', name: 'Wat', fam: 2, male: true, age: 38, traits: ['Strong'], skills: { farming: 55, building: 30 }, spouse: 'agnes' },
  { key: 'agnes', name: 'Agnes', fam: 2, male: false, age: 35, traits: ['Devout'], skills: { farming: 35 }, spouse: 'wat' },
  { key: 'tilly', name: 'Tilly', fam: 2, male: false, age: 13, traits: ['Clever', 'Frail'], skills: { baking: 5, farming: 10 }, parents: ['wat', 'agnes'] },
  { key: 'ned', name: 'Ned', fam: 2, male: true, age: 7, traits: [], parents: ['wat', 'agnes'] },
  { key: 'hugh', name: 'Hugh', fam: 3, male: true, age: 42, traits: ['Stubborn'], skills: { farming: 62, building: 35 }, spouse: 'maud' },
  { key: 'maud', name: 'Maud', fam: 3, male: false, age: 39, traits: ['Hardworking'], skills: { farming: 40 }, spouse: 'hugh' },
  { key: 'osric', name: 'Osric', fam: 3, male: true, age: 14, traits: ['Strong', 'Slow learner'], skills: { baking: 5, farming: 20 }, parents: ['hugh', 'maud'] },
  { key: 'bess', name: 'Bess', fam: 3, male: false, age: 9, traits: [], parents: ['hugh', 'maud'] },
  { key: 'alda', name: 'Alda', fam: 4, male: false, age: 44, traits: ['Shrewd'], skills: { milling: 64 } },
  { key: 'piers', name: 'Piers', fam: 4, male: true, age: 19, traits: ['Restless'], skills: { milling: 30, building: 20 }, parents: ['alda'] },
  { key: 'wren', name: 'Wren', fam: 4, male: false, age: 13, traits: ['Charming', 'Steady'], skills: { baking: 10, milling: 15 }, parents: ['alda'] },
  { key: 'godric', name: 'Godric', fam: 5, male: true, age: 30, traits: ['Hardworking'], skills: { woodcutting: 62, building: 40, smithing: 30 }, spouse: 'elsbeth' },
  { key: 'elsbeth', name: 'Elsbeth', fam: 5, male: false, age: 27, traits: ['Cheerful'], skills: { woodcutting: 25, farming: 20 }, spouse: 'godric' },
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
  { kind: 'well', x: 0, z: 3, rot: 2, name: 'Town well', history: 'Dug by the founders. The water is cold and sweet.' },
  { kind: 'cemetery', x: -10, z: -17, rot: 0, name: 'Old churchyard', history: 'The founders of the town lie here, behind the bakehouse.' },
  { kind: 'woodcutter', x: -40, z: 4, rot: 1, name: "Thorne's woodlot", history: 'The Thornes have cut wood here since the old empire fell.' },
];

export const START_ROADS: number[][] = [
  [-44, 0, -20, 0, 0, 0, 20, 0, 40, -1, 60, -2, 78, -3],
  [16, 0, 18, 7, 20, 13],
];

export const START_STOCK = { wheat: 110, flour: 25, wood: 120, veg: 50, ore: 0, charcoal: 0, iron: 0, stone: 0, bread: [25, 80, 0] as [number, number, number], tools: [4, 0, 0] as [number, number, number] };
export const EAST_REQUESTS = [40, 55, 55];
export const ALLIANCE_WHEAT = 55;

// Rotation: rot counts quarter turns and may be fractional in steps of 1/6 (15°). Front faces +z at rot 0.
export const ROT_STEP = 1 / 6;
const tidy = (v: number) => (Math.abs(v) < 1e-9 ? 0 : Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) : v);
export const isQuarter = (rot: number) => Math.abs(rot - Math.round(rot)) < 1e-6;
/** Snap a rotation to the nearest 15° step, in [0, 4). */
export function snapRot(rot: number) { const r = Math.round(rot / ROT_STEP) * ROT_STEP; return tidy(((r % 4) + 4) % 4); }

/** Front direction (unit vector) for a rotation. */
export function front(rot: number): [number, number] {
  if (isQuarter(rot)) return [[0, 1], [1, 0], [0, -1], [-1, 0]][((Math.round(rot) % 4) + 4) % 4] as [number, number];
  const a = (rot * Math.PI) / 2;
  return [tidy(Math.sin(a)), tidy(Math.cos(a))];
}

/** Axis-aligned bounding box of the footprint after rotation (exact for quarter turns). */
export function footprint(kind: Kind, rot: number): [number, number] {
  const d = DEFS[kind];
  if (isQuarter(rot)) return Math.round(rot) % 2 === 0 ? [d.w, d.d] : [d.d, d.w];
  const a = (rot * Math.PI) / 2, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return [d.w * c + d.d * s, d.w * s + d.d * c];
}

/** A building-local point (lx along its width, lz toward its front) in world coordinates. */
export function toWorldAt(x: number, z: number, rot: number, lx: number, lz: number): [number, number] {
  const a = (rot * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}
/** A world point in building-local coordinates. */
export function toLocalAt(x: number, z: number, rot: number, wx: number, wz: number): [number, number] {
  const a = (rot * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a), dx = wx - x, dz = wz - z;
  return [dx * c - dz * s, dx * s + dz * c];
}
/** Is a world point inside a rotated footprint (grown by pad on every side)? */
export function insideFoot(kind: Kind, x: number, z: number, rot: number, px: number, pz: number, pad = 0) {
  const [lx, lz] = toLocalAt(x, z, rot, px, pz), d = DEFS[kind];
  return Math.abs(lx) <= d.w / 2 + pad && Math.abs(lz) <= d.d / 2 + pad;
}
/** Do two rotated footprints overlap (separating-axis test)? */
export function feetOverlap(ka: Kind, xa: number, za: number, ra: number, kb: Kind, xb: number, zb: number, rb: number, gap = 0) {
  const corners = (k: Kind, x: number, z: number, r: number) => { const d = DEFS[k], w = d.w / 2 + gap / 2, h = d.d / 2 + gap / 2;
    return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([lx, lz]) => toWorldAt(x, z, r, lx, lz)); };
  const A = corners(ka, xa, za, ra), B = corners(kb, xb, zb, rb);
  for (const r of [ra, rb]) {
    const a = (r * Math.PI) / 2;
    for (const [ax, az] of [[Math.cos(a), -Math.sin(a)], [Math.sin(a), Math.cos(a)]]) {
      const pa = A.map(([x, z]) => x * ax + z * az), pb = B.map(([x, z]) => x * ax + z * az);
      if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) return false;
    }
  }
  return true;
}
