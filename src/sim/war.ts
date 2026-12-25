// War (GAME_DESIGN 12.6–12.7): soldiers are villagers, so every battle costs the town people and what they knew.
// One war at a time. A war opens on a preview: both armies, the terrain of the three lanes, who is at risk (exempt
// them at the cost of a weaker army), a guess at the outcome, and the way out (pay them off, let them raid, or turn
// back). Then the battle: three lanes across the screen, our units on the left. Units advance, hold, flank (once
// their own lane is clear) or retreat; archers shoot what is in range; morale breaks units long before they're
// wiped out; a captain has one ability. The attacker must break the defender by sunset. Town time stands still
// while the armies are out. Afterwards the dead are buried, the wounded heal, captives are ransomed or kept, and
// the winner names the terms.
import { CRAFT, deserters, keepCaptives } from './captives';
import type { Sim } from './sim';
import type { Battle, Neighbour, Order, Terrain, TownId, Unit, UnitKind, Villager, War } from './types';
import { DAY_SECS, EAST_EDGE } from './data';
import { afterLoss, keyInfo } from './people';
import { familyComes } from './lineage';
import { levyPeople, raidTown, soldiersOf, titleOf, warEnded } from './region';
import { DRILL_ARCHER, drillOf, hasGround } from './drill';
import { inside as insideRing, palisade, wallCover } from './walls';
/** The town stands behind finished stone walls. */
const stoneUp = (sim: Sim) => (palisade(sim)?.stone ?? 0) >= 1;
import { NO_BURN, burnFor } from './fire';

// ------------------------------------------------------------------ tuning
/** Field width in columns; our units start on the left. */
const W = 10;
const SUNSET = 150; // seconds of battle before the attacker must withdraw
const SPEED: Record<UnitKind, number> = { levy: 0.22, warriors: 0.22, archers: 0.18, allies: 0.24 };
/** Men each man takes down per second in melee. */
const HIT: Record<UnitKind, number> = { levy: 0.007, warriors: 0.012, archers: 0.003, allies: 0.009 };
const ARROW = 0.005, RANGE = 4.5, CONTACT = 0.8;
const BREAK = 25;
const ABILITY: Record<string, string> = { Strong: 'Charge', Stubborn: 'Shield wall', Cheerful: 'Rally', Charming: 'Rally', Kind: 'Rally', Shrewd: 'Feint', Clever: 'Feint' };
const PLACES = ['the Ford', 'Crow Hill', 'the Old Road', 'Thorn Lane', 'the Beck', 'Greywater', 'Ash Field', 'the Mill Stream', "Hob's Bridge", 'the Long Barrow', 'Bracken Hill', 'the Stone Cross'];

const war = (sim: Sim) => sim.s.war ?? null;
const town = (sim: Sim, id: TownId) => sim.s.region!.towns.find((t) => t.id === id)!;
/** The battle's own dice (seeded and saved, so a battle plays the same whether or not it was saved midway). */
function rnd(b: Battle) { b.seed = (b.seed * 16807) % 2147483647; return b.seed / 2147483647; }

// ------------------------------------------------------------------ armies
function ourArmy(sim: Sim, w: War, n: Neighbour): Unit[] {
  const called = levyPeople(sim).filter((v) => !w.exempt.includes(v.id));
  // Captive men who never took to the town go over to their homeland when we fight it.
  const gone = deserters(sim, n.id, called);
  w.deserters = gone.map((v) => v.id);
  const all = called.filter((v) => !gone.includes(v));
  const soldiers = all.filter((v) => v.job === 'soldier'), men = all.filter((v) => v.job !== 'soldier');
  const ground = hasGround(sim);
  const outdoors = (v: Villager) => ['woodcutter', 'burner', 'carter', 'digger', 'gravedigger'].includes(v.job ?? '') || (ground && (v.drill ?? 0) >= DRILL_ARCHER);
  let archers = men.filter(outdoors).sort((a, b) => (b.drill ?? 0) - (a.drill ?? 0)).slice(0, Math.round(men.length * 0.35));
  if (archers.length < 3) archers = [];
  const rest = men.filter((v) => !archers.includes(v));
  const groups: [UnitKind, Villager[], string][] = [];
  if (soldiers.length) groups.push(['warriors', soldiers, 'Men-at-arms']); // the barracks: first into the line
  if (rest.length > 12) { const h = Math.ceil(rest.length / 2); groups.push(['levy', rest.slice(0, h), 'Levy'], ['levy', rest.slice(h), 'Second levy']); }
  else if (rest.length) groups.push(['levy', rest, 'Levy']);
  if (archers.length) groups.push(['archers', archers, 'Archers']);
  const fine = sim.s.stock.tools[1] + sim.s.stock.tools[2];
  let id = 1;
  const units: Unit[] = groups.map(([kind, vs, name]) => {
    const cap = [...vs].sort((a, b) => (keyRank(sim, b) - keyRank(sim, a)) || b.age - a.age)[0];
    const drill = vs.reduce((a, v) => a + drillOf(v), 0) / vs.length;
    const q = Math.min(3, 1 + (drill >= 40 ? 1 : 0) + (drill >= 80 ? 1 : 0) + (fine >= all.length ? 1 : 0));
    const ab = cap.traits.map((t) => ABILITY[t]).find(Boolean) ?? (kind === 'warriors' ? 'Shield wall' : null);
    return mkUnit(id++, 0, kind, name, vs.length, q, sim.fullName(cap), cap.id, ab, vs.map((v) => v.id));
  });
  // Sellswords, if hired: they fight in the line.
  if (w.mercs?.hired) units.push(mkUnit(id++, 0, 'allies', 'Sellswords', w.mercs.men, 2, 'their captain', null, 'Charge', []));
  // Lanes: melee units spread from the middle out; archers stand behind the middle.
  const melee = units.filter((u) => u.kind !== 'archers');
  const order = [1, 0, 2];
  melee.forEach((u, i) => { u.lane = order[i % 3]; });
  for (const u of units) if (u.kind === 'archers') { u.lane = 1; u.x = 0.6; u.order = 'hold'; }
  // A defence pact: allies come, held in reserve.
  // A sworn town sends men to every war of ours (a third of its fighters, and they come grudgingly: seasoned, no better).
  for (const a of sim.s.region!.towns) if (a.id !== n.id && ((w.attacker === 1 && a.pacts.defence && a.pacts.defence > sim.s.season) || (a.pacts.vassal && a.pacts.vassal > sim.s.season))) {
    const m = Math.max(3, Math.round(soldiersOf(a) * 0.3));
    const u = mkUnit(id++, 0, 'allies', `${a.name}'s men`, m, 2, `${titleOf(a)} ${a.leader.name}'s captain`, null, a.pacts.vassal ? null : 'Charge', []);
    u.lane = null; units.push(u);
  }
  return units;
}
const keyRank = (sim: Sim, v: Villager) => (sim.s.families.find((f) => f.id === v.familyId)?.headId === v.id ? 2 : 0) + (v.traits.includes('Veteran') ? 1 : 0);

function enemyArmy(sim: Sim, n: Neighbour): Unit[] {
  const field = Math.max(4, Math.round(soldiersOf(n) * 0.85));
  const lordly = n.gov === 'lord' || n.gov === 'tyrant';
  const warriors = lordly ? Math.round(field * 0.3) : 0, archers0 = Math.round(field * 0.2), archers = archers0 >= 2 ? archers0 : 0, levy = field - warriors - archers;
  const q = 1 + (n.leader.traits.includes('Warlike') ? 1 : 0);
  const names = ['Osgar', 'Brand', 'Ulf', 'Cuthred', 'Beorn', 'Wystan', 'Tostig', 'Leofric'];
  const units: Unit[] = [];
  let id = 101;
  const add = (kind: UnitKind, men: number, name: string, cap: string, lane: number, ab: string | null) => { if (men >= 1) { const u = mkUnit(id++, 1, kind, name, men, Math.min(3, q + (kind === 'warriors' ? 1 : 0)), cap, null, ab, []); u.lane = lane; units.push(u); } };
  if (levy > 10) { add('levy', Math.ceil(levy / 2), `${n.name} levy`, names[0], 0, null); add('levy', Math.floor(levy / 2), `${n.name} levy`, names[1], 2, null); }
  else add('levy', levy, `${n.name} levy`, names[0], lordly ? 0 : 1, null);
  add('warriors', warriors, `${titleOf(n)} ${n.leader.name}'s men`, `${titleOf(n)} ${n.leader.name}`, 1, n.leader.traits.includes('Warlike') ? 'Charge' : 'Rally');
  add('archers', archers, `${n.name} bowmen`, names[2], 1, null);
  if (!units.some((u) => u.lane === 1 && u.kind !== 'archers')) { const l = units.find((u) => u.kind === 'levy'); if (l) l.lane = 1; }
  for (const u of units) { u.x = u.kind === 'archers' ? W - 0.6 : W - 1.5; if (u.kind === 'archers') u.order = 'hold'; }
  return units;
}

function mkUnit(id: number, side: 0 | 1, kind: UnitKind, name: string, men: number, q: number, captain: string, captainId: number | null, ability: string | null, members: number[]): Unit {
  return { id, side, kind, name, lane: null, x: side === 0 ? 1.5 : W - 1.5, men, max: men, morale: 60 + q * 5, q, order: 'advance', state: 'ok', captain, captainId, ability, used: false, members, down: 0, caught: 0 };
}

// ------------------------------------------------------------------ opening a war
/** A neighbour marches on the town (attacker 1), or we march on them (attacker 0). Opens the preview. */
export function startWar(sim: Sim, n: Neighbour, attacker: 0 | 1) {
  const s = sim.s;
  if (s.war) return;
  const w: War = { town: n.id, attacker, phase: 'preview', exempt: [], ask: Math.max(20, Math.round(n.pop * 0.7)), battle: null, atRisk: [], odds: '' };
  // A band of sellswords may be found (at Eastmere's inns, or on the road), for silver.
  const men = 4 + Math.floor(sim.rand() * 6);
  if (sim.rand() < 0.8) w.mercs = { men, price: men * 6, hired: false };
  s.war = w;
  if (attacker === 1) {
    // Their army takes half a day per day of road; the town sees it coming.
    const tower = s.buildings.some((b) => b.kind === 'watchtower' && b.built >= 1);
    w.phase = 'march'; w.from = s.t; w.arrive = s.t + (Math.max(1, n.days) * 0.5 + (tower ? 1 : 0)) * DAY_SECS;
    if (tower) sim.log(`From the watchtower, the army of ${n.name} is seen on the road a day off.`);
    sim.stopSkip(`${n.name}'s army is on the road`);
    sim.log(`${titleOf(n)} ${n.leader.name} of ${n.name} marches on the town with about ${marchMen(sim)} men!`, true);
    return;
  }
  setup(sim);
  sim.stopSkip(`War with ${n.name}`);
  sim.log(`The town goes to war with ${n.name}.`, true);
}

/** (Re)build both armies, the terrain and the forecast for the preview. */
export function setup(sim: Sim) {
  const w = war(sim)!, n = town(sim, w.town), s = sim.s;
  const old = w.battle;
  const seed = old?.seed ?? 1 + Math.floor(sim.rand() * 2147483646);
  const b: Battle = { name: '', t: 0, sunset: SUNSET, lanes: ['open', 'open', 'open'], units: [], paused: false, msg: '', seed, over: null, home: w.attacker === 1 ? 0 : 1 };
  b.name = w.attacker === 1 ? `the Battle of ${PLACES[Math.floor(rnd(b) * PLACES.length)]}` : `the Battle of ${n.name} Field`;
  const pool: Terrain[] = ['open', 'open', 'hill', 'forest', 'ford'];
  b.lanes = [0, 1, 2].map(() => pool[Math.floor(rnd(b) * pool.length)]);
  if (old) { b.name = old.name; b.lanes = old.lanes; b.seed = seed; } // re-planning (someone exempted): same field
  else if (w.walls) { b.lanes = ['wall', 'gate', 'wall']; b.name = stoneUp(sim) ? 'the Assault on the Walls' : `the Assault on the Palisade`; }
  if (w.walls) b.gear = { stone: stoneUp(sim), ram: !!w.siege?.ram, ladders: w.siege?.ladders ?? 0 };
  b.units = [...ourArmy(sim, w, n), ...enemyArmy(sim, n)];
  if (w.deserters?.length) { const u = b.units.find((x) => x.side === 1 && x.kind === 'levy') ?? b.units.find((x) => x.side === 1); if (u) { u.men += w.deserters.length; u.max += w.deserters.length; } }
  // At the palisade our men stand on the wall and the gate and hold; archers shoot from the walls.
  if (w.walls) for (const u of b.units) if (u.side === 0 && u.lane != null) {
    u.order = 'hold';
    if (u.kind === 'archers') { u.lane = b.units.some((o) => o.side === 0 && o.lane === 0 && o.kind !== 'archers') ? 2 : 0; u.x = WALL_X - 0.4; }
    else u.x = WALL_X;
  }
  w.battle = b;
  // Who is at risk: key people and anyone in the levy who is the best at a craft.
  const roles = keyInfo(sim).roles;
  const inArmy = new Set(levyPeople(sim).map((v) => v.id));
  w.atRisk = [...inArmy].map((id) => sim.vById(id)!).filter((v) => roles.has(v.id)).map((v) => ({ id: v.id, name: sim.fullName(v), why: roles.get(v.id)!.slice(0, 2).join(', ') })).slice(0, 8);
  // A forecast: the same battle fought out with no orders, a few times.
  let wins = 0;
  for (let k = 0; k < 5; k++) { const c: Battle = JSON.parse(JSON.stringify(b)); c.seed = (seed + k * 7919) % 2147483647 || 1; autoFight(c); if (c.over?.winner === 0) wins++; }
  w.odds = wins >= 5 ? 'We should carry the day' : wins >= 3 ? 'About even, leaning our way' : wins >= 2 ? 'About even, leaning theirs' : wins >= 1 ? 'They are stronger' : 'They are much stronger';
  if (!b.units.some((u) => u.side === 0)) w.odds = 'We have nobody to fight';
  void s;
}

// ------------------------------------------------------------------ the battle
/** Where our men stand at the palisade, and whether a unit is defending from it. */
const WALL_X = 2.2;
const atWall = (b: Battle, u: Unit) => u.side === b.home && u.lane != null && (b.lanes[u.lane] === 'wall' || b.lanes[u.lane] === 'gate') && Math.abs(u.x - (u.side === 0 ? WALL_X : W - WALL_X)) < 0.9;
/** How hard the attackers hit defenders at the wall: up ladders onto stakes or stone, or at the gate (a ram breaks it). */
function assault(b: Battle, terr: Terrain) {
  const g = b.gear;
  if (terr === 'wall') return (g?.stone ? 0.3 : 0.45) + 0.05 * Math.min(3, g?.ladders ?? 0); // siege ladders: more of them up at once
  return (g?.stone ? 0.55 : 0.75) * (g?.ram ? 1.35 : 1);
}
const alive = (u: Unit) => u.state !== 'fled' && u.men > 0.5;
const fighting = (u: Unit) => u.state === 'ok' && u.lane != null && u.men > 0.5;
const ahead = (u: Unit, o: Unit) => (u.side === 0 ? o.x - u.x : u.x - o.x);

function battleStep(b: Battle, dt: number) {
  if (b.over) return;
  b.t += dt;
  const us = b.units;
  // Each unit's fortune on the day (rolled when the battle starts, so each forecast run rolls its own).
  for (const u of us) if (u.luck == null) { u.luck = 0.75 + rnd(b) * 0.5; if (u.side === b.home) u.morale += 10; }
  // Lane changes (flanking or committing from reserve) take a few seconds.
  for (const u of us) if (u.toLane != null) { u.laneT = (u.laneT ?? 0) - dt; if (u.laneT <= 0) { u.lane = u.toLane; u.toLane = undefined; for (const o of us) if (o.side !== u.side && fighting(o) && o.lane === u.lane) o.morale -= 15; } }
  // Who each unit fights: the nearest enemy in its lane in front of it.
  const foe = (u: Unit) => us.filter((o) => o.side !== u.side && alive(o) && o.lane === u.lane && o.lane != null && ahead(u, o) > -CONTACT).sort((a, c) => ahead(u, a) - ahead(u, c))[0];
  const dmg = new Map<Unit, number>(), shake = new Map<Unit, number>();
  const hurt = (o: Unit, d: number, m: number) => { dmg.set(o, (dmg.get(o) ?? 0) + d); shake.set(o, (shake.get(o) ?? 0) + m); };
  for (const u of us) {
    if (u.lane == null || u.toLane != null || !alive(u)) continue;
    const dir = u.side === 0 ? 1 : -1;
    const terr = b.lanes[u.lane];
    if (u.state === 'broken') { // running for it
      u.x -= dir * 0.45 * dt;
      if (u.x < -0.5 || u.x > W + 0.5) u.state = 'fled';
      continue;
    }
    const f = foe(u), gap = f ? ahead(u, f) : 99;
    const engaged = gap <= CONTACT;
    const boost = (u.boostT ?? 0) > 0 ? 1.6 : 1;
    if (u.boostT) u.boostT = Math.max(0, u.boostT - dt);
    const qm = 1 + 0.15 * (u.q - 1);
    if (engaged) {
      // Melee. A unit that turned in from a neighbouring lane hits from the side.
      let k = HIT[u.kind] * u.men * qm * boost * (u.luck ?? 1);
      if (u.kind === 'warriors' && f.kind === 'levy') k *= 1.2;
      if (u.target === f.id) k *= 1.5;
      if (terr === 'hill' && u.side === b.home && u.order === 'hold') k *= 1.2;
      if (atWall(b, f)) k *= assault(b, terr); // up ladders, or through the gate
      if (atWall(b, u) && u.order === 'hold') k *= terr === 'gate' ? (b.gear?.ram ? 1 : 1.2) : 1.1; // a ram at the gate: no holding it shut
      if (f.state === 'broken') { k *= 0.6; f.caught += k * dt * 0.5; }
      hurt(f, k * dt, 0);
      if (u.target === f.id) shake.set(f, (shake.get(f) ?? 0) + 0.4 * dt);
    } else if (u.kind === 'archers' && f && gap <= RANGE + (terr === 'hill' ? 1 : 0) + (atWall(b, u) ? 1.5 : 0) && f.state !== 'fled') {
      hurt(f, ARROW * u.men * qm * (u.luck ?? 1) * (terr === 'forest' ? 0.5 : 1) * (atWall(b, u) ? 1.4 : 1) * dt, 0);
    }
    // Moving.
    if (!engaged) {
      let sp = SPEED[u.kind] * dt;
      if (terr === 'ford' && u.side !== b.home && u.x > 3.5 && u.x < 6.5) sp *= 0.5;
      if (u.order === 'advance' || (u.order === 'flank' && f)) { if (!(u.kind === 'archers' && f && gap <= RANGE)) u.x += dir * Math.min(sp, Math.max(0, gap - CONTACT * 0.9)); }
      else if (u.order === 'retreat') { u.x -= dir * sp; if (u.x < -0.5 || u.x > W + 0.5) { u.state = 'fled'; u.lane = null; } }
    }
    // Flank: once no enemy stands in its own lane, turn into the neighbouring lane that is fighting.
    if (engaged && atWall(b, f) && terr === 'wall') shake.set(u, (shake.get(u) ?? 0) + 0.25 * dt); // men falling from ladders
    if (u.order === 'flank' && !us.some((o) => o.side !== u.side && fighting(o) && o.lane === u.lane)) {
      const ln = u.lane as number;
      const next = [ln - 1, ln + 1].filter((l) => l >= 0 && l < 3 && us.some((o) => o.side !== u.side && fighting(o) && o.lane === l))[0];
      if (next != null) {
        const tgt = us.filter((o) => o.side !== u.side && fighting(o) && o.lane === next).sort((a, c) => (u.side === 0 ? a.x - c.x : c.x - a.x))[0];
        u.toLane = next; u.laneT = 3; u.target = tgt?.id; u.order = 'advance';
        if (tgt) u.x = tgt.x - dir * 0.4;
      }
    }
  }
  // Losses and morale.
  for (const u of us) {
    const d = Math.min(u.men, dmg.get(u) ?? 0);
    const mult = u.ability === 'Shield wall' && u.used && u.order === 'hold' ? 0.5 : 1;
    const loss = d * mult;
    if (loss > 0) {
      u.men -= loss; u.down += loss;
      u.morale -= (loss / Math.max(u.max, 6)) * 140;
      // The captain may fall.
      if (!u.fallen && rnd(b) < (loss / Math.max(1, u.men)) * 0.25) {
        u.fallen = true; u.morale -= 20;
        if (u.side === 0) { b.paused = true; b.msg = `${u.captain} has fallen!`; }
      }
    }
    u.morale -= shake.get(u) ?? 0;
    if (fighting(u) && us.some((o) => o.side !== u.side && fighting(o) && o.lane === u.lane && Math.abs(o.x - u.x) <= CONTACT)) u.morale -= 0.3 * dt;
    if (u.side === b.home && u.morale < 40) u.morale += 0.1 * dt; // they are defending their homes
    if (u.state === 'ok' && u.side === 0 && !u.warned && u.morale < 34 && u.lane != null) { u.warned = true; b.paused = true; b.msg = `The ${u.name.toLowerCase()} is wavering!`; }
    if (u.state === 'ok' && (u.morale < BREAK || u.men < 0.5)) {
      u.state = u.men < 0.5 ? 'fled' : 'broken';
      for (const o of us) if (o.side === u.side && o !== u && fighting(o)) o.morale -= 10;
      if (u.side === 0 && u.state === 'broken') b.msg = `The ${u.name.toLowerCase()} breaks and runs!`;
    }
  }
  // Is it over?
  const stand = (side: 0 | 1) => us.some((u) => u.side === side && u.state === 'ok' && u.men > 0.5);
  if (!stand(1)) b.over = { winner: 0, why: 'Their army breaks and flees' };
  else if (!stand(0)) b.over = { winner: 1, why: 'Our army breaks and flees' };
  else if (b.t >= b.sunset) b.over = { winner: b.home, why: b.home === 0 ? 'Sunset: they withdraw, and we hold the field' : 'Sunset: we could not break them, and withdraw' };
}

/** The enemy's orders, once a second: advance, archers hold, and flank once their own lane is clear. */
function enemyOrders(b: Battle) {
  for (const u of b.units) {
    if (u.side !== 1 || u.state !== 'ok' || u.lane == null || u.toLane != null) continue;
    const mine = b.units.some((o) => o.side === 0 && fighting(o) && o.lane === u.lane);
    if (!mine && b.units.some((o) => o.side === 0 && fighting(o))) u.order = 'flank';
    else if (u.kind !== 'archers') u.order = b.home === 1 && b.lanes[u.lane] === 'hill' && b.t < b.sunset * 0.7 ? 'hold' : 'advance'; // defenders keep a hill
  }
}

/** Default orders for our side when the battle is left to itself (auto-resolve, the forecast). */
function autoOrders(b: Battle) {
  for (const u of b.units) {
    if (u.side !== 0 || u.state !== 'ok') continue;
    if (u.lane == null && u.toLane == null) { const l = [1, 0, 2].find((x) => b.units.some((o) => o.side === 1 && fighting(o) && o.lane === x)); if (l != null) { u.toLane = l; u.laneT = 2; u.x = 0.8; } }
    const theirs = b.units.some((o) => o.side === 1 && fighting(o) && o.lane === u.lane);
    const walls = b.lanes.includes('gate');
    if (!theirs && u.kind !== 'archers' && !walls) u.order = 'flank';
    if (u.ability && !u.used && ((u.ability === 'Rally' && u.morale < 40) || (u.ability === 'Charge' && b.units.some((o) => o.side === 1 && fighting(o) && o.lane === u.lane && Math.abs(o.x - u.x) <= CONTACT)))) useAbility(b, u);
  }
}

function autoFight(b: Battle) {
  b.paused = false;
  for (let i = 0; i < 4000 && !b.over; i++) { if (i % 10 === 0) { enemyOrders(b); autoOrders(b); } battleStep(b, 0.1); }
  if (!b.over) b.over = { winner: b.home, why: 'Sunset' };
}

function useAbility(b: Battle, u: Unit) {
  if (!u.ability || u.used || u.state === 'fled') return;
  u.used = true;
  if (u.ability === 'Charge') u.boostT = 6;
  if (u.ability === 'Rally') { u.morale = Math.min(90, u.morale + 30); if (u.state === 'broken' && u.men > 0.5) { u.state = 'ok'; u.warned = false; } }
  if (u.ability === 'Feint') for (const o of b.units) if (o.side !== u.side && fighting(o) && o.lane === u.lane) o.morale -= 15;
  if (u.ability === 'Shield wall') u.order = 'hold';
}

/** Every sim tick while a battle is on (town time stands still meanwhile). */
export function warTick(sim: Sim, dt: number) {
  const w = war(sim), b = w?.battle;
  if (!w || w.phase !== 'battle' || !b || b.paused || b.over) return;
  const before = Math.floor(b.t);
  battleStep(b, dt);
  if (Math.floor(b.t) !== before) enemyOrders(b);
  if (b.over) finish(sim);
}

/** True while the town should stand still (an army at the gate, or the battle being fought). */
export const warHolds = (sim: Sim) => !!sim.s.war && (sim.s.war.phase === 'preview' || sim.s.war.phase === 'battle');

/** About how many men a marching army brings. */
export function marchMen(sim: Sim) { const w = sim.s.war; return w ? Math.max(4, Math.round(soldiersOf(town(sim, w.town)) * 0.85)) : 0; }

/** Each morning (and each tick check is cheap): an army on the road arrives. */
export function warDaily(sim: Sim) { arrive(sim); if (sim.s.war?.phase === 'siege') siegeDay(sim); }
export function arrive(sim: Sim) {
  const w = war(sim);
  if (!w || w.phase !== 'march' || sim.s.t < (w.arrive ?? 0)) return;
  const n = town(sim, w.town);
  // A walled town: they storm it if they are many, or camp outside and wait for it to starve.
  if (wallCover(sim).walled) {
    const theirs = marchMen(sim), ours = levyPeople(sim).length;
    if (theirs < ours * (stoneUp(sim) ? 3 : 2.2)) { // stone walls: only a much bigger army tries them straight away
      w.phase = 'siege'; w.siege = { day: 0, of: 2 + Math.floor(sim.rand() * 3) };
      sim.stopSkip(`${n.name} lays siege to the town`);
      sim.log(`${n.name}'s army finds the gates shut. They camp outside the ${stoneUp(sim) ? 'walls' : 'palisade'} and lay siege, and begin building siege works.`, true);
      return;
    }
    w.walls = true;
    sim.log(`${n.name}'s army comes up to the palisade with ladders.`, true);
  }
  w.phase = 'preview';
  setup(sim);
  sim.stopSkip(`${n.name}'s army is at the edge of town`);
  if (!w.walls) sim.log(`${n.name}'s army is at the edge of town.`, true);
}

/** Each day of a siege: they pillage outside the walls; when their supplies run low they storm the walls or go home.
 *  If the town's own food runs out first, it can hold out no longer. */
function siegeDay(sim: Sim) {
  const w = war(sim)!, n = town(sim, w.town), s = sim.s, sg = w.siege!;
  sg.day++;
  // Siege works: ladders, one set a day; a ram once they have felled a big enough tree (day two on).
  sg.ladders = Math.min(3, (sg.ladders ?? 0) + 1);
  if (!sg.ram && sg.day >= 2 && sim.rand() < 0.7) { sg.ram = true; sim.log(`${n.name}'s men have built a ram: a roofed log on wheels, to break the gate.`, true); }
  const ring = palisade(sim)?.ring;
  const outside = s.buildings.filter((b) => b.built >= 1 && !NO_BURN.includes(b.kind) && ring && !insideRing(ring, b.x, b.z));
  if (outside.length && sim.rand() < 0.5) { const b = outside[Math.floor(sim.rand() * outside.length)]; s.region!.raidFx = { town: n.id, x: b.x, z: b.z, t: s.t }; burnFor(sim, b, `The besiegers set fire to the ${b.name} outside the ${stoneUp(sim) ? "walls" : "palisade"}!`); }
  const food = s.stock.bread[0] + s.stock.bread[1] + s.stock.bread[2] + s.stock.veg + s.stock.flour + s.stock.wheat * 0.5;
  const starving = food < sim.present().length * 1.5;
  if (starving || sg.day >= sg.of) {
    const theirs = marchMen(sim), ours = levyPeople(sim).length;
    if (starving || theirs >= ours * (stoneUp(sim) ? 1.8 : 1.4)) {
      w.walls = true; w.phase = 'preview'; setup(sim);
      sim.stopSkip(starving ? 'The town is starving behind its walls' : `${n.name} storms the palisade`);
      sim.log(starving ? `Food runs out behind the palisade. ${n.name}'s army comes at the walls.` : `${n.name}'s supplies run low; they storm the palisade.`, true);
    } else {
      s.war = null; n.calm = s.season + 6; n.grudge = Math.max(0, n.grudge - 2);
      warEnded(sim, n, `${n.name}'s army ran short of food and lifted the siege after ${sg.day} days.`);
      sim.stopSkip(`${n.name} lifts the siege`);
    }
  }
}

// ------------------------------------------------------------------ the aftermath
function finish(sim: Sim) {
  const w = war(sim)!, b = w.battle!, n = town(sim, w.town), s = sim.s;
  const won = b.over!.winner === 0;
  const res = { winner: b.over!.winner, lines: [] as string[], killed: [] as string[], wounded: [] as string[], taken: [] as string[], theirLoss: 0, captives: 0 };
  // Our people: each unit's losses fall on its members. Of those cut down, about half die.
  for (const u of b.units.filter((x) => x.side === 0 && x.members.length)) {
    const pool = u.members.map((id) => sim.vById(id)).filter((v): v is Villager => !!v?.alive);
    const shuffle = pool.sort(() => rnd(b) - 0.5);
    if (u.fallen && u.captainId != null) { const c = shuffle.findIndex((v) => v.id === u.captainId); if (c > 0) shuffle.unshift(...shuffle.splice(c, 1)); }
    const down = Math.min(pool.length, Math.round(u.down)), caught = Math.min(pool.length - down, Math.round(u.caught));
    shuffle.forEach((v, i) => {
      if (i < down) {
        if (i === 0 && u.fallen || rnd(b) < 0.45) { res.killed.push(sim.fullName(v)); sim.die(v, `wounds at ${b.name}`); }
        else { res.wounded.push(sim.fullName(v)); v.sick = Math.max(v.sick, 1); if (!v.traits.includes('Scarred') && rnd(b) < 0.3) v.traits.push('Scarred'); }
      } else if (i < down + caught) { res.taken.push(sim.fullName(v)); v.gone = true; v.plan = []; afterLoss(sim, v, []); }
      if (v.alive && !v.gone && !v.traits.includes('Veteran')) v.traits.push('Veteran');
    });
  }
  // Theirs.
  const enemy = b.units.filter((u) => u.side === 1);
  res.theirLoss = Math.round(enemy.reduce((a, u) => a + u.down * 0.5 + u.caught * 0.5, 0));
  res.captives = Math.round(enemy.reduce((a, u) => a + u.caught * 0.5, 0));
  n.pop = Math.max(10, n.pop - Math.round(enemy.reduce((a, u) => a + u.down * 0.45 + u.caught * 0.5, 0)));
  const ours = b.units.filter((u) => u.side === 0).reduce((a, u) => a + u.max, 0);
  res.lines.push(`${won ? 'Victory' : 'Defeat'} at ${b.name}. ${b.over!.why}.`);
  sim.log(`${cap(b.name)}: ${won ? `the town's ${ours} beat ${n.name}` : `${n.name} beat the town's ${ours}`}. ${res.killed.length ? `${res.killed.length} of ours fell` : 'None of ours fell'}${res.wounded.length ? `, ${res.wounded.length} wounded` : ''}${res.taken.length ? `, ${res.taken.length} taken` : ''}.`, true);
  w.result = res;
  w.phase = 'after';
  // Soldiers who marched on a neighbour walk home.
  if (w.attacker === 0) for (const u of b.units) for (const id of u.members) {
    const v = sim.vById(id); if (!v?.alive || v.gone) continue;
    const home = sim.bById(v.homeId);
    v.x = EAST_EDGE.x; v.z = EAST_EDGE.z; v.inside = false; v.path = []; v.stepT = 0;
    v.plan = [{ t: 'away', secs: n.days * DAY_SECS * 0.4 }, ...(home ? [sim.walkB(home)] : [])];
  }
  void s;
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The player closes the result: terms, ransoms and captives come as cards, and the war is over. */
function close(sim: Sim) {
  const w = war(sim)!, n = town(sim, w.town), s = sim.s, r = w.result!;
  const won = r.winner === 0;
  s.war = null;
  // Captive men who went over to their homeland do not come back.
  const turned = (w.deserters ?? []).map((id) => sim.vById(id)).filter((v): v is Villager => !!v?.alive && !v.gone);
  if (turned.length) { for (const v of turned) sim.sendAway(v); sim.log(`${turned.map((v) => sim.fullName(v)).join(', ')} went over to ${n.name} in the war, and will not come back.`, true); }
  if (w.attacker === 1) {
    if (won) { n.calm = s.season + 8; n.grudge += 3; warEnded(sim, n, `The town beat back ${n.name} at ${w.battle!.name}.`); }
    else { raidTown(sim, n, true); n.calm = s.season + 4; warEnded(sim, n, `${n.name} beat the town's levy at ${w.battle!.name} and plundered the outskirts.`); }
  } else {
    if (won) {
      const loot = Math.max(10, Math.round(n.wealth * 0.3));
      s.cards.push({ id: `war-terms-${n.id}-${loot}`, kind: 'decision', title: `${n.name} asks for terms`,
        body: `<p>${titleOf(n)} ${n.leader.name} sues for peace. What will the town take?</p>`,
        options: [
          { id: 'loot', label: `Take silver (${loot} ◎)`, hint: 'Paid now. They will hate us for a long time.' },
          { id: 'tribute', label: `Tribute: ${Math.max(5, Math.round(n.pop * 0.25))} ◎ a season`, hint: 'For three years, while they remember the battle.' },
          { id: 'fealty', label: 'Make them swear fealty', hint: `Four years: ${Math.max(4, Math.round(n.pop * 0.15))} ◎ a season, and their men march in our wars. They will chafe, and break the oath when they can.` },
          { id: 'peace', label: 'A fair peace', hint: 'Nothing taken. Their bitterness eases.' },
        ] });
    } else { n.calm = s.season + 3; n.grudge += 5; warEnded(sim, n, `Our march on ${n.name} ended in defeat at ${w.battle!.name}.`); }
  }
  // Our people taken: ransom or lose them.
  if (r.taken.length) {
    const ransom = r.taken.length * 12;
    s.cards.push({ id: `war-ransom-${n.id}-${ransom}`, kind: 'decision', title: `${n.name} holds ${r.taken.length} of ours`,
      body: `<p>${r.taken.join(', ')} ${r.taken.length > 1 ? 'were' : 'was'} taken at ${w.battle!.name}. ${n.name} will send them home for <b>${ransom} ◎</b>.</p>`,
      options: [{ id: 'pay', label: `Pay ${ransom} ◎`, hint: s.treasury >= ransom ? 'They come home.' : "The treasury hasn't enough." }, { id: 'no', label: 'We cannot', hint: 'They stay in ' + n.name + ', lost to the town.' }] });
    (s.flags as Record<string, unknown>)[`taken-${n.id}`] = JSON.stringify(w.battle!.units.filter((u) => u.side === 0).flatMap((u) => u.members).filter((id) => { const v = sim.vById(id); return v?.alive && v.gone; }));
  }
  // Their people taken by us.
  if (r.captives >= 1) s.cards.push({ id: `war-captives-${n.id}-${r.captives}`, kind: 'decision', title: `${r.captives} captive${r.captives > 1 ? 's' : ''} from ${n.name}`,
    body: `<p>Men of ${n.name} were caught as their line broke. What becomes of them?</p>`,
    options: [
      { id: 'ransom', label: `Ransom them (${r.captives * 8} ◎)`, hint: `${n.name} pays, if it can.` },
      ...(r.captives >= 2 ? [
        { id: 'bond', label: 'Keep them, bonded', hint: `A ${CRAFT[n.id]}'s family from ${n.name} works for the town without wages. Their loyalty sinks while they are held.` },
        { id: 'settle', label: 'Keep them as free folk', hint: `A ${CRAFT[n.id]}'s family settles and is paid like anyone. Loyalty to ${n.name} fades with marriage and years.` },
      ] : []),
      { id: 'free', label: 'Let them go home', hint: `${n.name} thinks better of us.` },
    ] });
}

export function decideWar(sim: Sim, cardId: string, option: string): boolean {
  if (!cardId.startsWith('war-')) return false;
  const s = sim.s, [, kind, id, extra] = cardId.split('-');
  const n = town(sim, id as TownId);
  if (!n) return true;
  const add = (d: number) => { if (n.id === 'eastmere') s.east.opinion = Math.max(0, Math.min(100, s.east.opinion + d)); n.opinion = Math.max(0, Math.min(100, n.opinion + d)); };
  if (kind === 'terms') {
    if (option === 'loot') { const l = Math.min(Number(extra), Math.floor(n.wealth)); n.wealth -= l; s.treasury += l; s.flags.outsideSilver = Math.round((((s.flags.outsideSilver as number) ?? 0) + l) * 10) / 10; n.grudge += 15; add(-20); warEnded(sim, n, `${n.name} paid ${l} ◎ for peace.`); }
    else if (option === 'fealty') { const t = Math.max(4, Math.round(n.pop * 0.15)); n.pacts.vassal = s.season + 16; n.pacts.tribute = t; n.pacts.tributeTo = s.season + 16; n.plan = null; n.grudge += 8; add(-12); warEnded(sim, n, `${n.name} swears fealty to the town: ${t} ◎ a season, and its men at our call, for four years.`); }
    else if (option === 'tribute') { const t = Math.max(5, Math.round(n.pop * 0.25)); n.pacts.tribute = t; n.pacts.tributeTo = s.season + 12; n.grudge += 10; add(-10); warEnded(sim, n, `${n.name} will pay the town ${t} ◎ a season for three years.`); }
    else { n.grudge = Math.max(0, n.grudge - 5); add(10); warEnded(sim, n, `The town made a fair peace with ${n.name}.`); }
    n.calm = s.season + 8;
  }
  if (kind === 'ransom') {
    const ids: number[] = JSON.parse(String(s.flags[`taken-${n.id}`] ?? '[]'));
    delete s.flags[`taken-${n.id}`];
    if (option === 'pay' && s.treasury >= Number(extra)) {
      s.treasury -= Number(extra); n.wealth += Number(extra);
      for (const vid of ids) { const v = sim.vById(vid); if (!v?.alive) continue; v.gone = false; v.x = EAST_EDGE.x; v.z = EAST_EDGE.z; const h = sim.bById(v.homeId); v.plan = h ? [sim.walkB(h)] : []; }
      sim.log(`We ransomed our people from ${n.name}. They come home.`, true);
    } else sim.log(`Our people taken at the battle stay in ${n.name}.`);
    sim.assignJobs();
  }
  if (kind === 'captives') {
    const k = Number(extra);
    if (option === 'ransom') { const pay = Math.min(k * 8, Math.floor(n.wealth)); n.wealth -= pay; s.treasury += pay; s.flags.outsideSilver = Math.round((((s.flags.outsideSilver as number) ?? 0) + pay) * 10) / 10; n.pop += k; sim.log(`${n.name} ransomed its men for ${pay} ◎.`); }
    else if (option === 'bond' || option === 'settle' || option === 'keep') { if (!keepCaptives(sim, n, option !== 'settle')) { sim.log('There is no room to keep the captives; they are sent home.'); n.pop += k; } else n.grudge += option === 'settle' ? 2 : 4; }
    else { n.pop += k; add(8); sim.log(`We let the captives from ${n.name} go home.`); }
  }
  return true;
}

// ------------------------------------------------------------------ the player's orders
export function warAct(sim: Sim, act: string, id?: number, v?: string, townId?: TownId) {
  const s = sim.s, w = war(sim);
  if (act === 'declare') { if (!w && townId) declare(sim, townId); return; }
  if (!w) return;
  const b = w.battle!, n = town(sim, w.town);
  const u = id != null ? b.units.find((x) => x.id === id && x.side === 0) : undefined;
  switch (act) {
    case 'exempt': if (w.phase === 'preview' && id != null) { w.exempt = w.exempt.includes(id) ? w.exempt.filter((x) => x !== id) : [...w.exempt, id]; setup(sim); } break;
    case 'sally': if (w.phase === 'siege') { w.walls = false; w.phase = 'preview'; w.battle = null; setup(sim); sim.log('The gates open: the levy sallies out to meet the besiegers.', true); } break;
    case 'hire': if (w.phase === 'preview' && w.mercs && !w.mercs.hired && s.treasury >= w.mercs.price) { s.treasury -= w.mercs.price; w.mercs.hired = true; sim.log(`The town hires ${w.mercs.men} sellswords for ${w.mercs.price} ◎.`); setup(sim); } break;
    case 'fight': if (w.phase === 'preview' && b.units.some((x) => x.side === 0)) { resent(sim, w); w.phase = 'battle'; b.paused = false; b.msg = ''; } break;
    case 'pay':
      if ((w.phase === 'preview' || w.phase === 'siege') && w.attacker === 1 && s.treasury >= w.ask) { s.treasury -= w.ask; n.wealth += w.ask; n.calm = s.season + 6; s.war = null; warEnded(sim, n, `We paid ${n.name} ${w.ask} ◎ to turn back.`); }
      break;
    case 'yield':
      if (w.phase !== 'preview') break;
      s.war = null;
      if (w.attacker === 1) { raidTown(sim, n, false); n.calm = s.season + 5; warEnded(sim, n, `We did not fight. ${n.name}'s army plundered the outskirts and went home.`); }
      else { n.calm = s.season + 2; warEnded(sim, n, `The town's levy turned back before reaching ${n.name}.`); }
      break;
    case 'order': if (u && u.state === 'ok' && ['advance', 'hold', 'flank', 'retreat'].includes(v ?? '')) u.order = v as Order; break;
    case 'ability': if (u) useAbility(b, u); break;
    case 'commit': if (u && u.lane == null && u.toLane == null && v != null) { u.toLane = Number(v); u.laneT = 2; u.x = 0.8; } break;
    case 'pause': if (w.phase === 'battle') { b.paused = !b.paused; if (!b.paused) b.msg = ''; } break;
    case 'auto': if ((w.phase === 'battle' || w.phase === 'preview') && b.units.some((x) => x.side === 0)) { if (w.phase === 'preview') resent(sim, w); w.phase = 'battle'; autoFight(b); finish(sim); } break;
    case 'close': if (w.phase === 'after') close(sim); break;
  }
}

/** Those who march resent the ones kept home. */
function resent(sim: Sim, w: War) {
  if (!w.exempt.length) return;
  const hit = Math.min(15, w.exempt.length * 4);
  for (const u of w.battle!.units) for (const id of u.members) { const v = sim.vById(id); if (v) v.mood = Math.max(0, v.mood - hit); }
  const names = w.exempt.map((id) => sim.vById(id)).filter(Boolean).map((v) => v!.name);
  sim.log(`${names.join(' and ')} stayed home while the levy marched. Some mutter about it.`);
}

/** The player declares war on a neighbour from the Region page. */
function declare(sim: Sim, id: TownId) {
  const s = sim.s, n = town(sim, id);
  if (!n || n.pacts.marriage || levyPeople(sim).length < 4) return;
  const was = n.id === 'eastmere' ? s.east.opinion : n.opinion;
  delete n.pacts.trade; delete n.pacts.defence;
  if (n.id === 'eastmere') s.east.opinion = 0; n.opinion = 0;
  n.grudge += 12; n.plan = null;
  // The other towns think worse of an attacker, unless the victim was already hostile.
  if (was >= 15) for (const o of s.region!.towns) if (o !== n) { if (o.id === 'eastmere') s.east.opinion = Math.max(0, s.east.opinion - 6); o.opinion = Math.max(0, o.opinion - 6); }
  startWar(sim, n, 0);
}

export function canDeclare(sim: Sim, n: Neighbour): string | null {
  if (sim.s.war) return 'Already at war';
  if (n.pacts.marriage) return 'The towns are bound by marriage';
  if (levyPeople(sim).length < 4) return 'We need at least 4 men to call up';
  return null;
}

