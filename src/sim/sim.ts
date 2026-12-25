// The town simulation. Runs inside a Web Worker; the main thread only draws and sends commands.
import { raisePalisade, wallSpot, wallsSeason, stoneWork, buildStone, stoneWalls } from './walls';
import { captiveView, captivesSeason, decideCaptives, freeFamily } from './captives';
import { drillSeason, drillView, drillWork, eveningDrill, planSoldier, soldierWork } from './drill';
import { arrive, decideWar, warDaily, warAct, warHolds, warTick } from './war';
import { decideRegion, envoyHome, regionDaily, regionLoad, regionNewGame, regionSeason, regionView, sendEnvoy } from './region';
import { eveningTavern, tavernView, brewhouseIdle, tavernSeason, drink, eveningAle, planTavern, tavernMood, tavernWork } from './tavern';
import { eveningChore, updateYards, workYard } from './yards';
import { marketMorning, marketView, noteGarden, noteMade, planMarket } from './market';
import { keepList, noteDay, woodShort } from './staffing';
import { chopTree, growStands, pickTree, treeWorkSpot } from './woodland';
import { CART_MAX, SHELF, carterPlaces, carterPut, carting, delivered, hasWorkshops, planCarter, timeUse, waitForCarter } from './carting';
import { closeProd, held, tally } from './production';
import { MINE_ORE, ORE_MIN, siteOre } from './geology';
import { fireDuty, fireTick, fireView } from './fire';
import {
  BAKE, BUILDABLE, CANDIDATES, CARRY_MAX, CHOP, DAY_SECS, DAYS_PER_SEASON, DEFS, EAST_EDGE, EAST_FAMILY, FIELD,
  EAT, GARDEN_PER_HOUSE, GRANARY_CAP, GRANARY_SLOW, MILL, SPOIL, QUERN, SEASONS, SEASON_SECS, START_FAMILIES, START_ROADS, START_STOCK,
  START_VILLAGERS, TRAITS, WINTER_WOOD_PER_HOUSE, EAST_REQUESTS, ALLIANCE_WHEAT, WORK_END, WORK_START, JOB_TRADE, LIFE, front, snapRot, toWorldAt,
} from './data';
import {
  CRAFTS, LAWS, afterLoss, babyName, crowded, decidePeople, famName, inheritTraits, keyInfo, noSkills, seasonLearning, setPolicy, spring,
  updateHeads, claimHouse, moveTo as movePeople, type KeyInfo,
} from './people';
import { Grid, N } from './grid';
import type { PolicyKey,
  BreadQ, Building, Card, Carry, FamilyView, FromSim, Job, Kind, PersonRef, SeasonStats, SimState, Step, ToSim, UIState, Villager, VillagerView,
} from './types';
import { DEFAULT_JOB_ORDER, GOODS, INDOOR_OPS, TRADES, type WorkJob, type WorkOp, type WorkRow } from './types';
import { birthFactor, economyMood, economyNewGame, economySeason, eatSeason, familyTier, forecastYear, moneyView, striking, wagePace, wagesDue } from './economy';
import { commonsStriking, decideUnrest, unrestMood, unrestNewGame, unrestSeason, commons } from './unrest';
import { allies, feuds } from './kinship';
import { AMBITION_LABEL, ambitionOf, asksSeason, decideAsk, promisesFor } from './ambitions';
import { propertyNewGame } from './property';
import { debtsOf } from './finance';
import { retired } from './care';
import { POLITICS_STAGE, STAGES, WEALTH_TITHE_STAGE, kindUnlocked, lawStage, lawUnlocked, progressCheck, stage, unlockStage } from './progress';
import { decideHousing, housingBuilt, housingMood, housingLoad, housingNewGame, housingSeason, housingTick, housingView, landForNewcomers, newcomerSite, placeZone, removeZone } from './housing';
import { pathsBeforeSave, pathsLoad, pathsNewGame, pathsStep, pathsTick } from './paths';
import { stewardAim, stewardIssues, stewardSeason } from './steward';
import { decideFaith, devout, faithMood, faithNewGame, faithSeason, planPriest, priestOf } from './faith';
import { GOV, ASSEMBLY_COST, CALM_COST, REFORM_COST, callAssembly, calmCommons, callCouncil, decideGov, govMood, govNewGame, govSeason, lawCost } from './gov';
import { council, powerMood, powerNewGame, powerSeason, reaction, stance, standing } from './power';
import { tradeArrived, tradeNewGame, tradeOrder, tradeTick, tradeView } from './trade';
import { bestSmith, fetchTool, industryIdle, industryNewGame, industrySeason, industryWork, planIndustry, toolFactor } from './industry';
import {
  assignServices, healthFactor, onDeathServices, planService, serviceMood, servicesNewGame, servicesSeason, serviceWork,
} from './services';

/** Staffs a building: (building or null for home-based work, job, how many, people who must be included). */
export type Fill = (b: Building | null, job: Job, n: number, forced?: Villager[]) => void;
import { CARRY_CODES, FLAG_CART, FLAG_CHILD, FLAG_NOTABLE, FLAG_VISIBLE, FLAG_YOUTH, FRAME_STRIDE, WORK_LOOK, WORK_SHIFT } from './types';
import type { Moment } from './types';

const QUALITY = ['crude', 'fine', 'masterwork'];
const qName = (skill: number) => QUALITY[skill >= 75 ? 2 : skill >= 40 ? 1 : 0];
const MAX_BUILDERS = 3;
/** Mills and woodcutters stop (their workers move down the Work list) with this much in store. */
const FLOUR_ENOUGH = 150, WOOD_ENOUGH = 150, WHEAT_ENOUGH = 300;
const emptyStats = (): SeasonStats => ({ baked: [0, 0, 0], flour: 0, wheat: 0, wood: 0, eaten: { bread: 0, veg: 0 }, hungry: 0, notes: [] });
const breadSum = (b: BreadQ) => b[0] + b[1] + b[2];
/** A short stop inside a building (storehouse, workshop): the villager disappears through the door. */
const INSIDE: Step = { t: 'wait', secs: 1.5, hide: true };

export class Sim {
  s!: SimState;
  grid = new Grid();
  speed = 1;
  skip = false; // fast-forward until something needs the player
  private skipFrom = 0;
  private warnedSeason = -1;
  private index = new Map<number, Villager>();
  private keyCache: KeyInfo | null = null;

  constructor(private post: (m: FromSim, transfer?: Transferable[]) => void) {}

  // ---------------------------------------------------------------- setup
  newGame() {
    const s: SimState = {
      version: 5, t: DAY_SECS * 0.18, season: 0, rng: (Math.random() * 2 ** 31) | 0, nextId: 1,
      villagers: [], buildings: [], families: START_FAMILIES.map((f) => ({ ...f, headId: null, purse: 0, garden: 0, earned: 0, spent: 0 })), roads: [],
      stock: { ...START_STOCK, bread: [...START_STOCK.bread] as BreadQ, tools: [...START_STOCK.tools] as BreadQ },
      chronicle: [], east: { opinion: 40, request: null, married: null },
      flags: { gardenWork: 0 }, bonus: { tools: false, seed: false }, stats: emptyStats(),
      totals: { baked: [0, 0, 0], births: 0, deaths: 0 }, cards: [], brenDeathT: 0, pins: [],
      policies: { residence: 'husband', inheritance: 'seniority', wages: 'fair', prices: 'fair', tax: 'low', relief: 'yes', toll: 'low', changedYear: 0 }, burials: [], jobOrder: [...DEFAULT_JOB_ORDER],
      treasury: 0, prices: {} as SimState['prices'], ledger: { wages: 0, food: 0, firewood: 0, tools: 0, tax: 0, relief: 0, market: 0, trade: 0, mined: 0 }, unpaid: 0,
      trade: { orders: [], traderId: null, nextTrip: 0, log: [] },
    };
    this.s = s;
    this.index.clear();
    // No town yet: only the road east to Eastmere. The families arrive with a cart; the player picks where they settle.
    s.roads.push({ id: s.nextId++, pts: [...START_ROADS[0]] });
    s.flags.settled = false;
    s.stage = 0;
    s.cards.push({
      id: 'intro', kind: 'intro', title: 'Five families and a cart',
      body: `<p>Five families have come down the east road with everything they own on one cart: grain, seed, a few tools, timber for houses. You are the town they will build. Families live, work, age and die; the town goes on.</p>
        <p><b>Old Bren Ashford</b> is 58 and the only one who knows how to bake fine bread. When he dies, his craft dies with him, unless someone has learned it.</p>
        <p>First, <b>choose where to settle</b>: near the road, with woods for timber and open ground for fields.</p>
        <p class="dim">One finger pans, pinch zooms, twist rotates. Tap anyone to see their life.</p>`,
      options: [{ id: 'ok', label: 'Choose where to settle' }],
    });
    industryNewGame(this);
    economyNewGame(this);
    tradeNewGame(this);
    regionNewGame(this);
    powerNewGame(this);
    unrestNewGame(this);
    propertyNewGame(this);
    govNewGame(this);
    faithNewGame(this);
    servicesNewGame(this);
    housingNewGame(this);
    pathsNewGame(this);
    this.rebuildGrid();
  }

  /** The player chose where the camp goes: the families unload the cart and the town begins. */
  settle(x: number, z: number, rot: number) {
    const s = this.s;
    if (s.flags.settled !== false) return;
    const { w, d } = DEFS.camp;
    rot = snapRot(rot);
    if (!this.grid.footFree(x, z, w, d, rot)) { this.toast("Can't settle there."); return; }
    const camp = this.makeBuilding('camp', x, z, rot);
    camp.built = 1;
    camp.name = 'The camp';
    camp.history = `Where five families unloaded their cart in the spring of Year 1.`;
    s.flags.settled = true;
    const keyToId: Record<string, number> = {};
    for (const sv of START_VILLAGERS) keyToId[sv.key] = s.nextId++;
    for (const sv of START_VILLAGERS) {
      const v = this.makeVillager(keyToId[sv.key], sv.name, sv.fam, sv.male, sv.age, camp.id);
      const [dx, dz] = this.door(camp); v.x = dx + (this.rand() - 0.5) * 6; v.z = dz + this.rand() * 3;
      v.traits = sv.traits;
      Object.assign(v.skills, sv.skills ?? {});
      v.spouseId = sv.spouse ? keyToId[sv.spouse] : null;
      v.parents = (sv.parents ?? []).map((k) => keyToId[k]);
    }
    this.rebuildGrid();
    updateHeads(this, true);
    s.brenDeathT = SEASON_SECS * (12 + Math.floor(this.rand() * 3) + 0.3 + this.rand() * 0.4); // during Year 4
    this.log('Spring, Year 1. Five families unload their cart and make camp.', true);
    this.log('Alda Harrow grinds grain by hand at the camp. Bren Ashford needs a bakehouse before the bread runs out.');
    this.queueApprentice();
    this.assignJobs();
  }

  load(json: string) {
    const s = JSON.parse(json) as SimState;
    if (s.version !== 5) throw new Error('old save');
    if (!Array.isArray(s.jobOrder)) s.jobOrder = [...DEFAULT_JOB_ORDER];
    DEFAULT_JOB_ORDER.forEach((j, i) => { // jobs added since the save go in after the job they follow by default
      if (s.jobOrder.includes(j)) return;
      const after = i > 0 ? s.jobOrder.indexOf(DEFAULT_JOB_ORDER[i - 1]) : -1;
      s.jobOrder.splice(after + 1, 0, j);
    });
    s.stock.stone ??= 0;
    s.policies.prices ??= 'fair';
    s.policies.toll ??= 'low';
    s.stage ??= STAGES.length - 1; // saves from before progression keep everything
    s.cards = s.cards.filter((c) => c.kind !== 'end'); // the old year-5 prototype card: the game no longer stops there
    s.flags.endless = true;
    if (!s.jobOrder.includes('carter')) { const i = s.jobOrder.indexOf('miller'); s.jobOrder.splice(i < 0 ? s.jobOrder.length : i + 1, 0, 'carter'); } // carters came later: after the millers
    s.jobOrder = [...DEFAULT_JOB_ORDER.filter((j) => !s.jobOrder.includes(j)), ...s.jobOrder.filter((j) => DEFAULT_JOB_ORDER.includes(j))]; // new jobs go on top
    this.s = s;
    this.index = new Map(s.villagers.map((v) => [v.id, v]));
    housingLoad(this);
    this.rebuildGrid();
    pathsLoad(this);
    updateYards(this);
    regionLoad(this);
  }

  /** Post the whole state for the main thread to keep in localStorage. */
  save() {
    if (this.s.flags.settled === false) return; // nothing worth keeping before the camp is placed
    pathsBeforeSave(this);
    this.post({ type: 'save', data: JSON.stringify(this.s), label: this.dateLabel() });
  }

  /** Desire paths: send the wear grid to the main thread (the buffer is transferred). */
  postWear(data: Uint8Array) { this.post({ type: 'wear', n: N, data }, [data.buffer]); }

  rand() {
    let t = (this.s.rng = (this.s.rng + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  makeBuilding(kind: Kind, x: number, z: number, rot: number): Building {
    const b: Building = {
      id: this.s.nextId++, kind, x, z, rot, built: 0, quota: DEFS[kind].quota ?? DEFS[kind].slots, name: DEFS[kind].label,
      history: '', familyId: null, inp: { wheat: 0, flour: 0, wood: 0 }, out: { flour: 0, bread: [0, 0, 0] },
      field: kind === 'field' ? { planted: 0, tended: 0, yieldTotal: 0, remaining: 0 } : null,
      lastWork: -99, made: 0, status: '',
    };
    this.s.buildings.push(b);
    return b;
  }

  makeVillager(id: number, name: string, familyId: number, male: boolean, age: number, homeId: number): Villager {
    const home = this.s.buildings.find((b) => b.id === homeId)!;
    const [dx, dz] = this.door(home);
    const v: Villager = {
      id, name, familyId, male, age, traits: [], skills: noSkills(), mood: 60, grief: 0, hungry: 0, sick: 0, alive: true, gone: false,
      wage: 0, job: null, jobB: null, masterId: null, bornFamilyId: familyId, spouseId: null, parents: [], homeId,
      x: dx + (this.rand() - 0.5) * 2, z: dz + (this.rand() - 0.5) * 2, heading: 0, path: [], pathI: 0,
      inside: false, away: false, carry: null, plan: [], stepT: 0, learnT: 0, workT: 0, bornT: this.s.t, tool: null,
    };
    this.s.villagers.push(v);
    this.index.set(id, v);
    return v;
  }

  rebuildGrid() {
    const g = this.grid;
    g.block.fill(0); g.road.fill(0); g.field.fill(0); g.fixed.fill(0);
    for (const b of this.s.buildings) {
      if (b.kind === 'palisade') continue; // stakes, with gates on every path: it blocks nobody
      g.foot(b.kind === 'field' ? g.field : g.block, b.x, b.z, DEFS[b.kind].w, DEFS[b.kind].d, b.rot, 1);
    }
    this.s.roads.forEach((r, i) => g.rasterRoad(r.pts, 1, i === 0)); // the road east is fixed
  }

  // ---------------------------------------------------------------- helpers
  get year() { return Math.floor(this.s.season / 4) + 1; }
  dateLabel(season = this.s.season) { return `${SEASONS[season % 4]}, Year ${Math.floor(season / 4) + 1}`; }
  toast(text: string) { this.post({ type: 'toast', text }); }
  /** Moments since the worker last posted them (bubbles over people in the town; not saved). */
  moments: Moment[] = [];
  /** Show a moment in someone's life over them in the town. Skipped while fast-forwarding a long way. */
  moment(at: Moment['at'], text: string, icon: string, tone: Moment['tone'] = 'news') {
    if (this.moments.length < 40) this.moments.push({ at, text, icon, tone });
  }

  log(text: string, big = false) {
    this.s.chronicle.push({ date: this.dateLabel(), text, big });
    if (this.s.chronicle.length > 200) this.s.chronicle.shift();
  }
  vById(id: number | null) { return id == null ? undefined : this.index.get(id); }
  bById(id: number | null) { return id == null ? undefined : this.s.buildings.find((b) => b.id === id); }
  fullName(v: Villager) { return `${v.name} ${this.s.families.find((f) => f.id === v.familyId)?.name ?? ''}`.trim(); }
  present() { return this.s.villagers.filter((v) => v.alive && !v.gone); }
  bren() { return this.s.villagers.find((v) => v.name === 'Bren' && v.familyId === 1); }
  /** Bren's apprentice (the prototype's story). */
  apprentice() { const b = this.bren(); return b ? this.present().find((v) => v.masterId === b.id) : undefined; }
  isWorkHours() { const d = (this.s.t % DAY_SECS) / DAY_SECS; return d >= WORK_START && d <= WORK_END; }

  door(b: Building): [number, number] {
    const [fx, fz] = front(b.rot);
    const depth = DEFS[b.kind].d;
    return [b.x + fx * (depth / 2 + 1), b.z + fz * (depth / 2 + 1)];
  }
  randInField(b: Building): [number, number] {
    const d = DEFS[b.kind];
    return toWorldAt(b.x, b.z, b.rot, (this.rand() - 0.5) * (d.w - 2), (this.rand() - 0.5) * (d.d - 2));
  }
  nearestStore(x: number, z: number) {
    let best: Building | undefined, bd = Infinity;
    for (const b of this.s.buildings) {
      if ((b.kind !== 'storehouse' && b.kind !== 'camp') || b.built < 1) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < bd) { bd = d; best = b; }
    }
    return best!;
  }
  speedFactor(v: Villager) {
    let f = 0.8 + 0.4 * (v.mood / 100);
    const t = v.job ? JOB_TRADE[v.job] : undefined;
    if (t) f *= 0.85 + 0.4 * (v.skills[t] / 100); // skill: up to 25% faster
    for (const t of v.traits) f *= TRAITS[t]?.speed ?? 1;
    f *= toolFactor(this, v);
    f *= wagePace(this, v); // underpaid workers go slow
    if (v.name === 'Bren' && v.familyId === 1 && this.s.flags.brenFrail) f *= 0.7;
    return f;
  }
  qualityOf(skill: number): 0 | 1 | 2 {
    const r = skill + (this.rand() - 0.5) * 16;
    return r < 40 ? 0 : r < 75 ? 1 : 2;
  }

  // ---------------------------------------------------------------- main loop
  tick(dt: number) {
    const s = this.s;
    if (s.war?.phase === 'march') arrive(this);
    if (warHolds(this)) { if (this.skip) this.stopSkip(); warTick(this, dt); return; } // the town stands still while the armies are out (cards wait)
    if (this.skip && s.cards.length) {
      const c = s.cards[0];
      // Routine season summaries are skipped (the chronicle keeps the story); anything else stops the skip.
      if (c.kind === 'summary' && !c.alert) s.cards.shift();
      else this.stopSkip();
    }
    if (s.cards.length || s.flags.settled === false || (this.speed === 0 && !this.skip)) return;
    s.t += dt;
    housingTick(this, dt);
    fireTick(this, dt);
    pathsTick(this, dt);
    if (Math.floor(s.t / SEASON_SECS) > s.season) {
      this.endSeason();
      s.season++;
      this.startSeason();
      this.save();
    }
    // Each morning, people move to where work is needed (the Work list and idle workplaces).
    const day = Math.floor(s.t / DAY_SECS);
    if (day !== this.lastDay) { this.lastDay = day; noteDay(this); marketMorning(this); regionDaily(this); warDaily(this); wallsSeason(this); updateYards(this); this.assignJobs(); progressCheck(this); } // a stage is reached the morning its checklist is complete
    const bren = this.bren();
    if (bren?.alive && s.t >= s.brenDeathT) this.brenDies(bren);
    tradeTick(this);
    for (const v of s.villagers) if (v.alive && !v.gone) { this.updateVillager(v, dt); timeUse(this, v, dt); }
    growStands(this, dt);
    const ready = this.canSend();
    if (ready && !s.flags.sendReady) this.stopSkip('Enough fine bread for Eastmere. Send it from the Eastmere panel.');
    s.flags.sendReady = ready;
    if (this.skip) this.checkWarnings();
  }

  private updateVillager(v: Villager, dt: number) {
    if (!v.plan.length) this.plan(v);
    const st = v.plan[0];
    if (!st) return;
    switch (st.t) {
      case 'walk': {
        if (!v.path.length) { v.path = this.grid.findPath(v.x, v.z, st.x, st.z); v.pathI = 0; }
        let budget = this.grid.speedAt(v.x, v.z) * (v.age < 10 ? 0.8 : 1) * dt;
        while (budget > 0 && v.pathI * 2 < v.path.length) {
          const tx = v.path[v.pathI * 2], tz = v.path[v.pathI * 2 + 1];
          const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz);
          const x0 = v.x, z0 = v.z;
          if (d <= budget) { v.x = tx; v.z = tz; budget -= d; v.pathI++; }
          else { v.x += (dx / d) * budget; v.z += (dz / d) * budget; v.heading = Math.atan2(dx, dz); budget = 0; }
          if (d > 0.01) v.heading = Math.atan2(dx, dz);
          pathsStep(this, v, x0, z0);
        }
        if (v.pathI * 2 >= v.path.length) this.nextStep(v);
        break;
      }
      case 'work': {
        const b = this.bById(st.b);
        if (b) b.lastWork = this.s.t;
        if (st.tree != null && v.stepT === 0) { const t = b?.stand?.[st.tree]; if (t) v.heading = Math.atan2(t.x - v.x, t.z - v.z); }
        v.stepT += dt;
        v.workT += dt;
        if (v.masterId != null) {
          const m = this.vById(v.masterId);
          const ms = m?.plan[0];
          if (m?.alive && ms?.t === 'work' && ms.b === st.b) v.learnT += dt;
        }
        if (v.stepT >= st.secs) { if (st.tree != null && b) chopTree(this, b, st.tree); this.doWork(v, st.op, b); this.nextStep(v); }
        break;
      }
      case 'wait':
        v.stepT += dt;
        if (v.stepT >= st.secs) this.nextStep(v);
        break;
      case 'away':
        v.away = true;
        v.stepT += dt;
        if (v.stepT >= st.secs) { v.away = false; v.carry = null; this.nextStep(v); }
        break;
      case 'take': this.doTake(v, st.from, st.want); this.nextStep(v); break;
      case 'put': this.doPut(v, st.to); this.nextStep(v); break;
      case 'enter': v.inside = true; this.nextStep(v); break;
      case 'exit': {
        v.inside = false;
        const home = this.bById(v.homeId);
        if (home) { const [x, z] = this.door(home); v.x = x; v.z = z; }
        this.nextStep(v);
        break;
      }
      case 'depart':
        v.gone = true;
        v.plan = [];
        afterLoss(this, v, []);
        this.assignJobs();
        break;
    }
  }

  private nextStep(v: Villager) {
    v.plan.shift();
    v.stepT = 0;
    v.path = [];
    v.pathI = 0;
    if (!v.plan.length && v.job === 'envoy') { envoyHome(this, v); v.job = null; this.assignJobs(); }
    if (!v.plan.length && v.job === 'trader') { tradeArrived(this, v); v.job = null; this.assignJobs(); }
  }

  // ---------------------------------------------------------------- planning
  walkTo(x: number, z: number): Step { return { t: 'walk', x, z }; }
  walkB(b: Building): Step { const [x, z] = this.door(b); return this.walkTo(x, z); }

  private plan(v: Villager) {
    const home = this.bById(v.homeId);
    if (v.job === 'envoy') { envoyHome(this, v); v.job = null; this.assignJobs(); return; }
    if (fireDuty(this, v)) return; // fire beats sleep, sickness aside
    if (eveningTavern(this, v)) return; // the taverner opens up as the town comes home
    if (v.sick > 0 || !this.isWorkHours() || striking(this, v) || commonsStriking(this, v)) {
      if (home && !v.sick && eveningDrill(this, v, home)) return; // drill evening: out to the training ground, even from indoors
      if (!v.inside && home && !v.sick && (eveningAle(this, v, home) || eveningChore(this, v, home))) return; // a chore in the family's yard on the way in
      if (!v.inside && home) v.plan = [this.walkB(home), { t: 'enter' }];
      else v.plan = [{ t: 'wait', secs: 3 }];
      return;
    }
    if (home && eveningDrill(this, v, home)) return; // drill day: late in the afternoon, to the training ground
    if (v.inside) { v.plan = [{ t: 'exit' }]; return; }
    if (v.carry) { const st = this.nearestStore(v.x, v.z); v.plan = [this.walkB(st), INSIDE, { t: 'put', to: 'stock' }]; return; }
    // Festival: the town downs tools and gathers on the green, milling about in little knots.
    const fest = this.s.festival;
    if (fest?.until && this.s.t < fest.until && v.job !== 'trader') {
      const g = this.s.buildings.find((x) => x.kind === 'green' && x.built >= 1);
      if (g) {
        const a = this.rand() * Math.PI * 2, r = 1 + this.rand() * (DEFS.green.w / 2 + 1.5);
        v.plan = [this.walkTo(g.x + Math.cos(a) * r, g.z + Math.sin(a) * r), { t: 'wait', secs: 4 + this.rand() * 8 }];
        return;
      }
    }
    if (planMarket(this, v)) return; // market day: stalls and shoppers
    if (fetchTool(this, v)) return;
    const b = this.bById(v.jobB);
    switch (v.job) {
      case 'child': {
        const [hx, hz] = home ? this.door(home) : [v.x, v.z];
        v.plan = [this.walkTo(hx + (this.rand() - 0.5) * 12, hz + (this.rand() - 0.5) * 12), { t: 'wait', secs: 2 + this.rand() * 4 }];
        return;
      }
      case 'baker':
      case 'miller':
        if (b) return this.planProduce(v, b);
        break;
      case 'carter':
        if (planCarter(this, v)) return;
        break;
      case 'farmer':
        if (b) return this.planFarm(v, b);
        break;
      case 'woodcutter':
        if (b) {
          const st = this.nearestStore(b.x, b.z);
          const ti = pickTree(this, b), tree = b.stand?.[ti];
          let wx: number, wz: number;
          if (tree) [wx, wz] = treeWorkSpot(b, tree);
          else { const a = this.rand() * Math.PI * 2, r = 6 + this.rand() * 8; wx = b.x + Math.cos(a) * r; wz = b.z + Math.sin(a) * r; }
          v.plan = [this.walkTo(wx, wz),
            { t: 'work', b: b.id, secs: CHOP.secs / this.speedFactor(v), op: 'chop', tree: tree ? ti : undefined }, this.walkB(st), INSIDE, { t: 'put', to: 'stock' }];
          return;
        }
        break;
      case 'builder':
        if (b && (b.built < 1 || stoneWork(b))) {
          if (b.kind === 'palisade' && b.ring) { const w: Step = { t: 'work', b: b.id, secs: 6, op: 'build' }; v.plan = [this.walkTo(...wallSpot(this, b, v)), w, { ...w }, { ...w }]; return; } // a stretch of stakes at a time
          const target: Step = b.kind === 'field' ? this.walkTo(...this.randInField(b)) : this.walkB(b);
          v.plan = [target, { t: 'work', b: b.id, secs: 6, op: 'build' }];
          return;
        }
        break;
      default:
        if (planIndustry(this, v, b) || planService(this, v, b) || planPriest(this, v, b) || planTavern(this, v, b) || planSoldier(this, v, b)) return;
    }
    this.planGarden(v);
  }

  private planGarden(v: Villager) {
    const home = this.bById(v.homeId);
    if (!home) { v.plan = [{ t: 'wait', secs: 5 }]; return; }
    const [fx, fz] = front(home.rot);
    const gx = home.x - fx * 4.5 + (this.rand() - 0.5) * 4, gz = home.z - fz * 4.5 + (this.rand() - 0.5) * 4;
    v.plan = [this.walkTo(gx, gz), { t: 'work', b: home.id, secs: 6, op: 'garden' }];
  }

  private planProduce(v: Villager, b: Building) {
    const s = this.s;
    const bake = b.kind === 'bakehouse';
    const quern = b.kind === 'house' || b.kind === 'camp';
    const recipe = quern ? QUERN : MILL;
    const outN = bake ? breadSum(b.out.bread) : b.out.flour;
    const canBatch = bake ? b.inp.flour >= BAKE.flour && b.inp.wood >= BAKE.wood : b.inp.wheat >= recipe.in;
    const store = this.nearestStore(b.x, b.z);
    const stockHas = bake ? s.stock.flour >= BAKE.flour && s.stock.wood >= BAKE.wood : s.stock.wheat >= recipe.in;
    const workPoint = this.walkB(b);
    const carted = !quern && carting(this);
    const wait = (what: string) => (quern ? null : waitForCarter(this, v, b, what));
    let w: Step[] | null = null;
    if ((carted ? outN >= SHELF : outN >= CARRY_MAX) || (outN > 0 && !canBatch && !(w = wait(bake ? 'flour' : 'wheat')))) {
      v.plan = [workPoint, INSIDE, { t: 'take', from: b.id, want: bake ? { bread: [CARRY_MAX, CARRY_MAX, CARRY_MAX] } : { flour: CARRY_MAX } }, this.walkB(store), INSIDE, { t: 'put', to: 'stock' }];
    } else if (w) {
      v.plan = w;
    } else if (canBatch) {
      const secs = (bake ? BAKE.secs : recipe.secs) / this.speedFactor(v);
      v.plan = [workPoint, { t: 'work', b: b.id, secs, op: 'batch' }];
      b.status = bake ? 'Baking' : quern ? 'Grinding by hand' : 'Grinding';
    } else if (stockHas && (w = wait(bake ? 'flour' : 'wheat'))) {
      v.plan = w;
    } else if (stockHas) {
      v.plan = [this.walkB(store), INSIDE, { t: 'take', from: 'stock', want: bake ? { flour: CARRY_MAX, wood: 2 } : { wheat: CARRY_MAX } }, workPoint, INSIDE, { t: 'put', to: b.id }];
      b.status = 'Fetching ' + (bake ? 'flour' : 'wheat');
    } else {
      v.plan = [workPoint, { t: 'wait', secs: 6 }];
      b.status = 'Waiting for ' + (bake ? (s.stock.flour < BAKE.flour ? 'flour' : 'firewood') : 'wheat');
    }
  }

  private planFarm(v: Villager, b: Building) {
    const f = b.field!;
    const season = this.s.season % 4;
    const sf = this.speedFactor(v);
    if (b.built < 1) { v.plan = [this.walkTo(...this.randInField(b)), { t: 'wait', secs: 5 }]; return; }
    if (season === 0 && f.planted < 1) {
      v.plan = [this.walkTo(...this.randInField(b)), { t: 'work', b: b.id, secs: 5 / sf, op: 'plant' }];
      b.status = 'Planting';
    } else if ((season === 0 || season === 1) && f.planted > 0 && f.tended < FIELD.tendMax) {
      v.plan = [this.walkTo(...this.randInField(b)), { t: 'work', b: b.id, secs: 5 / sf, op: 'tend' }];
      b.status = 'Tending';
    } else if (season === 2 && f.remaining > 0) {
      const st = this.nearestStore(b.x, b.z);
      v.plan = [];
      for (let k = 0; k < CARRY_MAX / FIELD.harvestStep; k++) {
        v.plan.push(this.walkTo(...this.randInField(b)), { t: 'work', b: b.id, secs: FIELD.harvestSecs / sf, op: 'harvest' });
      }
      v.plan.push(this.walkB(st), INSIDE, { t: 'put', to: 'stock' });
      b.status = 'Harvesting';
    } else {
      b.status = season === 1 ? 'Growing' : season === 2 ? 'Harvested' : 'Fallow';
      this.planGarden(v);
    }
  }

  // ---------------------------------------------------------------- actions
  private doWork(v: Villager, op: WorkOp, b: Building | undefined) {
    const s = this.s;
    if (!b) return;
    switch (op) {
      case 'batch':
        if (b.kind === 'bakehouse') {
          if (b.inp.flour < BAKE.flour || b.inp.wood < BAKE.wood) return;
          b.inp.flour -= BAKE.flour; b.inp.wood -= BAKE.wood;
          const q = this.qualityOf(v.skills.baking);
          if (q > 0) noteMade(this, v, q === 1 ? 'bread1' : 'bread2', BAKE.out);
          b.out.bread[q] += BAKE.out; s.stats.baked[q] += BAKE.out; s.totals.baked[q] += BAKE.out; b.made += BAKE.out; tally(s, b, 'bread', BAKE.out);
        } else {
          const r = b.kind === 'house' || b.kind === 'camp' ? QUERN : MILL;
          if (b.inp.wheat < r.in) return;
          b.inp.wheat -= r.in; b.out.flour += r.out; s.stats.flour += r.out; b.made += r.out; tally(s, b, 'flour', r.out);
        }
        break;
      case 'build':
        if (b.built < 1) {
          b.built = Math.min(1, b.built + (6 * this.speedFactor(v)) / (b.work ?? DEFS[b.kind].work));
          if (b.built >= 1) this.completeBuilding(b);
        } else if (stoneWork(b)) buildStone(this, b, 6 * this.speedFactor(v));
        break;
      case 'plant':
        b.field!.planted = Math.min(1, b.field!.planted + 5 / FIELD.plantWork);
        break;
      case 'tend':
        b.field!.tended = Math.min(FIELD.tendMax, b.field!.tended + 5);
        break;
      case 'harvest': {
        const n = Math.min(FIELD.harvestStep, b.field!.remaining);
        if (n <= 0) return;
        b.field!.remaining -= n;
        v.carry = v.carry ?? {};
        v.carry.wheat = (v.carry.wheat ?? 0) + n;
        s.stats.wheat += n;
        b.made += n; tally(s, b, 'wheat', n);
        s.flags.harvested = true;
        break;
      }
      case 'chop':
        v.carry = { wood: CHOP.out };
        s.stats.wood += CHOP.out;
        b.made += CHOP.out; tally(s, b, 'wood', CHOP.out);
        break;
      case 'garden': {
        s.flags.gardenWork = (s.flags.gardenWork as number) + 6;
        const fam = s.families.find((f) => f.id === v.familyId);
        if (fam) fam.garden += 6 / 25; // the family's own vegetables, sold on market day
        { const home = this.bById(v.homeId); noteGarden(this, v, home && home.kind === 'house' ? workYard(this, v, home) : 1); } // the family's backyard, and home wares from their craft
        break;
      }
        break;
      default:
        if (op === 'drink') { drink(this, v); break; }
        industryWork(this, v, op, b) || serviceWork(this, v, op, b) || tavernWork(this, v, op, b) || drillWork(this, v, op) || soldierWork(this, v, op);
    }
  }

  private doTake(v: Villager, from: number | 'stock', want: Carry) {
    const c: Carry = v.carry ?? {};
    if (from === 'stock') {
      const st = this.s.stock;
      for (const k of GOODS) {
        const n = Math.min(want[k] ?? 0, st[k]);
        if (n > 0) { st[k] -= n; c[k] = (c[k] ?? 0) + n; }
      }
      if (want.tools) {
        const t: BreadQ = c.tools ?? [0, 0, 0];
        for (let q = 2; q >= 0; q--) { const n = Math.min(want.tools[q], st.tools[q]); st.tools[q] -= n; t[q] += n; }
        if (t[0] + t[1] + t[2]) c.tools = t;
      }
    } else {
      const b = this.bById(from);
      if (!b) return;
      if (want.flour) { const n = Math.min(want.flour, b.out.flour); b.out.flour -= n; c.flour = (c.flour ?? 0) + n; }
      const og = b.out.goods;
      if (og) for (const k of GOODS) { const n = Math.min(want[k] ?? 0, og[k] ?? 0); if (n > 0 && k !== 'flour') { og[k]! -= n; c[k] = (c[k] ?? 0) + n; } }
      if (want.tools && b.out.tools) {
        const t: BreadQ = c.tools ?? [0, 0, 0];
        for (let q = 2; q >= 0; q--) { const n = Math.min(want.tools[q], b.out.tools[q]); b.out.tools[q] -= n; t[q] += n; }
        c.tools = t;
      }
      if (want.bread) {
        const bread: BreadQ = c.bread ?? [0, 0, 0];
        let room = v.job === 'carter' ? CART_MAX : CARRY_MAX * 2;
        for (let q = 2; q >= 0; q--) { const n = Math.min(room, b.out.bread[q]); b.out.bread[q] -= n; bread[q] += n; room -= n; }
        c.bread = bread;
      }
    }
    v.carry = Object.keys(c).length ? c : null;
  }

  private doPut(v: Villager, to: number | 'stock') {
    const c = v.carry;
    if (!c) return;
    if (to === 'stock') this.depositToStock(c);
    else {
      const b = this.bById(to);
      if (b) {
        b.inp.wheat += c.wheat ?? 0; b.inp.flour += c.flour ?? 0; b.inp.wood += c.wood ?? 0;
        for (const k of ['ore', 'charcoal', 'iron'] as const) if (c[k]) b.inp[k] = (b.inp[k] ?? 0) + c[k]!;
        if (v.job === 'carter') carterPut(v, b); else delivered(b);
      }
    }
    v.carry = null;
  }

  private depositToStock(c: Carry) {
    const st = this.s.stock;
    for (const k of GOODS) st[k] += c[k] ?? 0;
    if (c.bread) for (let q = 0; q < 3; q++) st.bread[q] += c.bread[q];
    if (c.tools) for (let q = 0; q < 3; q++) st.tools[q] += c.tools[q];
  }

  completeBuilding(b: Building) {
    b.built = 1;
    b.status = ''; // no more 'Waiting for builders' (buildings with no workers never overwrite it)
    if (b.kind === 'house' && housingBuilt(this, b)) { progressCheck(this); this.assignJobs(); return; } // a family's own plot (housing.ts)
    const sameKind = this.s.buildings.filter((o) => o.kind === b.kind && o.built >= 1).length;
    b.name = sameKind > 1 ? `${DEFS[b.kind].label} ${sameKind}` : `The new ${DEFS[b.kind].label.toLowerCase()}`;
    b.history = `Built in ${this.dateLabel()}.`;
    this.log(`${b.name} is finished.`);
    this.s.stats.notes.push(`Finished: ${b.name}.`);
    if (b.kind === 'mill' && !this.s.flags.millBuilt) {
      this.s.flags.millBuilt = true;
      this.log('Alda Harrow puts away the hand quern: the town has a mill.');
    }
    const bren = this.bren();
    if (b.kind === 'bakehouse' && bren?.alive && !this.s.buildings.some((o) => o.name === 'Ashford bakehouse')) {
      b.name = 'Ashford bakehouse';
      b.history = `Built in ${this.dateLabel()} for Bren Ashford's ovens.`;
      this.log('Bren Ashford lights the ovens of the new bakehouse.', true);
    }
    if (b.kind === 'house') this.leaveCamp(b);
    progressCheck(this);
    this.assignJobs();
  }

  /** A new house: the largest family still sleeping at the camp moves in. */
  private leaveCamp(house: Building) {
    const s = this.s;
    const camp = s.buildings.find((b) => b.kind === 'camp');
    if (!camp || house.familyId != null) return;
    const byFam = new Map<number, Villager[]>();
    for (const v of this.present()) if (v.homeId === camp.id) byFam.set(v.familyId, [...(byFam.get(v.familyId) ?? []), v]);
    const [famId, movers] = [...byFam.entries()].sort((a, b) => b[1].length - a[1].length)[0] ?? [];
    const fam = s.families.find((f) => f.id === famId);
    if (!fam || !movers) return;
    const head = this.vById(fam.headId) ?? movers[0];
    movePeople(this, movers, house);
    claimHouse(this, house, fam, head);
    house.history = `Built in ${this.dateLabel()}; the ${fam.name}s moved in from the camp.`;
    this.log(`The ${fam.name}s leave the camp for their own house.`);
    const left = this.present().filter((v) => v.homeId === camp.id).length;
    if (!left) this.log('The last tents come down: every family has a roof.', true);
  }

  // ---------------------------------------------------------------- jobs
  private lastDay = -1;
  assignJobs() {
    const s = this.s;
    const season = s.season % 4;
    const pool: Villager[] = [];
    const apprentices: Villager[] = [];
    for (const v of this.present()) {
      if (v.job === 'envoy' || v.job === 'trader') continue;
      if (v.masterId != null && this.vById(v.masterId)?.alive) { apprentices.push(v); continue; }
      if (v.age < LIFE.adult) { this.setJob(v, 'child', v.homeId); continue; }
      if (retired(this, v)) { this.setJob(v, 'gardener', v.homeId); continue; } // the old tend the garden; the family keeps them
      pool.push(v);
    }
    const taken = new Set<number>();
    const famTrade = (v: Villager) => s.families.find((f) => f.id === v.familyId)?.trade;
    /** Lower is better: skill in the trade, the family's trade, and not too old for hard work. */
    const pref = (job: Job) => (v: Villager) => (job === 'priest' ? (v.traits.includes('Devout') ? -20 : 0) + Math.max(...CRAFTS.map((t) => v.skills[t])) * 1.5 : 0) // a priest is someone the crafts can spare - (v.skills[JOB_TRADE[job]!] ?? 0) + (famTrade(v) === job ? -25 : 0) + (v.age > 55 ? 20 : 0)
      // Builders are anyone: keep skilled craftspeople at their trade.
      + (job === 'builder' || job === 'carter' ? Math.max(...CRAFTS.map((t) => v.skills[t])) * 0.6 : 0);
    // Two rounds: every workplace gets one worker first, then the rest of their places are filled.
    // Without this the first trades in the list take everyone and nobody is left to cut wood or build.
    let round = 1;
    const got = new Map<string, number>();
    const fill = (b: Building | null, job: Job, want: number, forced: Villager[] = [], ok?: (v: Villager) => boolean) => {
      const key = `${b?.id ?? 'home'}:${job}`;
      let n = (round === 1 ? Math.min(want, 1) : want) - (got.get(key) ?? 0);
      const add = (v: Villager) => { taken.add(v.id); this.setJob(v, job, b?.id ?? v.homeId); n--; got.set(key, (got.get(key) ?? 0) + 1); };
      for (const v of forced) { if (n <= 0) break; if (taken.has(v.id)) continue; add(v); }
      const p = pref(job);
      const score = (v: Villager) => (v.job === job && v.jobB === (b?.id ?? v.homeId) ? -30 : 0) + p(v);
      const cands = pool.filter((v) => !taken.has(v.id) && (!ok || ok(v))).sort((a, c) => score(a) - score(c));
      for (const v of cands.slice(0, Math.max(0, n))) add(v);
    };
    // Workplaces with nothing to do (enough of their good in store) let their workers go down the list.
    const idleWhy = new Map<number, string>();
    for (const b of s.buildings) { const why = b.built >= 1 && b.quota > 0 ? this.idleReason(b) : null; if (why) { idleWhy.set(b.id, why); b.status = why; } }
    const built = (k: Kind) => s.buildings.filter((b) => b.kind === k && b.built >= 1 && !idleWhy.has(b.id));

    // The player's priority list: each job is filled completely before the next one gets anyone.
    // Within a job, every building gets one worker before any gets a second.
    const ash = s.buildings.find((b) => b.name === 'Ashford bakehouse');
    const short = woodShort(this);
    const bren = this.bren();
    const staff: Record<WorkJob, () => void> = {
      healer: () => { for (const b of built('healer')) fill(b, 'healer', b.quota); },
      priest: () => { for (const b of built('chapel')) fill(b, 'priest', 1); },
      baker: () => { for (const b of built('bakehouse')) fill(b, 'baker', b.quota, b === ash && bren?.alive && !bren.gone ? [bren] : []); },
      miller: () => {
        const mills = built('mill');
        if (mills.length) for (const b of mills) fill(b, 'miller', b.quota);
        else fill(s.buildings.find((b) => b.kind === 'house' && b.familyId === 4) ?? s.buildings.find((b) => b.kind === 'camp') ?? null, 'miller', 1); // hand quern at the Harrows' (or the camp)
      },
      farmer: () => { if (season !== 3) for (const b of built('field')) fill(b, 'farmer', b.quota); },
      woodcutter: () => { for (const b of built('woodcutter')) fill(b, 'woodcutter', short ? DEFS.woodcutter.slots : b.quota); }, // short of wood: past "Wanted", to every place
      builder: () => {
        let builders = MAX_BUILDERS;
        for (const b of s.buildings.filter((o) => o.built < 1 || stoneWork(o))) { const n = Math.min(builders, b.kind === 'palisade' ? 3 : 2); fill(b, 'builder', n); builders -= n; if (builders <= 0) break; }
      },
      gravedigger: () => assignServices(this, fill), // only while someone waits for burial
      smith: () => { for (const b of built('smithy')) fill(b, 'smith', b.quota, bestSmith(this)); },
      smelter: () => { for (const b of built('bloomery')) fill(b, 'smelter', b.quota); },
      burner: () => { for (const b of built('charcoal')) fill(b, 'burner', b.quota); },
      digger: () => { for (const b of built('diggings')) fill(b, 'digger', b.quota); },
      quarrier: () => { for (const b of built('quarry')) fill(b, 'quarrier', b.quota); },
      miner: () => { for (const b of built('silvermine')) fill(b, 'miner', b.quota); },
      carter: () => { const st = this.nearestStore(0, 0); if (st) fill(st, 'carter', carterPlaces(this)); },
      brewer: () => { for (const b of built('brewhouse')) fill(b, 'brewer', b.quota); },
      taverner: () => { for (const b of built('tavern')) fill(b, 'taverner', 1); },
      soldier: () => { for (const b of built('barracks')) fill(b, 'soldier', b.quota, [], (v) => v.male && v.age >= 18 && v.age <= 45); },
    };
    // Shortages first: when bread or firewood runs low, each working bakehouse (and mill) and woodcutter gets one worker
    // before the list, so a town can't starve with flour in store because the fields took everyone.
    const st = s.stock, mouths = this.present().length;
    const homes = s.buildings.filter((b) => b.kind === 'house' && b.familyId != null).length;
    round = 1;
    if (st.bread[0] + st.bread[1] + st.bread[2] < mouths * 6) { staff.baker(); if (st.flour < 20) staff.miller(); }
    if (short) { staff.woodcutter(); round = 2; staff.woodcutter(); round = 1; } // short of wood: the camps fully staffed
    // Jobs the player keeps one worker in, whatever their place in the list.
    for (const job of keepList(this)) staff[job]();
    for (const job of s.jobOrder) for (round = 1; round <= 2; round++) staff[job]();
    for (const v of pool) if (!taken.has(v.id)) this.setJob(v, 'gardener', v.homeId);
    // Apprentices work at their master's side (or play/garden while the master has no trade work).
    for (const v of apprentices) {
      const m = this.vById(v.masterId)!;
      if (m.job && JOB_TRADE[m.job] && m.job !== 'builder') this.setJob(v, m.job, m.jobB);
      else this.setJob(v, v.age < LIFE.adult ? 'child' : 'gardener', v.homeId);
    }
  }

  private setJob(v: Villager, job: Job, b: number | null) {
    if (v.job === job && v.jobB === b) return;
    v.job = job;
    v.jobB = b;
    if (!v.inside && !v.away) {
      if (v.carry) { this.depositToStock(v.carry); v.carry = null; }
      v.plan = []; v.path = []; v.stepT = 0;
    }
  }

  // ---------------------------------------------------------------- seasons
  private endSeason() {
    closeProd(this); // first: the season's production book closes before the season's sales and meals shift the stock
    const s = this.s;
    const season = s.season % 4;
    const st = s.stats;
    const people = this.present();
    const houses = s.buildings.filter((b) => b.kind === 'house' && b.familyId != null && people.some((v) => v.homeId === b.id));

    if (season !== 3) {
      const veg = houses.length * GARDEN_PER_HOUSE + Math.floor((s.flags.gardenWork as number) / 25);
      for (const b of houses) { const fam = s.families.find((f) => f.id === b.familyId); if (fam) fam.garden += GARDEN_PER_HOUSE; }
      s.stock.veg += veg; tally(s, null, 'veg', veg);
      st.notes.push(`Gardens gave ${veg} vegetables.`);
    }
    s.flags.gardenWork = 0;
    updateYards(this);
    let cold = false, winterWood = 0;
    if (season === 3) {
      const need = houses.length * WINTER_WOOD_PER_HOUSE;
      winterWood = Math.min(need, s.stock.wood);
      if (s.stock.wood >= need) s.stock.wood -= need;
      else { cold = true; st.alert = true; s.stock.wood = 0; st.notes.push('There was not enough firewood. Houses went cold.'); this.log('A cold winter: the woodpiles ran out.'); }
      const tents = people.filter((v) => s.buildings.find((b) => b.id === v.homeId)?.kind === 'camp');
      if (tents.length) {
        st.alert = true;
        st.notes.push(`${tents.length} people wintered in tents at the camp.`);
        for (const v of tents) if (this.rand() < 0.25) v.sick = 1;
        this.log(`A hard winter in the tents: ${tents.length} people still have no house.`);
      }
    }
    if (season === 2) {
      for (const b of s.buildings) {
        if (b.field && b.field.remaining > 5 && !this.idleReason(b)) {
          st.alert = true;
          st.notes.push(`${b.field.remaining} wheat was never harvested from the ${b.name.toLowerCase()} and rotted.`);
          this.log(`${b.field.remaining} wheat rotted in the ${b.name.toLowerCase()}.`);
        }
        if (b.field) b.field.remaining = 0;
      }
    }

    const wasSick = new Set(people.filter((v) => v.sick > 0).map((v) => v.id));
    servicesSeason(this);
    industrySeason(this);
    // Eating: the economy decides who gets what and who pays (economy.ts).
    const { hungry, qualityPts, breadEaten, vegEaten, notes: eatNotes } = eatSeason(this, people);
    st.notes.push(...eatNotes);
    // Bread goes stale, vegetables rot, and damp and mice get at flour and grain. A granary keeps some of it
    // (bread first, as it spoils fastest): what it holds spoils at a quarter of the rate.
    let room = GRANARY_CAP * s.buildings.filter((b) => b.kind === 'granary' && b.built >= 1).length;
    const spoil = (n: number, rate: number) => {
      const kept = Math.min(room, Math.max(0, n)); room -= kept;
      return Math.floor(kept * rate * GRANARY_SLOW + (Math.max(0, n) - kept) * rate);
    };
    let stale = 0;
    for (let q = 2; q >= 0; q--) { const lost = spoil(s.stock.bread[q], SPOIL.bread); stale += lost; s.stock.bread[q] = Math.floor(s.stock.bread[q] - lost); }
    const rotted = spoil(s.stock.veg, SPOIL.veg); s.stock.veg = Math.floor(s.stock.veg - rotted);
    const flourLost = spoil(s.stock.flour, SPOIL.flour); s.stock.flour = Math.floor(s.stock.flour - flourLost);
    const wheatLost = spoil(s.stock.wheat, SPOIL.wheat); s.stock.wheat = Math.floor(s.stock.wheat - wheatLost);
    const damp = flourLost + wheatLost;
    s.flags.spoiled = stale + rotted + damp;
    if (stale > 0) st.notes.push(`${stale} bread went stale.`);
    if (rotted + damp > 10) st.notes.push(`${rotted + damp} vegetables, flour and grain spoiled.`);
    st.eaten = { bread: Math.round(breadEaten), veg: Math.round(vegEaten) };
    st.hungry = hungry.size;
    if (hungry.size) st.alert = true;
    const qb = breadEaten ? qualityPts / breadEaten : 0;
    const variety = breadEaten > 0 && vegEaten > 0 ? 5 : 0;
    const fedShare = people.length ? 1 - hungry.size / people.length : 1;
    if (hungry.size) this.log(`${hungry.size} went hungry this ${SEASONS[season].toLowerCase()}.`);
    drillSeason(this); wallsSeason(this);
    tavernSeason(this, st.notes); // the tavern's book closes before the season's money
    economySeason(this, winterWood); // wages, firewood, taxes, market day, prices
    powerSeason(this); // standing, feasts and gifts, the ruling family
    unrestSeason(this); // the commons: grumbling, petitions, strikes, uprisings
    asksSeason(this); // promises kept or broken; families' requests
    govSeason(this); // influence, the lord's share, proposals, changes of government
    regionSeason(this); // the neighbours: harvests, rulers, pacts, threats, gifts
    captivesSeason(this); // captive families: loyalty, settling in, risings
    housingSeason(this);
    stewardSeason(this);
    progressCheck(this);
    faithSeason(this); // the festival's glow; the chapel's pride; the harvest festival card

    const crowdedHomes = new Set(houses.filter((b) => crowded(this, b.id)).map((b) => b.id));
    for (const b of houses) if (crowdedHomes.has(b.id)) st.notes.push(`The ${b.name} is crowded. Build a house so a young couple can move out.`);
    for (const v of people) {
      const isHungry = hungry.has(v.id);
      let target = 52 + qb * (isHungry ? 0 : 1) + variety - (isHungry ? 30 : 0) - (cold ? 18 : 0) - v.grief - (crowdedHomes.has(v.homeId) ? 8 : 0) + serviceMood(this, v) + economyMood(this, v) + powerMood(this, v) + unrestMood(this, v) + govMood(this, v.familyId) + faithMood(this, v) + housingMood(this, v) + tavernMood(this, v);
      if (v.traits.includes('Cheerful')) target += 6;
      v.mood = Math.max(0, Math.min(100, v.mood * 0.5 + target * 0.5));
      v.grief *= 0.5;
      v.hungry = isHungry ? v.hungry + 1 : 0;
      if (v.sick > 0) v.sick--;
    }
    seasonLearning(this);
    // Hunger, sickness and old age
    for (const v of people) {
      if (!v.alive) continue;
      if (v.hungry >= 2 && this.rand() < (v.age < 10 || v.age > 55 ? 0.4 : 0.2)) { this.die(v, 'hunger'); continue; }
      if (wasSick.has(v.id) && this.rand() < (cold || hungry.has(v.id) ? 0.15 : 0.04) * healthFactor(this, v)) { this.die(v, 'sickness'); continue; }
      const isBren = v.name === 'Bren' && v.familyId === 1;
      if (!isBren && v.age >= LIFE.oldAge && this.rand() < LIFE.oldAgeRisk * (v.age - LIFE.oldAge + 1)) { this.die(v, 'old age'); continue; }
      if (v.age < 5 && this.rand() < LIFE.infantRisk * (season === 3 ? 3 : 1) * healthFactor(this, v)) this.die(v, season === 3 ? 'a winter fever' : 'a fever');
    }
    // Births: fewer in crowded or hungry homes.
    for (const mother of people) {
      if (!mother.alive || mother.male || mother.age < LIFE.fertileMin || mother.age > LIFE.fertileMax) continue;
      const father = this.vById(mother.spouseId);
      if (!father?.alive || father.gone) continue;
      const chance = LIFE.birthChance * (crowdedHomes.has(father.homeId) ? 0.4 : 1) * (hungry.has(mother.id) ? 0.5 : 1) * birthFactor(this, mother);
      if (this.rand() < chance) this.birth(mother, father);
    }
    // Eastmere deadline
    const req = s.east.request;
    if (req && req.deadline === s.season) {
      if (req.accepted) {
        s.east.opinion = Math.max(0, s.east.opinion - 20);
        this.log('We never sent the bread we promised Eastmere. Their headman will not forget.', true);
        st.notes.push('We broke our promise to Eastmere.');
        st.alert = true;
      }
      s.east.request = null;
    }
    { const c = this.summaryCard(season, st); s.lastSummary = c; } // never interrupts play: the steward and news line carry the alarms; the report waits behind "Last season's report"
  }

  private startSeason() {
    const s = this.s;
    const season = s.season % 4;
    s.stats = emptyStats();
    if (season === 0) {
      for (const v of this.present()) {
        v.age += 1;
        if (v.age === LIFE.adult) this.log(`${this.fullName(v)} comes of age and starts work.`);
      }
      spring(this);
      for (const b of s.buildings) if (b.field) Object.assign(b.field, { planted: 0, tended: 0, yieldTotal: 0, remaining: 0 });
    }
    if (season === 2) {
      for (const b of s.buildings) {
        if (!b.field) continue;
        const f = b.field;
        f.yieldTotal = Math.round(FIELD.baseYield * f.planted * (1 + 0.15 * f.tended / FIELD.tendMax) * (s.bonus.seed ? 1.2 : 1));
        f.remaining = f.yieldTotal;
      }
      if (s.flags.alliance) { s.stock.wheat += ALLIANCE_WHEAT; this.log(`Eastmere sends ${ALLIANCE_WHEAT} wheat, as the marriage pact promised.`); }
    }
    if (season === 3) {
      for (const v of this.present()) {
        if (v.traits.includes('Frail') && this.rand() < 0.35) { v.sick = 1; this.log(`${v.name} has fallen sick with the winter cough.`); }
      }
    }
    const S = s.season;
    if (S === 2) this.requestCard(EAST_REQUESTS[0], 'tools');
    if (S === 5) this.marriageCard();
    if (S === 10 && this.bren()?.alive) {
      s.flags.brenFrail = true;
      this.log('Bren Ashford coughs over his ovens. He is slower now.', true);
      s.cards.push({ id: 'frail', kind: 'info', title: 'Bren is failing', body: `<p>Old Bren coughs over his ovens and works slower than he used to. He may not see many more harvests.</p>${this.apprentice() ? `<p>His apprentice <b>${this.fullName(this.apprentice()!)}</b> bakes <b>${qName(this.apprentice()!.skills.baking)}</b> bread (${Math.round(this.apprentice()!.skills.baking)}).</p>` : '<p><b>Nobody is learning his craft.</b></p>'}`, options: [{ id: 'ok', label: 'Continue' }] });
    }
    if (S === 10) this.requestCard(EAST_REQUESTS[1], 'seed');
    if (S === 14) this.requestCard(EAST_REQUESTS[2], 'family');
    if (S > 0 && S < 12) this.queueApprentice();
    this.assignJobs();
  }

  private queueApprentice() {
    const s = this.s;
    const bren = this.bren();
    if (!bren?.alive || this.apprentice()) return;
    const cands = this.present().filter((v) => CANDIDATES.includes(v.name) && v.masterId == null && v.bornFamilyId !== -1);
    if (!cands.length) return;
    const hint = (v: Villager) => {
      if (v.name === 'Tilly') return 'Clever, Frail: learns fast, works slowly, may fall sick in winter.';
      if (v.name === 'Osric') return 'Strong, Slow learner: bakes fast, learns slowly. The Fenwicks lose a field hand.';
      return 'Charming, Steady: learns at an even pace. Eastmere has noticed her.';
    };
    s.cards.push({
      id: 'apprentice', kind: 'decision', title: 'Bren needs an apprentice',
      body: `<p>Old Bren Ashford is ${bren.age}. His own son died young, and nobody else knows how to bake fine bread.</p><p>Whoever works at his side will learn his craft, and carry it when he is gone.</p>`,
      options: [
        ...cands.map((v) => ({ id: String(v.id), label: `${this.fullName(v)}, ${v.age}`, hint: hint(v) })),
        { id: 'later', label: 'Not yet', hint: 'Bren will ask again next season.' },
      ],
      people: [bren.id, ...cands.map((v) => v.id)],
    });
  }

  private requestCard(need: number, reward: 'tools' | 'seed' | 'family') {
    const s = this.s;
    if (s.east.opinion < 15) { this.log('Eastmere sends no envoy this year. They have not forgotten.'); return; }
    s.east.request = { need, reward, accepted: false, deadline: s.season };
    const what = reward === 'tools' ? 'a cart of 12 fine iron tools (they work faster and last longer)'
      : reward === 'seed' ? 'good seed grain (fields yield 20% more)'
        : 'a family of their own to settle in our empty cottage';
    s.cards.push({
      id: 'request', kind: 'decision', title: 'An envoy from Eastmere',
      body: `<p>Eastmere's headman asks for <b>${need} fine bread</b> (fine or masterwork) before winter.</p><p>In return they offer <b>${what}</b>.</p><p class="dim">Send it from the Eastmere panel once you have the bread. Masterwork bread impresses them.</p>`,
      options: [{ id: 'accept', label: 'Promise the bread' }, { id: 'refuse', label: 'Refuse', hint: 'Eastmere will think less of us.' }],
    });
  }

  private marriageCard() {
    const wren = this.present().find((v) => v.name === 'Wren');
    const piers = this.present().find((v) => v.name === 'Piers' && v.familyId === 4 && v.spouseId == null);
    if (!wren || wren.spouseId != null) return;
    const opts = [{ id: 'wren', label: 'Agree: Wren goes to Eastmere', hint: wren.masterId != null ? 'She is Bren\'s apprentice. Her skill leaves with her.' : 'A lasting alliance: Eastmere will send wheat every autumn.' }];
    if (piers) opts.push({ id: 'piers', label: 'Offer Piers Harrow instead', hint: 'They may take it as an insult unless they think well of us.' });
    opts.push({ id: 'refuse', label: 'Refuse', hint: 'Eastmere will be offended.' });
    this.s.cards.push({
      id: 'marriage', kind: 'decision', title: 'A match for Eastmere',
      body: `<p>Eastmere's headman seeks a match for his son, and he has heard of <b>Wren Harrow</b>: charming, ${wren.age} years old.</p><p>A marriage would bind our towns together. Wren would leave to live in Eastmere.</p>`,
      options: opts,
      people: [wren.id, ...(piers ? [piers.id] : [])],
    });
  }

  private summaryCard(season: number, st: SeasonStats): Card {
    const s = this.s;
    const b = st.baked;
    const lines: string[] = [];
    lines.push(breadSum(b) ? `Bread baked: <b>${breadSum(b)}</b> (${b[0]} crude, ${b[1]} fine, ${b[2]} masterwork)` : 'No bread was baked.');
    if (st.flour) lines.push(`Flour ground: ${st.flour}`);
    if (st.wheat) lines.push(`Wheat harvested: ${st.wheat}`);
    if (st.wood) lines.push(`Wood cut: ${st.wood}`);
    lines.push(`Eaten: ${st.eaten.bread} bread, ${st.eaten.veg} vegetables${st.hungry ? ` — <b>${st.hungry} went hungry</b>` : ''}`);
    const mood = this.townMood();
    lines.push(`The town is <b>${moodLabel(mood)}</b> (${Math.round(mood)}).`);
    const next = ['Spring: plant the fields.', 'Summer: the wheat grows.', 'Autumn: harvest before winter, or the wheat rots.', `Winter: no farming. Each house burns ${WINTER_WOOD_PER_HOUSE} wood.`][(season + 1) % 4];
    const tips: string[] = [];
    if (!s.flags.millBuilt && s.season >= 0) tips.push('Alda grinds flour by hand. A mill would grind far more.');
    if (season === 1 && s.buildings.filter((x) => x.kind === 'field').length < 2) tips.push('One field barely feeds the town. A second field gives a surplus for trade.');
    if (season === 2 && s.stock.wood < 20) tips.push('Woodpiles are low for winter.');
    return {
      id: `summary-${s.season}`, kind: 'summary', title: `${this.dateLabel()} ends`,
      body: `<ul>${lines.map((l) => `<li>${l}</li>`).join('')}</ul>${st.notes.length ? `<ul class="notes">${st.notes.map((n) => `<li>${n}</li>`).join('')}</ul>` : ''}<p class="next">Next — ${next}</p>${tips.length ? `<p class="tip">Tip: ${tips[0]}</p>` : ''}`,
      options: [{ id: 'ok', label: 'Continue' }],
      alert: !!st.alert,
    };
  }

  townMood() {
    const p = this.present();
    return p.length ? p.reduce((a, v) => a + v.mood, 0) / p.length : 0;
  }

  // ---------------------------------------------------------------- life events
  die(v: Villager, cause: string) {
    const s = this.s;
    const roles = keyInfo(this).roles.get(v.id) ?? [];
    const pinned = s.pins.includes(v.id);
    const wasBrens = v.masterId != null && v.masterId === this.bren()?.id && this.bren()?.alive;
    v.alive = false;
    v.plan = [];
    if (v.carry) { this.depositToStock(v.carry); v.carry = null; }
    s.totals.deaths++;
    s.pins = s.pins.filter((id) => id !== v.id);
    const text = cause === 'old age' ? `${this.fullName(v)} died at ${v.age}.` : `${this.fullName(v)} died of ${cause}, aged ${v.age}.`;
    this.log(text, roles.length > 0 || pinned || v.age < 40);
    this.moment({ x: v.x, z: v.z }, `${v.name} ${famName(this, v.familyId)} has died`, 'grave', 'sad');
    s.stats.notes.push(text);
    for (const o of this.present()) if (o.familyId === v.familyId || o.id === v.spouseId || v.parents.includes(o.id)) o.grief += 25;
    onDeathServices(this, v);
    const lines = afterLoss(this, v, roles);
    if (wasBrens) {
      this.log("Bren has lost his apprentice. His craft has no heir.");
      lines.push("Bren's apprentice is gone, and everything Bren taught went with them.");
    }
    if (roles.length || pinned || wasBrens) {
      const who = roles.length ? `<p class="dim">${roles.join(' · ')}</p>` : '';
      s.cards.push({ id: 'death', kind: 'death', title: `${this.fullName(v)} has died`, body: `<p>${text}</p>${who}${lines.map((l) => `<p>${l}</p>`).join('')}`, options: [{ id: 'ok', label: 'Continue' }] });
    }
    this.assignJobs();
  }

  private brenDies(bren: Villager) {
    const s = this.s;
    const appr = this.apprentice();
    bren.alive = false;
    bren.plan = [];
    s.totals.deaths++;
    s.flags.brenDead = true;
    for (const o of this.present()) if (o.familyId === 1) o.grief += 30;
    const ash = s.buildings.find((b) => b.name === 'Ashford bakehouse');
    let body = `<p>Old Bren Ashford died at ${bren.age}, in the ${SEASONS[s.season % 4].toLowerCase()} of Year ${this.year}. Thirty years he kept the ovens warm.</p>`;
    for (const a of this.present()) if (a.masterId === bren.id) a.masterId = null;
    if (appr) {
      const q = qName(appr.skills.baking);
      body += `<p><b>${this.fullName(appr)}</b>, his apprentice, takes over the ovens. ${appr.name} bakes <b>${q}</b> bread (skill ${Math.round(appr.skills.baking)}).</p>`;
      this.log(`Old Bren Ashford died at ${bren.age}. ${this.fullName(appr)} takes over his ovens.`, true);
      if (ash) ash.history += ` Bren baked here until his death in Year ${this.year}; ${this.fullName(appr)} took over.`;
    } else {
      body += '<p><b>Nobody learned his craft.</b> Edda knows a little; whoever bakes now will bake crude bread, and slowly.</p>';
      this.log(`Old Bren Ashford died at ${bren.age}. His ovens sit cold; nobody learned his craft.`, true);
      if (ash) ash.history += ` Bren baked here until his death in Year ${this.year}. Nobody learned his craft.`;
    }
    s.stats.notes.push('Old Bren Ashford died.');
    onDeathServices(this, bren);
    s.pins = s.pins.filter((id) => id !== bren.id);
    const lines = afterLoss(this, bren, []).filter((l) => !l.includes('apprentice'));
    body += lines.map((l) => `<p>${l}</p>`).join('');
    s.cards.push({ id: 'death', kind: 'death', title: 'Old Bren is dead', body, options: [{ id: 'ok', label: 'Continue' }] });
    this.assignJobs();
  }

  private birth(mother: Villager, father: Villager) {
    const s = this.s;
    const male = this.rand() < 0.5;
    const { name, for: namesake } = babyName(this, male, father, mother);
    const baby = this.makeVillager(s.nextId++, name, father.familyId, male, 0, father.homeId);
    baby.parents = [father.id, mother.id];
    baby.traits = inheritTraits(this, father, mother);
    baby.x = mother.x; baby.z = mother.z;
    s.totals.births++;
    const after = namesake ? `, named for ${male ? 'his' : 'her'} grandparent ${namesake.name}` : '';
    const text = `A ${male ? 'son' : 'daughter'}, ${name}, was born to ${father.name} and ${mother.name} ${famName(this, father.familyId)}${after}.`;
    this.log(text);
    this.moment({ v: mother.id }, `A ${male ? 'son' : 'daughter'}: ${name}!`, 'baby', 'joy');
    s.stats.notes.push(text);
  }

  // ---------------------------------------------------------------- skip ahead
  /** Ends skip-ahead. The toast says how far it went, plus why it stopped when that isn't on screen already. */
  stopSkip(why = '') {
    if (!this.skip) { if (why) this.post({ type: 'toast', text: why }); return; }
    this.skip = false;
    const days = Math.round((this.s.t - this.skipFrom) / DAY_SECS);
    const seasons = Math.round(days / DAYS_PER_SEASON);
    const span = days >= DAYS_PER_SEASON ? `${seasons} season${seasons > 1 ? 's' : ''}` : days >= 1 ? `${days} day${days > 1 ? 's' : ''}` : '';
    const text = [span && `Skipped ahead ${span}.`, why].filter(Boolean).join(' ');
    if (text) this.post({ type: 'toast', text });
  }

  /** Problems coming up later in the season: stop skipping while there is still time to act. */
  private checkWarnings() {
    const s = this.s;
    const into = (s.t % SEASON_SECS) / SEASON_SECS;
    if (into < 0.6 || this.warnedSeason === s.season) return;
    const people = this.present();
    const need = people.reduce((n, v) => n + (v.age < 14 ? EAT.child : EAT.adult), 0);
    const food = s.stock.bread[0] + s.stock.bread[1] + s.stock.bread[2] + s.stock.veg;
    let warn = '';
    if (food < need * 0.9) warn = `Food is short: ${Math.floor(food)} in store, the town eats about ${Math.round(need)} at season's end.`;
    else if (s.season % 4 === 2) {
      const houses = s.buildings.filter((b) => b.kind === 'house' && b.familyId != null && people.some((v) => v.homeId === b.id)).length;
      const wood = houses * WINTER_WOOD_PER_HOUSE;
      if (s.stock.wood < wood) warn = `Winter is coming: ${Math.floor(s.stock.wood)} wood, the houses need ${wood}.`;
    }
    if (!warn) {
      const fc = forecastYear(this);
      if (fc) { if (fc.seasons[0].bal < 0) warn = `The treasury will run out this ${SEASONS[fc.seasons[0].q].toLowerCase()}: about ${fc.seasons[0].bal} ◎ at its end, at last year's pace.`; }
      else { const due = wagesDue(this); if (due > 0 && s.treasury < due) warn = `The treasury holds ${Math.floor(s.treasury)} ◎; next season's wages come to about ${Math.round(due)} ◎.`; }
    }
    if (!warn) return;
    this.warnedSeason = s.season;
    this.stopSkip(warn);
  }

  // ---------------------------------------------------------------- commands
  handle(msg: ToSim) {
    switch (msg.type) {
      case 'speed': this.speed = msg.value; if (this.skip) this.stopSkip(); break;
      case 'skip':
        if (msg.on && !this.skip) { this.skip = true; this.skipFrom = this.s.t; }
        else if (!msg.on) this.stopSkip();
        break;
      case 'place': this.place(msg.kind, msg.x, msg.z, msg.rot); break;
      case 'road': this.addRoad(msg.pts); break;
      case 'undoRoad': {
        const r = this.s.roads[this.s.roads.length - 1];
        if (r && this.s.roads.length > 1) { this.s.roads.pop(); this.rebuildGrid(); }
        break;
      }
      case 'demolish': this.demolish(msg.id); break;
      case 'zone': placeZone(this, msg.x, msg.z, msg.w, msg.d, msg.rot); break;
      case 'unzone': removeZone(this, msg.id); break;
      case 'eraseRoad': this.eraseRoad(msg.x, msg.z); break;
      case 'decide': this.decide(msg.card, msg.option); break;
      case 'quota': {
        const b = this.bById(msg.id);
        if (b) { b.quota = Math.max(0, Math.min(DEFS[b.kind].slots, b.quota + msg.delta)); this.assignJobs(); }
        break;
      }
      case 'sendBread': this.sendBread(); break;
      case 'palisade': if (msg.stone) stoneWalls(this); else raisePalisade(this); break;
      case 'envoy': sendEnvoy(this, msg.town, msg.aim, msg.who); break;
      case 'war': warAct(this, msg.act, msg.id, msg.v, msg.town); break;
      case 'freeFamily': freeFamily(this, msg.id); break;
      case 'policy': setPolicy(this, msg.key, msg.value); break;
      case 'gov': if (msg.act !== 'calm' && stage(this) < POLITICS_STAGE) break; if (msg.act === 'calm') calmCommons(this); else if (msg.act === 'assembly') callAssembly(this); else callCouncil(this); break;
      case 'trade': tradeOrder(this, msg.good, msg.qty); break;
      case 'keepOne': {
        const k = keepList(this).filter((j) => j !== msg.job);
        if (msg.on && DEFAULT_JOB_ORDER.includes(msg.job)) k.push(msg.job);
        this.s.keepOne = k; this.assignJobs();
        break;
      }
      case 'jobOrder':
        if (msg.order.length === DEFAULT_JOB_ORDER.length && DEFAULT_JOB_ORDER.every((j) => msg.order.includes(j))) { this.s.jobOrder = [...msg.order]; this.assignJobs(); }
        break;
      case 'pin': {
        const s = this.s;
        if (s.pins.includes(msg.id)) s.pins = s.pins.filter((id) => id !== msg.id);
        else if (s.pins.length < 2 && this.vById(msg.id)?.alive) s.pins.push(msg.id);
        break;
      }
    }
  }

  place(kind: Kind, x: number, z: number, rot: number) {
    if (kind === 'camp') { this.settle(x, z, rot); return; }
    if (kind === 'house') { this.toast('Families build their own houses: mark a housing zone and they choose their plots.'); return; }
    if (!BUILDABLE.includes(kind)) return;
    if (!kindUnlocked(this, kind)) { this.toast(`${DEFS[kind].label}: not until the town is a ${STAGES[unlockStage(kind)].label.toLowerCase()}.`); return; }
    rot = snapRot(rot);
    const { w, d } = DEFS[kind];
    if (!this.grid.footFree(x, z, w, d, rot)) { this.post({ type: 'toast', text: "Can't build there." }); return; }
    const cost = DEFS[kind].cost;
    if (this.s.stock.wood < cost) { this.post({ type: 'toast', text: `Needs ${cost} wood.` }); return; }
    this.s.stock.wood -= cost;
    const ore = MINE_ORE[kind];
    const rich = ore ? siteOre(kind, x, z, rot) : 0;
    if (ore && rich < ORE_MIN) { this.post({ type: 'toast', text: ore === 'silver' ? 'No silver under this ground. Look for grey rock streaked with white quartz (Layers → Ore).' : 'No bog iron here. It lies in wet ground near the river and in marshy hollows (Layers → Ore).' }); this.s.stock.wood += cost; return; }
    const b = this.makeBuilding(kind, x, z, rot);
    if (ore) b.rich = Math.round(rich * 100) / 100;
    b.status = 'Waiting for builders';
    this.grid.foot(kind === 'field' ? this.grid.field : this.grid.block, x, z, w, d, rot, 1);
    const low = cost > 0 && this.s.stock.wood < 20;
    this.post({ type: 'toast', text: low ? `${DEFS[kind].label} placed. Only ${Math.floor(this.s.stock.wood)} wood left: the ovens need firewood.` : `${DEFS[kind].label} placed. Builders are on their way.` });
    this.assignJobs();
  }

  /** Tear a building down: half its timber comes back (all of it if never finished); goods inside go to the store. */
  demolish(id: number) {
    const s = this.s;
    const b = this.bById(id);
    if (!b) return;
    const people = this.present();
    const residents = people.filter((v) => v.homeId === b.id);
    if (b.kind === 'cemetery' && (b.graves?.length ?? 0) > 0) { this.toast('The dead lie here. The town won\'t dig them up.'); return; }
    const stores = s.buildings.filter((o) => (o.kind === 'storehouse' || o.kind === 'camp') && o.built >= 1);
    if ((b.kind === 'storehouse' || b.kind === 'camp') && b.built >= 1 && stores.length <= 1) { this.toast('The town needs somewhere to keep its goods: build a storehouse first.'); return; }
    if (residents.length) {
      const fam = s.families.find((f) => f.id === b.familyId);
      const free = s.buildings.find((o) => o !== b && o.kind === 'house' && o.built >= 1 && o.familyId == null);
      if (b.kind === 'camp') { this.toast(`${residents.length} people still sleep at the camp. Build them houses first.`); return; }
      if (!free) { this.toast(`${fam ? `The ${fam.name}s live` : 'A family lives'} here and have nowhere to go. Build an empty house first.`); return; }
      movePeople(this, residents, free);
      if (fam) claimHouse(this, free, fam, this.vById(fam.headId) ?? residents[0]);
      if (fam) this.log(`The ${fam.name}s move out of ${b.name.toLowerCase()} into ${free.name.toLowerCase()}.`);
    }
    // Goods inside go back to the town's store.
    const st = s.stock;
    st.wheat += b.inp.wheat + 0; st.flour += b.inp.flour + b.out.flour; st.wood += b.inp.wood;
    st.ore += b.inp.ore ?? 0; st.charcoal += b.inp.charcoal ?? 0; st.iron += b.inp.iron ?? 0;
    for (let q = 0; q < 3; q++) { st.bread[q] += b.out.bread[q]; st.tools[q] += b.out.tools?.[q] ?? 0; }
    for (const [g, n] of Object.entries(b.out.goods ?? {})) (st as unknown as Record<string, number>)[g] = ((st as unknown as Record<string, number>)[g] ?? 0) + (n ?? 0);
    const refund = b.built >= 1 ? Math.floor(DEFS[b.kind].cost / 2) : DEFS[b.kind].cost;
    st.wood += refund;
    // Anyone working there or on their way stops and thinks again.
    for (const v of people) {
      const touches = v.jobB === b.id || v.plan.some((p) => ('b' in p && p.b === b.id) || ('from' in p && p.from === b.id) || ('to' in p && p.to === b.id));
      if (!touches) continue;
      if (v.inside) { const [x, z] = this.door(b); v.x = x; v.z = z; v.inside = false; }
      if (v.jobB === b.id) v.jobB = null;
      if (v.carry) { this.depositToStock(v.carry); v.carry = null; }
      v.plan = []; v.path = []; v.stepT = 0;
    }
    s.buildings.splice(s.buildings.indexOf(b), 1);
    this.rebuildGrid();
    this.log(`${b.name} is torn down.`);
    this.toast(`${b.name} torn down.${refund ? ` ${refund} wood back.` : ''}`);
    this.assignJobs();
  }

  /** Remove the road nearest a point (the old road east can't be removed: it's how traders come). */
  eraseRoad(x: number, z: number) {
    const s = this.s;
    let best = -1, bd = 3;
    s.roads.forEach((r, i) => {
      if (i === 0) return;
      for (let k = 0; k + 3 < r.pts.length; k += 2) {
        const d = segPointDist(x, z, r.pts[k], r.pts[k + 1], r.pts[k + 2], r.pts[k + 3]);
        if (d < bd) { bd = d; best = i; }
      }
    });
    if (best < 0) { if (s.roads.length && segNear(s.roads[0].pts, x, z)) this.toast('The road east stays: traders and envoys come by it.'); return; }
    s.roads.splice(best, 1);
    this.rebuildGrid();
  }

  addRoad(pts: number[]) {
    if (pts.length < 4) return;
    let len = 0;
    for (let i = 0; i + 3 < pts.length; i += 2) len += Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
    if (len < 2) return;
    this.s.roads.push({ id: this.s.nextId++, pts });
    this.grid.rasterRoad(pts, 1);
  }

  decide(cardId: string, option: string) {
    const s = this.s;
    const card = s.cards[0];
    if (!card || card.id !== cardId) return;
    s.cards.shift();
    switch (cardId) {
      case 'apprentice': {
        if (option === 'later') { this.log('Bren works alone. He grumbles about it.'); break; }
        const v = this.vById(Number(option));
        if (!v?.alive || v.gone) break;
        v.masterId = this.bren()?.id ?? null;
        this.log(`Bren Ashford takes ${this.fullName(v)} as his apprentice.`, true);
        if (v.name === 'Osric') for (const o of this.present()) if (o.familyId === 3 && o !== v) o.mood -= 6;
        this.assignJobs();
        break;
      }
      case 'request': {
        const r = s.east.request;
        if (!r) break;
        if (option === 'accept') { r.accepted = true; this.log(`We promised Eastmere ${r.need} fine bread before winter.`); }
        else { s.east.opinion = Math.max(0, s.east.opinion - 10); s.east.request = null; this.log("We refused Eastmere's request."); }
        break;
      }
      case 'marriage': {
        const wren = this.present().find((v) => v.name === 'Wren');
        const piers = this.present().find((v) => v.name === 'Piers');
        if (option === 'wren' && wren) {
          this.sendAway(wren);
          s.east.opinion = Math.min(100, s.east.opinion + 25);
          s.east.married = this.fullName(wren);
          s.flags.alliance = true;
          this.log("Wren Harrow leaves to marry the son of Eastmere's headman. The towns are bound by marriage.", true);
          if (wren.masterId != null) { wren.masterId = null; this.log('Bren has lost her as an apprentice to Eastmere.'); }
          for (const o of this.present()) if (o.familyId === 4) o.grief += 10;
        } else if (option === 'piers' && piers) {
          if (s.east.opinion >= 55) {
            this.sendAway(piers);
            s.east.opinion = Math.min(100, s.east.opinion + 15);
            s.east.married = this.fullName(piers);
            s.flags.alliance = true;
            this.log("Piers Harrow leaves to marry the daughter of Eastmere's headman.", true);
          } else {
            s.east.opinion = Math.max(0, s.east.opinion - 10);
            this.log("Eastmere's headman took our offer of Piers as an insult.");
          }
        } else {
          s.east.opinion = Math.max(0, s.east.opinion - 15);
          this.log("We refused Eastmere's offer of marriage.");
        }
        this.assignJobs();
        break;
      }
      case 'end':
        if (option === 'new') { this.newGame(); break; }
        s.flags.endless = true;
        break;
      default:
        if (!decideUnrest(this, cardId, option) && !decideHousing(this, cardId, option) && !decideAsk(this, cardId, option) && !decideGov(this, cardId, option) && !decideFaith(this, cardId, option) && !decideRegion(this, cardId, option) && !decideWar(this, cardId, option) && !decideCaptives(this, cardId, option)) decidePeople(this, cardId, option);
    }
  }

  sendAway(v: Villager) {
    const home = this.bById(v.homeId);
    if (home && v.inside) { const [x, z] = this.door(home); v.x = x; v.z = z; }
    v.job = 'envoy';
    v.inside = false;
    v.away = false;
    v.plan = [this.walkTo(EAST_EDGE.x, EAST_EDGE.z), { t: 'depart' }];
    v.path = [];
  }

  canSend() {
    const r = this.s.east.request;
    return !!r && r.accepted && this.s.stock.bread[1] + this.s.stock.bread[2] >= r.need;
  }

  sendBread() {
    const s = this.s;
    const r = s.east.request;
    if (!r || !this.canSend()) return;
    const sent: BreadQ = [0, 0, 0];
    let left = r.need;
    for (const q of [2, 1] as const) { const n = Math.min(left, s.stock.bread[q]); s.stock.bread[q] -= n; sent[q] += n; left -= n; }
    const envoy = this.present().find((v) => v.name === 'Piers' && v.job !== 'envoy')
      ?? this.present().find((v) => v.age >= 16 && v.masterId == null && v.job !== 'baker' && v.job !== 'envoy');
    if (envoy) {
      const home = this.bById(envoy.homeId);
      if (envoy.inside && home) { const [x, z] = this.door(home); envoy.x = x; envoy.z = z; }
      envoy.inside = false;
      envoy.job = 'envoy';
      envoy.carry = { bread: sent };
      const [hx, hz] = home ? this.door(home) : [0, 0];
      envoy.plan = [this.walkTo(EAST_EDGE.x, EAST_EDGE.z), { t: 'away', secs: 20 }, this.walkTo(hx, hz)];
      envoy.path = [];
      this.log(`${this.fullName(envoy)} carries ${r.need} bread to Eastmere.`);
    }
    let gain = 15;
    if (sent[2] >= 5) { gain += 10; this.log("Eastmere's headman praises our masterwork bread."); }
    s.east.opinion = Math.min(100, s.east.opinion + gain);
    if (r.reward === 'tools') { s.stock.tools[1] += 12; this.log('Eastmere sends a cart of 12 fine iron tools.', true); }
    if (r.reward === 'seed') { s.bonus.seed = true; this.log('Eastmere sends good seed grain. Our fields will yield more.', true); }
    if (r.reward === 'family') this.familyArrives();
    s.east.request = null;
    this.assignJobs();
  }

  private familyArrives() {
    const s = this.s;
    const empty = s.buildings.find((b) => b.kind === 'house' && b.built >= 1 && b.familyId == null);
    if (!empty && !landForNewcomers(this, false)) return;
    const fam = { ...EAST_FAMILY, headId: null, purse: 25, garden: 0, earned: 0, spent: 0 };
    s.families.push(fam);
    const house = empty ?? newcomerSite(this, fam, 3); // no empty house: they build on a plot in a housing zone
    if (!house) return;
    if (empty) {
      house.familyId = EAST_FAMILY.id;
      house.name = 'Marlow house';
      house.history += ` In Year ${this.year} the Marlows came from Eastmere and made it their home.`;
    }
    const mk = (name: string, male: boolean, age: number, traits: string[]) => {
      const v = this.makeVillager(s.nextId++, name, EAST_FAMILY.id, male, age, house.id);
      v.traits = traits;
      v.x = EAST_EDGE.x; v.z = EAST_EDGE.z;
      return v;
    };
    const hal = mk('Hal', true, 33, ['Hardworking']);
    const joan = mk('Joan', false, 31, ['Clever']);
    hal.skills.farming = 55; hal.skills.building = 30; joan.skills.farming = 40; joan.skills.milling = 30;
    const kit = mk('Kit', true, 10, []);
    hal.spouseId = joan.id; joan.spouseId = hal.id; kit.parents = [hal.id, joan.id];
    for (const v of [hal, joan, kit]) v.plan = [this.walkB(house)];
    updateHeads(this, true);
    this.log(empty ? 'The Marlows, a family from Eastmere, come to settle in the empty cottage.' : 'The Marlows, a family from Eastmere, come to settle and stake out a plot to build on.', true);
  }

  // ---------------------------------------------------------------- output
  frame() {
    const vs = this.s.villagers.filter((v) => v.alive && !v.gone);
    const ids = new Int32Array(vs.length);
    const pos = new Float32Array(vs.length * FRAME_STRIDE);
    const event = (this.keyCache ??= keyInfo(this)).event;
    vs.forEach((v, i) => {
      ids[i] = v.id;
      const o = i * FRAME_STRIDE;
      pos[o] = v.x; pos[o + 1] = v.z; pos[o + 2] = v.heading;
      const st0 = v.plan[0];
      const indoors = st0 && ((st0.t === 'wait' && st0.hide) || (st0.t === 'work' && INDOOR_OPS.includes(st0.op) && v.pathI === 0 && !v.path.length));
      let flags = !v.inside && !v.away && !indoors ? FLAG_VISIBLE : 0;
      if (event.has(v.id)) flags |= FLAG_NOTABLE;
      const c = v.carry;
      const code = !c ? 0 : c.bread ? CARRY_CODES.bread : c.tools ? CARRY_CODES.tools : c.iron ? CARRY_CODES.iron : c.ore ? CARRY_CODES.ore : c.charcoal ? CARRY_CODES.charcoal
        : c.flour ? CARRY_CODES.flour : c.wheat ? CARRY_CODES.wheat : c.wood ? CARRY_CODES.wood : c.veg ? CARRY_CODES.veg : c.stone ? CARRY_CODES.stone : 0;
      flags |= code << 2;
      if (v.age < 8) flags |= FLAG_CHILD; else if (v.age < 14) flags |= FLAG_YOUTH;
      if (v.job === 'carter' && v.carry && !v.inside) flags |= FLAG_CART;
      if (v.job === 'trader' && (this.s.trade as { trip?: { traderId: number } | null } | undefined)?.trip?.traderId === v.id) flags |= FLAG_CART;
      const look = st0?.t === 'work' && !indoors ? WORK_LOOK[st0.op] : 0;
      if (look) flags |= look << WORK_SHIFT;
      pos[o + 3] = flags;
    });
    this.post({ type: 'frame', t: this.s.t, ids, pos }, [ids.buffer, pos.buffer]);
  }

  /** Why a workplace needs nobody right now, or null. */
  idleReason(b: Building): string | null {
    const st = this.s.stock;
    if (b.kind === 'field' && st.wheat >= Math.max(WHEAT_ENOUGH, this.present().length * 20)) return 'Lying fallow: plenty of wheat in store';
    if (b.kind === 'mill' && st.flour >= FLOUR_ENOUGH) return 'Enough flour in store';
    if (b.kind === 'mill' && st.wheat < MILL.in && b.inp.wheat < MILL.in) return 'Waiting for wheat';
    if (b.kind === 'bakehouse' && st.flour < BAKE.flour && b.inp.flour < BAKE.flour) return 'Waiting for flour';
    if (b.kind === 'bakehouse' && st.wood < BAKE.wood && b.inp.wood < BAKE.wood) return 'Waiting for firewood';
    if (b.kind === 'woodcutter' && st.wood >= this.woodEnough()) return 'Enough wood in store';
    return industryIdle(this, b) ?? brewhouseIdle(this, b);
  }
  private woodEnough() {
    const houses = this.s.buildings.filter((b) => b.kind === 'house' && b.familyId != null).length;
    return Math.max(WOOD_ENOUGH, houses * WINTER_WOOD_PER_HOUSE * 2 + 60);
  }

  /** The Work list: workers and open places per job, in the player's order. */
  private workRows(): WorkRow[] {
    const s = this.s;
    const built = (k: Kind) => s.buildings.filter((b) => b.kind === k && b.built >= 1);
    const quota = (k: Kind) => built(k).reduce((n, b) => n + (this.idleReason(b) ? 0 : b.quota), 0);
    const places: Record<WorkJob, number> = {
      priest: built('chapel').length ? 1 : 0, healer: quota('healer'), baker: quota('bakehouse'), miller: built('mill').length ? quota('mill') : 1,
      farmer: s.season % 4 === 3 ? 0 : quota('field'), woodcutter: quota('woodcutter'),
      builder: Math.min(MAX_BUILDERS, s.buildings.filter((b) => b.built < 1).length * 2),
      gravedigger: built('cemetery').length && s.burials.length ? 1 : 0,
      smith: quota('smithy'), smelter: quota('bloomery'), burner: quota('charcoal'), digger: quota('diggings'), quarrier: quota('quarry'), miner: quota('silvermine'),
      carter: carterPlaces(this), brewer: quota('brewhouse'), taverner: built('tavern').length, soldier: quota('barracks'),
    };
    // A job shows in the list only once the town has its kind of work (builders and millers, who can grind by hand, always).
    const has = (k: Kind) => built(k).length > 0;
    const shown: Record<WorkJob, boolean> = {
      priest: has('chapel'), healer: has('healer'), gravedigger: has('cemetery'), builder: true, farmer: has('field'), baker: has('bakehouse'), miller: true,
      woodcutter: has('woodcutter'), smith: has('smithy'), smelter: has('bloomery'), burner: has('charcoal'), digger: has('diggings'), quarrier: has('quarry'), miner: has('silvermine'), carter: hasWorkshops(this), brewer: has('brewhouse'), taverner: has('tavern'), soldier: has('barracks'),
    };
    const count: Record<string, number> = {};
    for (const v of this.present()) if (v.job && v.masterId == null) count[v.job] = (count[v.job] ?? 0) + 1;
    const keep = keepList(this);
    return s.jobOrder.map((job) => ({ job, workers: count[job] ?? 0, places: places[job], shown: shown[job] || (count[job] ?? 0) > 0, keep: keep.includes(job) }));
  }

  uiState(): UIState {
    const s = this.s;
    const info = this.keyCache = keyInfo(this);
    const workers: Record<number, number[]> = {};
    const progress: Record<number, number> = {};
    const views: VillagerView[] = [];
    for (const v of this.present()) {
      if (v.jobB != null && v.job !== 'gardener' && v.job !== 'child') (workers[v.jobB] ??= []).push(v.id);
      const st0 = v.plan[0];
      if (st0?.t === 'work' && !['build', 'plant', 'tend', 'harvest', 'garden'].includes(st0.op)) progress[st0.b] = Math.max(progress[st0.b] ?? 0, Math.min(1, v.stepT / st0.secs));
      views.push(this.view(v, info));
    }
    return {
      t: s.t, season: s.season, speed: this.speed, skipping: this.skip, paused: s.cards.length > 0 || this.speed === 0, settling: s.flags.settled === false,
      stage: {
        n: stage(this), label: STAGES[stage(this)].label,
        locked: Object.fromEntries(BUILDABLE.filter((k) => !kindUnlocked(this, k)).map((k) => [k, STAGES[unlockStage(k)].label])),
        lawsLocked: Object.fromEntries((['wages', 'prices', 'toll', 'tax', 'relief', 'residence', 'inheritance'] as PolicyKey[]).filter((k) => !lawUnlocked(this, k)).map((k) => [k, STAGES[lawStage(k)].label])),
        tithe: stage(this) >= WEALTH_TITHE_STAGE, politics: stage(this) >= POLITICS_STAGE,
      },
      money: moneyView(this), forecast: forecastYear(this),
      lastSummary: s.lastSummary ?? null,
      fires: fireView(this),
      zones: s.zones ?? [],
      housing: housingView(this),
      steward: s.flags.settled === false
        ? { issues: [], aim: { text: 'Choose where to settle', why: 'Near the road, with woods for timber and open ground for fields. Move the map and tap Settle here.', progress: 0, n: 1, of: 1 } }
        : (() => { const w = this.workRows(); return { issues: stewardIssues(this, w), aim: stewardAim(this) }; })(),
      market: marketView(this), tavern: tavernView(this), drill: drillView(this),
      faith: { priest: (() => { const p = priestOf(this); return p ? this.fullName(p) : null; })(), festivalYears: s.festival?.kept ?? 0, festivalMood: Math.round(s.festival?.mood ?? 0), devout: this.present().filter(devout).length },
      stock: s.stock, pop: views.length, mood: this.townMood(), villagers: views, buildings: s.buildings,
      families: s.families, familyViews: this.familyViews(), key: info.key,
      prod: { now: s.prodNow ?? {}, held: held(s), hist: s.prodHist ?? [] }, roads: s.roads, chronicle: s.chronicle.slice(-60), east: s.east, region: regionView(this), workers, progress, canSend: this.canSend(), policies: s.policies, work: this.workRows(),
      treasury: s.treasury, prices: s.prices, ledger: s.ledger, trade: tradeView(this), wagesDue: wagesDue(this),
      council: council(this).map((f) => ({ id: f.id, seat: f.id === s.power?.rulerId ? 'ruler' as const : 'council' as const, standing: standing(this, f) })),
      rulerSince: s.power?.since ?? 0, lawReactions: this.lawReactions(),
      gov: this.govView(),
      unrest: { level: Math.round(s.unrest?.level ?? 0), stage: s.unrest?.stage ?? 0, why: s.unrest?.why ?? [], strike: s.unrest?.strike === s.season },
    };
  }

  private govView() {
    const s = this.s;
    const type = s.gov?.type ?? 'chieftain';
    const lawCosts: Record<string, Record<string, number>> = {};
    for (const key of Object.keys(LAWS) as (keyof typeof LAWS)[]) {
      lawCosts[key] = {};
      for (const v of Object.keys(LAWS[key])) if (v !== s.policies[key]) lawCosts[key][v] = lawCost(this, key, v);
    }
    return { type, label: GOV[type].label, desc: GOV[type].desc, since: s.gov?.since ?? 0, influence: Math.floor(s.influence ?? 0), lawCosts, calmCost: CALM_COST, reformCost: REFORM_COST, assemblyCost: ASSEMBLY_COST,
      pending: s.gov?.pending ? `${(LAWS[s.gov.pending.key] as Record<string, { label: string }>)[s.gov.pending.value].label.toLowerCase()}` : null };
  }

  private lawReactions() {
    const out: Record<string, Record<string, [number, number][]>> = {};
    for (const key of Object.keys(LAWS) as (keyof typeof LAWS)[]) {
      out[key] = {};
      const cur = this.s.policies[key] as string;
      const com = commons(this);
      for (const v of Object.keys(LAWS[key])) {
        const sum = com.reduce((a, f) => a + stance(this, f, key, v) - stance(this, f, key, cur), 0);
        out[key][v] = [...reaction(this, key, v), [-1, Math.sign(sum)]]; // -1 = the commons as a whole
      }
    }
    return out;
  }

  private familyViews(): FamilyView[] {
    const s = this.s;
    const out: FamilyView[] = [];
    const seats = new Map(council(this).map((f) => [f.id, f.id === s.power?.rulerId ? 'ruler' as const : 'council' as const]));
    for (const f of s.families) {
      const members = this.present().filter((v) => v.familyId === f.id).sort((a, b) => b.age - a.age);
      if (!members.length) continue;
      let best: FamilyView['bestSkill'] = null;
      for (const v of members) for (const t of TRADES) if (v.skills[t] >= 1 && (!best || v.skills[t] > best.skill)) best = { trade: t, skill: Math.round(v.skills[t]), id: v.id };
      out.push({
        id: f.id, name: f.name, color: f.color, trade: f.trade, headId: f.headId, members: members.map((v) => v.id),
        houses: s.buildings.filter((b) => b.kind === 'house' && b.familyId === f.id).map((b) => b.id), bestSkill: best,
        purse: Math.floor(f.purse), tier: familyTier(this, f), net: Math.round(f.earned - f.spent),
        standing: standing(this, f), favor: Math.round(f.favor ?? 0), seat: seats.get(f.id) ?? null, captive: captiveView(this, f), backer: f.backer ? this.s.region?.towns.find((t) => t.id === f.backer)?.name : undefined,
        allies: allies(this, f).map((o) => o.id), feuds: feuds(this, f).map((o) => o.id),
        ambition: AMBITION_LABEL[ambitionOf(this, f)], promises: promisesFor(this, f.id), ...debtsOf(this, f),
        owns: s.buildings.filter((b) => b.kind === 'house' && b.ownerId === f.id).length,
        rents: s.buildings.filter((b) => b.kind === 'house' && b.ownerId === f.id && b.familyId != null && b.familyId !== f.id).length,
      });
    }
    return out.sort((a, b) => b.members.length - a.members.length);
  }

  private ref(o: Villager): PersonRef { return { id: o.id, name: this.fullName(o), alive: o.alive, gone: o.gone }; }

  private view(v: Villager, info: KeyInfo): VillagerView {
    const ref = (id: number | null) => { const o = this.vById(id); return o ? this.ref(o) : null; };
    const master = this.vById(v.masterId);
    const job = v.masterId != null && master ? `Apprentice ${v.job === 'child' || v.job === 'gardener' ? '' : ''}to ${master.name}`.replace('  ', ' ')
      : v.job === 'baker' ? (v.name === 'Bren' && v.familyId === 1 ? 'Master baker' : 'Baker')
        : v.job === 'miller' ? (['house', 'camp'].includes(this.bById(v.jobB)?.kind ?? '') ? 'Miller (hand quern)' : 'Miller')
          : v.job === 'child' ? 'Child' : v.job === 'gardener' && retired(this, v) ? 'Retired (tends the garden)' : v.job === 'envoy' ? 'Traveling' : v.job === 'trader' ? 'Trading in Eastmere' : v.job ? v.job[0].toUpperCase() + v.job.slice(1) : 'Idle';
    const skills = Object.fromEntries(TRADES.map((t) => [t, Math.round(v.skills[t])])) as VillagerView['skills'];
    const roles = info.roles.get(v.id) ?? [];
    return {
      id: v.id, name: this.fullName(v), familyId: v.familyId, age: v.age, male: v.male, traits: v.traits, job, role: (v.masterId != null && master ? master.job : v.job),
      skills, mood: Math.round(v.mood), thought: this.thought(v),
      notable: info.key.includes(v.id), roles, pinned: this.s.pins.includes(v.id),
      apprentice: v.masterId != null, master: master ? this.ref(master) : null,
      apprentices: this.present().filter((o) => o.masterId === v.id).map((o) => this.ref(o)),
      bornFamily: v.bornFamilyId === v.familyId ? null : v.bornFamilyId === -1 ? 'stranger from Eastmere' : famName(this, v.bornFamilyId),
      sick: v.sick > 0, hungry: v.hungry > 0,
      spouse: ref(v.spouseId),
      parents: v.parents.map((id) => ref(id)).filter((r): r is PersonRef => !!r),
      children: this.s.villagers.filter((o) => o.parents.includes(v.id)).map((o) => this.ref(o)),
      home: this.bById(v.homeId)?.name ?? '', homeId: v.homeId, tool: v.tool, wage: Math.round(v.wage),
    };
  }

  private thought(v: Villager): string {
    const s = this.s;
    const season = s.season % 4;
    const pick = (opts: string[]) => opts[(v.id + s.season) % opts.length];
    const bren = this.bren();
    if (v.sick > 0) return 'I can\'t stop shivering.';
    if (v.hungry > 0) return pick(['My belly aches.', 'There was not enough bread.']);
    if (v.grief > 15) return v.familyId === 1 && s.flags.brenDead ? 'The house is too quiet without Bren.' : 'I keep thinking of the ones we lost.';
    if (v.name === 'Bren' && v.familyId === 1) {
      const a = this.apprentice();
      if (!a) return pick(['Who will keep the ovens when I\'m gone?', 'Thirty years at these ovens, and nobody to leave them to.']);
      return a.skills.baking > 50 ? `${a.name} has good hands. Better than mine were.` : `${a.name} kneads like a mule. We'll get there.`;
    }
    if (v.masterId != null && v.masterId === bren?.id) return v.traits.includes('Clever') ? 'Bren says I learn too fast for my own good.' : v.traits.includes('Strong') ? 'I can knead all day. The rest is harder.' : 'Bren hums when the loaves come out right.';
    if (v.job === 'farmer' && season === 2) return 'Get the wheat in before the frost.';
    if (v.job === 'farmer' && season === 0) return 'Good soil this year, if the rain holds.';
    if (v.job === 'miller' && ['house', 'camp'].includes(this.bById(v.jobB)?.kind ?? '')) return 'My arms ache from the quern. We need a mill.';
    const m = this.vById(v.masterId);
    if (m) return pick([`${m.name} says I'm getting the hang of it.`, `One day I'll be as good as ${m.name}.`]);
    if (this.s.families.some((f) => f.headId === v.id) && v.age > 30) return pick(['The family looks to me now.', 'I must see the young ones settled.']);
    if (v.age >= 18 && v.age <= 30 && v.spouseId == null) return pick(['Time I was married, they keep telling me.', 'Nobody in this town catches my eye.']);
    if (crowded(this, v.homeId)) return pick(['Seven under one roof. I can\'t hear myself think.', 'We need a house of our own.']);
    if (v.name === 'Wren' && !s.east.married) return 'They say the boys in Eastmere are handsome.';
    if (v.name === 'Piers') return 'One day I\'ll see what lies past Eastmere.';
    if (v.age < 14) return pick(['When I grow up I\'ll bake like Bren.', 'I found a frog by the well.', 'Ned says the woods have wolves.']);
    if (season === 3) return s.stock.wood < 10 ? 'The woodpile is nearly gone.' : 'Long nights. Good for sleeping.';
    if (v.carry && !this.grid.isRoad(v.x, v.z)) return 'Heavy load, and such a long walk.';
    if (v.mood >= 70) return pick(['A good year, this.', 'Fine bread on the table. What more is there?']);
    if (v.mood < 40) return pick(['Things were better when I was young.', 'Something has to change.']);
    if (bren && !bren.alive && v.familyId !== 1) return 'The bread isn\'t what it was in Bren\'s day.';
    return pick(['Another day, another task.', 'The weather will turn soon.', 'I hope the harvest is good.']);
  }
}

export function moodLabel(m: number) {
  return m >= 70 ? 'happy' : m >= 55 ? 'content' : m >= 40 ? 'uneasy' : 'miserable';
}

function segPointDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}
function segNear(pts: number[], x: number, z: number) {
  for (let k = 0; k + 3 < pts.length; k += 2) if (segPointDist(x, z, pts[k], pts[k + 1], pts[k + 2], pts[k + 3]) < 3) return true;
  return false;
}
