// Shared types between the simulation worker and the main thread.
// Everything in SimState is plain data so it can be saved as JSON.

export type Good = 'wheat' | 'flour' | 'wood' | 'veg' | 'ore' | 'charcoal' | 'iron';
/** Numeric goods kept in the stock and carried (bread and tools are tracked by quality instead). */
export const GOODS: Good[] = ['wheat', 'flour', 'wood', 'veg', 'ore', 'charcoal', 'iron'];
/** Bread is tracked by quality: [crude, fine, masterwork]. */
export type BreadQ = [number, number, number];
export type Kind = 'house' | 'storehouse' | 'field' | 'mill' | 'bakehouse' | 'woodcutter'
  | 'diggings' | 'charcoal' | 'bloomery' | 'smithy' // tools chain (src/sim/industry.ts)
  | 'well' | 'cemetery' | 'healer'; // services (src/sim/services.ts)
export type Job = 'baker' | 'miller' | 'farmer' | 'woodcutter' | 'builder' | 'gardener' | 'child' | 'envoy'
  | 'digger' | 'burner' | 'smelter' | 'smith' // tools chain
  | 'gravedigger' | 'healer'; // services
/** Skills grow with work and are taught master → apprentice. */
export type Trade = 'baking' | 'milling' | 'farming' | 'woodcutting' | 'building' | 'smithing' | 'healing';
export const TRADES: Trade[] = ['baking', 'milling', 'farming', 'woodcutting', 'building', 'smithing', 'healing'];

export interface Stock {
  wheat: number;
  flour: number;
  wood: number;
  veg: number;
  ore: number;
  charcoal: number;
  iron: number;
  bread: BreadQ;
  tools: BreadQ; // spare tools in store by quality [crude, fine, masterwork]
}

export interface Carry {
  wheat?: number;
  flour?: number;
  wood?: number;
  veg?: number;
  ore?: number;
  charcoal?: number;
  iron?: number;
  bread?: BreadQ;
  tools?: BreadQ;
}

/** The tool a worker uses. Quality sets work speed; wear 0..1 (1 = broken). */
export interface Tool {
  q: 0 | 1 | 2;
  wear: number;
}

export interface Grave {
  id: number; // villager id
  name: string;
  born: number; // year
  died: number; // year
  note: string; // e.g. "Master baker", "Head of the Cobbs", or ''
}

/** Laws the player sets (6: policies run the masses). */
/** Jobs the player can rank (everyone else gardens, plays or follows a master). */
export type WorkJob = 'healer' | 'baker' | 'miller' | 'farmer' | 'woodcutter' | 'builder' | 'gravedigger' | 'smith' | 'smelter' | 'burner' | 'digger';
// Every workplace stands idle when it has nothing to do (enough in store, or nothing to work with),
// so its workers drop down the list; whoever is left tends their gardens.
export const DEFAULT_JOB_ORDER: WorkJob[] = ['healer', 'gravedigger', 'builder', 'farmer', 'baker', 'miller', 'woodcutter', 'smith', 'smelter', 'burner', 'digger'];
/** One row of the Work list: workers now and places that want workers. */
export interface WorkRow { job: WorkJob; workers: number; places: number }

export interface Policies {
  residence: 'husband' | 'wife' | 'larger'; // whose family a married couple joins
  inheritance: 'seniority' | 'eldestChild' | 'eldestSon'; // who becomes head of a family (and keeps the family house)
  changedYear: number; // laws can change once a year
}

export interface FieldState {
  planted: number; // 0..1 planting progress this year
  tended: number; // work-seconds of tending
  yieldTotal: number; // wheat set at autumn start
  remaining: number; // wheat left to harvest
}

export interface Building {
  id: number;
  kind: Kind;
  x: number;
  z: number;
  rot: number; // quarter turns; front faces +z at rot 0
  built: number; // 0..1
  quota: number; // desired workers
  name: string;
  history: string;
  familyId: number | null; // houses: who lives here
  inp: { wheat: number; flour: number; wood: number; ore?: number; charcoal?: number; iron?: number };
  out: { flour: number; bread: BreadQ; goods?: Partial<Record<Good, number>>; tools?: BreadQ };
  field: FieldState | null;
  lastWork: number; // game time of last work, for animation
  made: number; // lifetime output
  status: string;
  water?: boolean; // houses: a well is in reach (services)
  graves?: Grave[]; // cemeteries
}

export type Step =
  | { t: 'walk'; x: number; z: number }
  | { t: 'work'; b: number; secs: number; op: WorkOp }
  | { t: 'take'; from: number | 'stock'; want: Carry }
  | { t: 'put'; to: number | 'stock' }
  | { t: 'wait'; secs: number; hide?: boolean }
  | { t: 'enter' }
  | { t: 'exit' }
  | { t: 'away'; secs: number }
  | { t: 'depart' };

export type WorkOp = 'batch' | 'build' | 'plant' | 'tend' | 'harvest' | 'chop' | 'garden'
  | 'dig' | 'burn' | 'smelt' | 'forge' // tools chain
  | 'bury' | 'heal' | 'tend-graves'; // services
/** Work done indoors: the worker is hidden while doing it. */
export const INDOOR_OPS: WorkOp[] = ['batch', 'smelt', 'forge', 'heal'];

export interface Villager {
  id: number;
  name: string;
  familyId: number;
  male: boolean;
  age: number;
  traits: string[];
  skills: Record<Trade, number>; // 0..100
  mood: number;
  grief: number;
  hungry: number; // seasons in a row without enough food
  sick: number; // seasons left sick
  alive: boolean;
  gone: boolean; // left town (married away, etc.)
  job: Job | null;
  jobB: number | null;
  masterId: number | null; // apprenticed to this villager (learns their trade at their side)
  bornFamilyId: number; // family they were born into (spouses join their husband's family)
  spouseId: number | null;
  parents: number[];
  homeId: number;
  x: number;
  z: number;
  heading: number;
  path: number[]; // flat x,z pairs
  pathI: number;
  inside: boolean;
  away: boolean;
  carry: Carry | null;
  plan: Step[];
  stepT: number;
  learnT: number; // seconds worked alongside the master this season
  workT: number; // seconds worked at their job this season
  tool: Tool | null; // workers without a tool are slow
  bornT: number; // game time of birth (for children born in game)
}

export interface Family {
  id: number;
  name: string;
  color: string;
  trade: Job;
  headId: number | null; // head of the family; passes to the eldest adult when they die
}

export interface Road {
  id: number;
  pts: number[]; // flat x,z pairs
}

export interface Entry {
  date: string;
  text: string;
  big?: boolean;
}

export interface CardOption {
  id: string;
  label: string;
  hint?: string;
}

export interface Card {
  id: string;
  kind: 'intro' | 'decision' | 'summary' | 'death' | 'info' | 'end';
  title: string;
  body: string; // simple HTML (trusted, generated by the sim)
  options: CardOption[];
  alert?: boolean; // summaries only: something needs attention
  people?: number[]; // villagers this decision is about (they count as key people while it is open)
}

export interface Request {
  need: number;
  reward: 'tools' | 'seed' | 'family';
  accepted: boolean;
  deadline: number; // season index by which it must be sent
}

export interface SeasonStats {
  baked: BreadQ;
  flour: number;
  wheat: number;
  wood: number;
  eaten: { bread: number; veg: number };
  hungry: number;
  notes: string[];
  alert?: boolean; // something went wrong this season: skip-ahead stops on its summary
}

export interface SimState {
  version: 4;
  t: number;
  season: number; // absolute season index (0 = spring, year 1)
  rng: number;
  nextId: number;
  villagers: Villager[];
  buildings: Building[];
  families: Family[];
  roads: Road[];
  stock: Stock;
  chronicle: Entry[];
  east: { opinion: number; request: Request | null; married: string | null };
  flags: Record<string, number | boolean | string>;
  bonus: { tools: boolean; seed: boolean };
  stats: SeasonStats;
  totals: { baked: BreadQ; births: number; deaths: number };
  cards: Card[];
  brenDeathT: number;
  pins: number[]; // up to 2 villagers the player follows in the People panel
  policies: Policies;
  burials: number[]; // dead villager ids waiting for burial (services)
  jobOrder: WorkJob[]; // the player's job priority list: the job at the top is filled first
}

// ----- messages -----
export type ToSim =
  | { type: 'start'; save: string | null }
  | { type: 'speed'; value: number }
  | { type: 'skip'; on: boolean }
  | { type: 'place'; kind: Kind; x: number; z: number; rot: number }
  | { type: 'road'; pts: number[] }
  | { type: 'undoRoad' }
  | { type: 'decide'; card: string; option: string }
  | { type: 'quota'; id: number; delta: number }
  | { type: 'sendBread' }
  | { type: 'pin'; id: number } // toggles a pin
  | { type: 'jobOrder'; order: WorkJob[] }
  | { type: 'policy'; key: 'residence' | 'inheritance'; value: string }
  | { type: 'newGame' };

export interface VillagerView {
  id: number;
  name: string;
  familyId: number;
  age: number;
  male: boolean;
  traits: string[];
  job: string;
  skills: Record<Trade, number>; // rounded
  mood: number;
  thought: string;
  notable: boolean; // key person (see roles)
  roles: string[]; // why they are key, e.g. "Head of the Cobbs", "Master baker", "Apprentice baker", "Marriage candidate"
  pinned: boolean;
  apprentice: boolean;
  master: PersonRef | null; // who they learn from
  apprentices: PersonRef[]; // who learns from them
  bornFamily: string | null; // set when they married into another family, e.g. "Cobb"
  sick: boolean;
  hungry: boolean;
  spouse: PersonRef | null;
  parents: PersonRef[];
  children: PersonRef[];
  home: string;
  homeId: number;
  tool: Tool | null;
}

/** A relative or colleague; only living, present people can be opened (selected). */
export interface PersonRef {
  id: number;
  name: string;
  alive: boolean;
  gone: boolean; // left town
}

export interface FamilyView {
  id: number;
  name: string;
  color: string;
  trade: Job;
  headId: number | null;
  members: number[]; // living, present villager ids, oldest first
  houses: number[]; // building ids
  bestSkill: { trade: Trade; skill: number; id: number } | null;
}

export interface UIState {
  t: number;
  season: number;
  speed: number;
  skipping: boolean;
  paused: boolean;
  stock: Stock;
  pop: number;
  mood: number;
  villagers: VillagerView[];
  buildings: Building[];
  families: Family[];
  work: WorkRow[]; // in priority order
  familyViews: FamilyView[]; // only families with living members, largest first
  key: number[]; // key people (ids), most important first: at most 10 plus pins
  roads: Road[];
  chronicle: Entry[];
  east: SimState['east'];
  workers: Record<number, number[]>; // building id -> villager ids
  progress: Record<number, number>; // building id -> current work step progress 0..1
  canSend: boolean;
  policies: Policies;
}

export type FromSim =
  | { type: 'frame'; t: number; ids: Int32Array; pos: Float32Array }
  | { type: 'state'; state: UIState }
  | { type: 'card'; card: Card | null }
  | { type: 'save'; data: string; label: string }
  | { type: 'toast'; text: string };

/** Per-villager floats in the frame buffer: x, z, heading, flags */
export const FRAME_STRIDE = 4;
export const FLAG_VISIBLE = 1;
export const FLAG_NOTABLE = 2;
// carried good code is stored in bits 2..5 (value << 2)
export const CARRY_CODES = { none: 0, bread: 1, flour: 2, wheat: 3, wood: 4, veg: 5, ore: 6, charcoal: 7, iron: 8, tools: 9 } as const;
