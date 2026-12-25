// Shared types between the simulation worker and the main thread.
// Everything in SimState is plain data so it can be saved as JSON.

export type Good = 'wheat' | 'flour' | 'wood' | 'veg' | 'ore' | 'charcoal' | 'iron' | 'stone';
/** Numeric goods kept in the stock and carried (bread and tools are tracked by quality instead). */
export const GOODS: Good[] = ['wheat', 'flour', 'wood', 'veg', 'ore', 'charcoal', 'iron', 'stone'];
/** Bread is tracked by quality: [crude, fine, masterwork]. */
export type BreadQ = [number, number, number];
export type Kind = 'house' | 'storehouse' | 'field' | 'mill' | 'bakehouse' | 'woodcutter'
  | 'diggings' | 'charcoal' | 'bloomery' | 'smithy' | 'silvermine' | 'quarry' // tools chain, silver and stone (src/sim/industry.ts)
  | 'well' | 'cemetery' | 'healer' // services (src/sim/services.ts)
  | 'shrine' | 'chapel' | 'green' // faith and festivals (src/sim/faith.ts)
  | 'market' // market day: families' stalls (src/sim/market.ts)
  | 'brewhouse' | 'tavern' // ale and the tavern (src/sim/tavern.ts)
  | 'drillyard' // the training ground (src/sim/drill.ts)
  | 'palisade' | 'watchtower' | 'barracks' // defences (src/sim/walls.ts; barracks: drill.ts)
  | 'granary' | 'firepost' // food keeping and fire (granary: sim.ts spoilage; firepost: src/sim/fire.ts)
  | 'camp'; // where the settlers live and keep their goods until houses and a storehouse go up
export type Job = 'baker' | 'miller' | 'farmer' | 'woodcutter' | 'builder' | 'gardener' | 'child' | 'envoy'
  | 'digger' | 'burner' | 'smelter' | 'smith' // tools chain
  | 'gravedigger' | 'healer' // services
  | 'trader' // carries goods to and from Eastmere (trade.ts)
  | 'miner' // silver mine
  | 'priest' // chapel (faith.ts)
  | 'carter' // moves goods between the stores and the workshops (carting.ts)
  | 'brewer' | 'taverner' // ale and the tavern (tavern.ts)
  | 'quarrier' // the quarry (industry.ts)
  | 'soldier'; // the barracks (drill.ts): full-time men-at-arms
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
  stone: number; // cut stone from the quarry (stone walls)
  bread: BreadQ;
  tools: BreadQ; // spare tools in store by quality [crude, fine, masterwork]
  ale?: number; // casks of ale (tavern.ts)
}

export interface Carry {
  wheat?: number;
  flour?: number;
  wood?: number;
  veg?: number;
  ore?: number;
  charcoal?: number;
  iron?: number;
  stone?: number;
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
export type WorkJob = 'priest' | 'healer' | 'baker' | 'miller' | 'farmer' | 'woodcutter' | 'builder' | 'gravedigger' | 'smith' | 'smelter' | 'burner' | 'digger' | 'miner' | 'carter' | 'brewer' | 'taverner' | 'soldier' | 'quarrier';
// Every workplace stands idle when it has nothing to do (enough in store, or nothing to work with),
// so its workers drop down the list; whoever is left tends their gardens.
export const DEFAULT_JOB_ORDER: WorkJob[] = ['priest', 'healer', 'soldier', 'taverner', 'gravedigger', 'builder', 'farmer', 'baker', 'miller', 'brewer', 'carter', 'woodcutter', 'smith', 'smelter', 'burner', 'digger', 'quarrier', 'miner'];
/** One row of the Work list: workers now and places that want workers. */
export interface WorkRow { job: WorkJob; workers: number; places: number; shown: boolean; keep: boolean } // shown: the town has this kind of work at all

export interface Policies {
  residence: 'husband' | 'wife' | 'larger'; // whose family a married couple joins
  inheritance: 'seniority' | 'eldestChild' | 'eldestSon'; // who becomes head of a family (and keeps the family house)
  wages: 'low' | 'fair' | 'generous'; // what the treasury pays workers each season (economy.ts)
  prices: 'cheap' | 'fair' | 'dear'; // what the town's store charges families for food, firewood and tools (economy.ts)
  toll?: 'none' | 'low' | 'high'; // the town's cut of every stall sale on market day (market.ts)
  tax: 'none' | 'low' | 'high' | 'wealth'; // hearth tax per household per year, or a tithe on wealth
  relief: 'yes' | 'no'; // the treasury buys food for families who can't pay
  changedYear: number; // laws can change once a year
}
export type PolicyKey = 'residence' | 'inheritance' | 'wages' | 'prices' | 'tax' | 'relief' | 'toll';

// ------------------------------------------------------------------ money (GAME_DESIGN 11.10.3)
/** Goods with a market price, in silver (◎) per unit. bread0..2 = crude/fine/masterwork; tool0..2 likewise. */
export type PriceGood = 'wheat' | 'flour' | 'veg' | 'wood' | 'ore' | 'charcoal' | 'iron' | 'bread0' | 'bread1' | 'bread2' | 'tool0' | 'tool1' | 'tool2';
/** Treasury money flows last season, signed from the treasury's side (+ in, − out). */
export interface Ledger { wages: number; food: number; firewood: number; tools: number; tax: number; relief: number; market: number; trade: number; mined: number; gifts?: number; rent?: number; houses?: number; festival?: number; tavern?: number }
/** Goods that can be traded with Eastmere. */
export type TradeGood = 'wheat' | 'flour' | 'bread' | 'veg' | 'wood' | 'ore' | 'iron' | 'tools';
/** A standing order: qty > 0 buy from Eastmere, < 0 sell to Eastmere. A trader carries it on the next trip. */
export interface TradeOrder { good: TradeGood; qty: number }
export interface TradeState {
  orders: TradeOrder[];
  traderId: number | null; // villager on the road now
  nextTrip: number; // sim time of the next possible trip
  log: string[]; // last few trips, newest last, for the panel
}
export interface TradeRow { good: TradeGood; label: string; buy: number; sell: number; have: number; order: number; mkt: 'high' | 'low' | null }
export interface TradeView { rows: TradeRow[]; trader: string | null; note: string }

export interface FieldState {
  planted: number; // 0..1 planting progress this year
  tended: number; // work-seconds of tending
  yieldTotal: number; // wheat set at autumn start
  remaining: number; // wheat left to harvest
}

/** A tree in a woodcutter's stand: g grows 0..1; cut counts trips since it was felled (0 = standing); sp the species. */
export interface StandTree { x: number; z: number; g: number; cut: number; sp: number }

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
  ownerId?: number | null; // houses: the family that owns it (null/undefined: the town) (property.ts)
  inp: { wheat: number; flour: number; wood: number; ore?: number; charcoal?: number; iron?: number };
  out: { flour: number; bread: BreadQ; goods?: Partial<Record<Good, number>>; tools?: BreadQ };
  field: FieldState | null;
  lastWork: number; // game time of last work, for animation
  made: number; // lifetime output
  status: string;
  water?: boolean; // houses: a well is in reach (services)
  graves?: Grave[]; // cemeteries
  /** Woodcutters: the stand of trees they fell and replant (woodland.ts). */
  stand?: StandTree[];
  traders?: number; // market: Eastmere traders here today (market.ts)
  yard?: import('./yards').Yard; // houses: the family's backyard (yards.ts)
  rich?: number; // mines: how rich the ground under it is, 0..1 (geology.ts; set when placed)
  tally?: import('./production').GoodCount; // made this season (production.ts)
  lastTally?: import('./production').GoodCount; // made last season
  cartWait?: number; // workshops: game time it started waiting for a carter (carting.ts)
  timeNow?: import('./carting').TimeUse; // workshops: its workers' time this season: working, fetching, waiting
  timeLast?: import('./carting').TimeUse; // the same, last season
  stone?: number; // palisade: rebuilding in stone, 0..1 (1 = stone walls; the stakes stand until then) (walls.ts)
  ring?: number[]; // palisade: the line of stakes, a closed polygon (flat world x,z) (walls.ts)
  gates?: number[]; // palisade: gates as [from, to] distances along the ring
  wet?: number[]; // palisade: gaps where the river runs
  work?: number; // work to build, when not the kind's own (the palisade: by its length)
}

export type Step =
  | { t: 'walk'; x: number; z: number }
  | { t: 'work'; b: number; secs: number; op: WorkOp; tree?: number }
  | { t: 'take'; from: number | 'stock'; want: Carry }
  | { t: 'put'; to: number | 'stock' }
  | { t: 'wait'; secs: number; hide?: boolean }
  | { t: 'enter' }
  | { t: 'exit' }
  | { t: 'away'; secs: number }
  | { t: 'depart' };

export type WorkOp = 'batch' | 'build' | 'plant' | 'tend' | 'harvest' | 'chop' | 'garden'
  | 'dig' | 'digpile' | 'burn' | 'smelt' | 'forge' // tools chain (digpile: onto the diggings' pile, for the carters)
  | 'mine' | 'refine' // silver
  | 'bury' | 'heal' | 'tend-graves' // services
  | 'pray' | 'brew' | 'serve' | 'drink' | 'drill' | 'guard'; // faith
/** Work done indoors: the worker is hidden while doing it. */
export const INDOOR_OPS: WorkOp[] = ['batch', 'smelt', 'forge', 'heal', 'refine', 'pray'];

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
  drill?: number; // 0..100: practice at the training ground (src/sim/drill.ts)
  tool: Tool | null; // workers without a tool are slow
  wage: number; // silver earned last season
  bornT: number; // game time of birth (for children born in game)
}

export interface Family {
  id: number;
  name: string;
  color: string;
  trade: Job;
  headId: number | null; // head of the family; passes to the eldest adult when they die
  purse: number; // the family's silver (it belongs to the family, not a person)
  garden: number; // vegetables the family grew this season (sold on market day)
  earned: number; spent: number; // last season, for the Families tab
  renown?: number; // standing earned by feasts and gifts; fades slowly (power.ts)
  branchOf?: number; // the family this one split from (lineage.ts)
  favor?: number; // −50..50: how the family feels about the town's leadership and laws (power.ts)
  origin?: TownId; // captives (captives.ts): the town they were taken from, until they count as townsfolk
  loyalty?: number; // 0..100: captives' loyalty to the town (rises with marriage, faith, fair treatment and years)
  bonded?: boolean; // captives kept as bonded labour: they work without wages
  since?: number; // season the family came to the town
  backer?: TownId; backedTo?: number; // a neighbour's silver in the family's purse (region.ts meddling), until that season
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

/** A request a family made of the town and the town promised (ambitions.ts). */
export interface FamilyAsk {
  id: number; familyId: number;
  kind: 'well' | 'house' | 'build' | 'law';
  target: string; // house id (well), building kind (build), 'key:value' (law)
  count: number; // what there was when asked (houses of the family, buildings of the kind)
  label: string;
  until: number; // season index by which it must be done
}

/** A loan between families (finance.ts). */
export interface Loan { lender: number; borrower: number; owed: number; late: number; since: number }

export type GovType = 'chieftain' | 'lord' | 'council' | 'commune' | 'tyrant' | 'guild' | 'oligarchy' | 'assembly' | 'elected' | 'theocracy';

// ---- the region (region.ts): neighbouring towns, envoys, pacts
export type TownId = 'eastmere' | 'wulfstead' | 'brackwater' | 'coldridge';
export type EnvoyAim = 'gift' | 'trade' | 'marriage' | 'defence' | 'tribute' | 'stir' | 'pretender'; // stir, pretender: meddling in their town
export interface Ruler { name: string; female: boolean; age: number; traits: string[]; since: number }
export interface Neighbour {
  id: TownId; name: string; dir: string; x: number; y: number; days: number;
  gov: GovType; leader: Ruler; heir: Ruler | null; families: string[];
  pop: number; food: number; wealth: number; unrest: number;
  opinion: number; grudge: number;
  /** Pacts: the season each runs to (marriage: while it holds); tribute: ◎ a season, + paid to us, − paid by us. */
  pacts: { trade?: number; marriage?: boolean; defence?: number; tribute?: number; tributeTo?: number; vassal?: number }; // vassal: sworn to us until that season (pays tribute, sends men)
  ours?: boolean; // its ruler was put in the seat with our silver (a pretender we backed)
  deeds?: { text: string; d: number; until: number }[]; // what we did that they remember (opinion reasons, fading)
  plan: { kind: 'war' | 'demand'; due: number } | null;
  calm?: number; // no new threats before this season
  news: string[];
}
export interface Envoy { town: TownId; aim: EnvoyAim; who: number; phase: 'out' | 'held' | 'back'; result?: string; heldSince?: number }
export interface RegionState { towns: Neighbour[]; envoys: Envoy[]; lastGift?: Partial<Record<TownId, number>>; raidFx?: { town: TownId; x: number; z: number; t: number } }
export interface AimView { aim: EnvoyAim; label: string; ok: boolean; why: string; odds?: string }
export interface NeighbourView {
  id: TownId; name: string; dir: string; x: number; y: number; days: number;
  gov: string; title: string; leader: Ruler; heir: Ruler | null; families: string[];
  pop: number; soldiers: number; food: string; mood: string; opinion: number; attitude: string; why: [number, string][]; // why they think what they do of us
  pacts: string[]; plan: string | null; envoy: string | null; news: string[]; aims: AimView[]; war: string | null; // why war can't be declared, or null
}
export interface RegionView { towns: NeighbourView[]; levy: number; march?: { town: TownId; frac: number; days: number; men: number };
  siege?: { town: TownId; day: number; of: number; men: number; ask: number; canPay: boolean; ram: boolean; ladders: number };
  raid?: { town: TownId; x: number; z: number; age: number }; // raiders in the town just now (drawn by render/army.ts)
  walls?: { built: number; share: number; walled: boolean; outside: number; length: number; gates: number; stone: number | null; stoneNeed: number } | null; envoys: { id: number; name: string; traits: string[]; score: number }[] }

// ---- war (war.ts): one war at a time; a battle on three lanes
export type UnitKind = 'levy' | 'archers' | 'warriors' | 'allies';
export type Order = 'advance' | 'hold' | 'flank' | 'retreat';
export type Terrain = 'open' | 'hill' | 'forest' | 'ford' | 'wall' | 'gate';
export interface Unit {
  id: number; side: 0 | 1; kind: UnitKind; name: string; lane: number | null; x: number;
  men: number; max: number; morale: number; q: number; order: Order; state: 'ok' | 'broken' | 'fled';
  captain: string; captainId: number | null; fallen?: boolean; ability: string | null; used: boolean; boostT?: number;
  members: number[]; down: number; caught: number; luck?: number; toLane?: number; laneT?: number; warned?: boolean; target?: number;
}
export interface Battle {
  name: string; t: number; sunset: number; lanes: Terrain[]; units: Unit[]; paused: boolean; msg: string; seed: number;
  over: null | { winner: 0 | 1; why: string }; home: 0 | 1; // home: the side defending its own ground
  gear?: { stone: boolean; ram: boolean; ladders: number }; // an assault on the walls: stone or stakes, and the siege works they built
}
export interface WarResult { winner: 0 | 1; lines: string[]; killed: string[]; wounded: string[]; taken: string[]; theirLoss: number; captives: number }
export interface War {
  town: TownId; attacker: 0 | 1; phase: 'march' | 'siege' | 'preview' | 'battle' | 'after';
  walls?: boolean; // the battle is an assault on the palisade (lanes: wall, gate, wall)
  deserters?: number[]; // captive men who went over to their homeland (captives.ts)
  siege?: { day: number; of: number; ram?: boolean; ladders?: number }; // ram and ladders: siege works, built while they wait // days camped outside, and how long their supplies last
  exempt: number[]; ask: number;
  arrive?: number; from?: number; // march: when the army set out and when it reaches the town (sim time)
  mercs?: { men: number; price: number; hired: boolean };
  battle: Battle | null; result?: WarResult; atRisk: { id: number; name: string; why: string }[]; odds: string;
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

/** Market day's books for the season (market.ts): who made fine things, home wares on hand, what each stall took. */
export interface MarketState {
  made: Partial<Record<'bread1' | 'bread2' | 'tool1' | 'tool2', Record<number, number>>>;
  wares: Record<number, number>;
  sold: Record<number, { take: number; goods: Record<string, number> }>;
  veg?: Record<number, number>;
  tollFood?: number;
}
export interface MarketReport {
  season: number; stalls: { fam: number; name: string; goods: string; take: number }[]; sales: number; toll: number;
  waresPrice: number; waresOffered: number; waresSold: number; traders?: number; tradersBought?: number; leftoverVeg: number; storeBought: number;
}

export interface SimState {
  version: 5;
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
  region?: RegionState;
  war?: War | null;
  flags: Record<string, number | boolean | string>;
  power?: { rulerId: number | null; since: number }; // the ruling family (power.ts)
  gov?: { type: GovType; since: number; pending?: { key: PolicyKey; value: string; season: number }; lordHead?: number }; // government (gov.ts)
  influence?: number; // the player's political voice, ✦ (gov.ts)
  zones?: Zone[]; // housing zones (housing.ts)
  housing?: HousingState; // plots families are building on, displaced families, overtakes (housing.ts)
  fires?: { b: number; heat: number; since: number }[]; // buildings on fire (fire.ts)
  wear?: string; // desire-path wear grid: 'r1:' + base64 of the N*N wear bytes, zero runs coded (paths.ts)
  stage?: number; // 0 camp, 1 hamlet, 2 village, 3 town (progress.ts); old saves: 3
  lastSummary?: Card; // the last routine season summary (shown on request, doesn't stop the game)
  market?: MarketState;
  tavern?: { served: number; takings: number; visits: Record<number, number> };
  tavernLast?: { served: number; takings: number; regulars: number };
  homeOwed?: Record<number, number>; // silver the store owes families for goods from their yards (yards.ts)
  forgeWork?: Record<number, number>; // cottage forges: progress toward the next tool
  marketLast?: MarketReport;
  festival?: { tradition: number; mood: number; kept: number; until?: number }; // until: game time the town is gathered on the green // harvest festival: years kept running, mood glow (faith.ts)
  loans?: Loan[]; // debts between families (finance.ts)
  asks?: FamilyAsk[]; // promises the town made to families (ambitions.ts)
  ties?: Record<string, number>; // 'a-b' (a < b) → −100..100: alliance ≥ 40, feud ≤ −40 (kinship.ts)
  unrest?: { level: number; stage: number; why: string[]; strike?: number; nextRise?: number; nextPetition?: number; nextStrike?: number }; // the commons (unrest.ts)
  bonus: { tools: boolean; seed: boolean };
  stats: SeasonStats;
  totals: { baked: BreadQ; births: number; deaths: number };
  prodNow?: import('./production').GoodCount; // made so far this season (production.ts)
  prodStart?: import('./production').GoodCount; // held at the start of this season
  prodHist?: import('./production').ProdSeason[]; // the last four seasons
  cards: Card[];
  brenDeathT: number;
  pins: number[]; // up to 2 villagers the player follows in the People panel
  policies: Policies;
  burials: number[]; // dead villager ids waiting for burial (services)
  jobOrder: WorkJob[]; // the player's job priority list: the job at the top is filled first
  /** Jobs that keep one worker at each workplace whatever their place in the list (staffing.ts). */
  keepOne?: WorkJob[];
  /** Wood in store each morning, the last few days (staffing.ts). */
  woodDays?: number[];
  treasury: number; // the town's silver
  prices: Record<PriceGood, number>;
  ledger: Ledger; // last season
  unpaid: number; // seasons in a row the treasury couldn't pay full wages
  trade: TradeState;
}

// ----- messages -----
export type ToSim =
  | { type: 'start'; save: string | null }
  | { type: 'speed'; value: number }
  | { type: 'skip'; on: boolean }
  | { type: 'place'; kind: Kind; x: number; z: number; rot: number }
  | { type: 'road'; pts: number[] }
  | { type: 'undoRoad' }
  | { type: 'saveNow' }
  | { type: 'zone'; x: number; z: number; w: number; d: number; rot: number }
  | { type: 'unzone'; id: number }
  | { type: 'demolish'; id: number }
  | { type: 'eraseRoad'; x: number; z: number }
  | { type: 'decide'; card: string; option: string }
  | { type: 'quota'; id: number; delta: number }
  | { type: 'sendBread' }
  | { type: 'pin'; id: number } // toggles a pin
  | { type: 'jobOrder'; order: WorkJob[] }
  | { type: 'keepOne'; job: WorkJob; on: boolean }
  | { type: 'trade'; good: TradeGood; qty: number } // adds to (or with qty 0 clears) the standing order for a good
  | { type: 'policy'; key: PolicyKey; value: string }
  | { type: 'gov'; act: 'calm' | 'council' | 'assembly' }
  | { type: 'envoy'; town: TownId; aim: EnvoyAim; who: number }
  | { type: 'palisade'; stone?: boolean } // stone: rebuild the palisade in stone
  | { type: 'freeFamily'; id: number } // free a bonded captive family (captives.ts)
  | { type: 'war'; act: 'fight' | 'hire' | 'sally' | 'pay' | 'yield' | 'exempt' | 'order' | 'ability' | 'commit' | 'auto' | 'pause' | 'close' | 'declare'; id?: number; v?: string; town?: TownId }
  | { type: 'newGame' };

export interface VillagerView {
  id: number;
  name: string;
  familyId: number;
  age: number;
  male: boolean;
  traits: string[];
  job: string;
  role: Job | null; // what they do (an apprentice: their master's trade), for how they are drawn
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
  wage: number; // silver earned last season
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
  purse: number; tier: 'poor' | 'comfortable' | 'rich'; net: number; // net = earned − spent last season
  standing: number; favor: number; seat: 'ruler' | 'council' | null; allies: number[]; feuds: number[]; owns: number; rents: number; // houses owned; houses let to others
  ambition: string; promises: [string, number][];
  captive?: { from: string; loyalty: number; bonded: boolean; why: string[] }; backer?: string;
  owes: [number, number][]; lent: [number, number][]; // [family id, silver] (finance.ts) // what the family cares for; open promises [label, seasons left]
}

export interface UIState {
  drill?: { men: number; avg: number; archers: number; next: string };
  t: number;
  season: number;
  speed: number;
  skipping: boolean;
  paused: boolean;
  stock: Stock;
  pop: number;
  forecast: import('./economy').YearForecast | null;
  prod: { now: import('./production').GoodCount; held: import('./production').GoodCount; hist: import('./production').ProdSeason[] };
  money: { delta: number; lasts: number | null; last: Partial<Ledger>; held: Record<'poor' | 'comfortable' | 'rich', [number, number]>; imports: number; leftSilver: number };
  steward: { issues: StewardIssue[]; aim: StewardAim | null };
  settling: boolean;
  zones: Zone[]; // housing zones
  housing: HousingView; // what the housing team wants the UI to show (plots, prices, who is looking)
  stage: { n: number; label: string; locked: Partial<Record<Kind, string>>; lawsLocked: Partial<Record<PolicyKey, string>>; tithe: boolean; politics: boolean }; // a new game: waiting for the player to choose where the camp goes
  lastSummary: Card | null;
  fires: { b: number; heat: number }[]; // what is burning, heat 0..1 (1: burned down)
  tavern: { ale: number; now: number; last: { served: number; takings: number; regulars: number } | null; talk: string; keep: number; price: number };
  market: { last: MarketReport | null; toll: number; built: boolean; nextIn: number; today: boolean; ready: { name: string; goods: string }[] };
  faith: { priest: string | null; festivalYears: number; festivalMood: number; devout: number };
  mood: number;
  villagers: VillagerView[];
  buildings: Building[];
  families: Family[];
  work: WorkRow[]; // in priority order
  treasury: number; prices: Record<PriceGood, number>; ledger: Ledger; trade: TradeView; wagesDue: number; // next season's wage bill
  council: { id: number; seat: 'ruler' | 'council'; standing: number }[]; rulerSince: number;
  unrest: { level: number; stage: number; why: string[]; strike: boolean };
  gov: { type: GovType; label: string; desc: string; since: number; influence: number; lawCosts: Record<string, Record<string, number>>; calmCost: number; reformCost: number; assemblyCost: number; pending: string | null };
  lawReactions: Record<string, Record<string, [number, number][]>>; // law key → option → [family id, −1|0|1] per council seat
  familyViews: FamilyView[]; // only families with living members, largest first
  key: number[]; // key people (ids), most important first: at most 10 plus pins
  roads: Road[];
  chronicle: Entry[];
  east: SimState['east'];
  region?: RegionView;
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
  | WearMsg
  | { type: 'toast'; text: string }
  | { type: 'moments'; list: Moment[] }
  | { type: 'war'; war: War | null };

/** Per-villager floats in the frame buffer: x, z, heading, flags */
export const FRAME_STRIDE = 4;
export const FLAG_VISIBLE = 1;
export const FLAG_NOTABLE = 2;
/** A trader on the road to or from Eastmere pulls a handcart (bit 6; the carried good uses bits 2..5). */
export const FLAG_CART = 64;
/** Children (under 8) and youths (8 to 13) are drawn smaller (bits 7 and 8). */
export const FLAG_CHILD = 128;
export const FLAG_YOUTH = 256;
/** Working outdoors on the spot (bits 9..10): how it looks, so the town can show the motion. */
export const WORK_SHIFT = 9;
export const WORK_SWING = 1; // chopping, hammering, picking at ore
export const WORK_STOOP = 2; // planting, tending, harvesting, gardening
export const WORK_DIG = 3; // digging with a spade (graves)
/** What each outdoor work op looks like (ops not listed show no motion). */
export const WORK_LOOK: Partial<Record<WorkOp, number>> = {
  build: WORK_SWING, chop: WORK_SWING, drill: WORK_SWING, mine: WORK_SWING, dig: WORK_SWING, burn: WORK_STOOP,
  plant: WORK_STOOP, tend: WORK_STOOP, harvest: WORK_STOOP, garden: WORK_STOOP, 'tend-graves': WORK_STOOP, bury: WORK_DIG,
};

/** A moment in someone's life, shown as a bubble over them in the town (not saved; sent once, as it happens). */
export interface Moment {
  at: { v: number } | { b: number } | { x: number; z: number };
  text: string;
  icon: string; // a name from src/ui/icons.ts
  tone: 'joy' | 'sad' | 'news';
}
// carried good code is stored in bits 2..5 (value << 2)
export const CARRY_CODES = { none: 0, bread: 1, flour: 2, wheat: 3, wood: 4, veg: 5, ore: 6, charcoal: 7, iron: 8, tools: 9, stone: 10 } as const;

// ---- The steward: what's happening and what to do (computed in the worker, shown in the side panel)
export type StewardAct =
  | { kind: 'build'; what: Kind }
  | { kind: 'tab'; tab: 'work' | 'laws' | 'money' | 'fam' }
  | { kind: 'trade' }
  | { kind: 'region'; town?: TownId }
  | { kind: 'building'; id: number }
  | { kind: 'zone' } // open the housing-zone tool (UI team handles it)
  | { kind: 'keep'; job: WorkJob } // always keep one worker in this job
  | { kind: 'jobtop'; job: WorkJob }; // move this job to the top of the Work list
export interface StewardIssue { id: string; level: 'bad' | 'warn' | 'tip'; text: string; why: string; act?: StewardAct }
export interface StewardAim { text: string; why: string; progress: number; act?: StewardAct; n: number; of: number; checks?: { text: string; done: boolean; act?: StewardAct }[] }

// ---- CONTRACT (studio split, 2026-12-24): shared between the housing, paths and UI teams. Change only by agreement.
/** A housing zone the player marks out: families choose plots inside it and build, buy or rent their own houses (housing.ts). */
export interface Zone { id: number; x: number; z: number; w: number; d: number; rot: number }
/** Desire paths (paths.ts): how worn each 1 m cell is, 0..255. Sent to the main thread now and then, not in every state. */
export interface WearMsg { type: 'wear'; n: number; data: Uint8Array }
/** Housing summary for the UI (housing.ts fills it; the UI shows it). */
export interface HousingView {
  /** Families looking for a home, and why (crowded, newlyweds, newcomers). */
  seeking: { familyId: number; why: string }[];
  /** Plots claimed in zones: who is building there and how far along. */
  plots: { zoneId: number; x: number; z: number; rot: number; familyId: number | null; built: number }[];
  /** One line for the UI to show near the zone tool, e.g. "3 families want land: zone more". */
  note: string;
  /** Free house plots left in all zones (added by the housing team). */
  free?: number;
  /** Families waiting because the store is short of timber (each house takes 20). */
  waitingTimber?: number;
}
/** A plot a family has claimed in a zone and is building on (housing.ts). */
export interface HousePlot {
  key: string; // 'f<familyId>' whole family, 'v<villagerId>' a couple moving out
  bId: number; // the house construction site
  familyId: number;
  movers: number[] | null; // who moves in when it is finished (null: the whole family, wherever it is lodging)
  why: string; // why they needed a home
  zoneId: number;
  paid: number; // silver the family paid for timber and land (0: the town built it and owns it)
  where: string; // "near the bakehouse"
  since: number; // season index
}
export interface HousingState {
  plots: HousePlot[];
  displaced: number[]; // families turned out of their house, lodging with kin or at the camp until they find a home
  nextOust: number; // season index before which no family pushes another out
  tried?: number; // season of the last overtake roll (one a season)
  built: number; // houses families have built (lifetime)
  ousted: number; // families displaced (lifetime)
}
