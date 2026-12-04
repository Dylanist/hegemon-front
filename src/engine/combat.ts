import type { Game } from './game';
import { NEUTRAL, NONE, PORT_RANGE } from './game';
import { TERRAIN, Terrain, isPassable } from './terrain';

// A front is one attack: a pool of committed troops pushing into one target.
//
// Rules the player can learn from the UI:
//  * Each cell costs troops; the price rises with the defender's troop density,
//    the terrain, and nearby castle towns.
//  * New ground is held by a garrison taken from the front until it settles.
//    A front with most of its troops tied up holding ground is overextended,
//    and its unsettled ground is cheap for the enemy to take back.
//  * Withdrawing brings the front's troops home minus a rearguard loss, but
//    hands back every cell that has not settled yet.

export const SETTLE_TICKS = 150;
export const GARRISON_PER_CELL = 45;
export const WITHDRAW_TICKS = 30;
const BASE_WITHDRAW_LOSS = 0.15;
const LANDING_RANGE = 45;
const OVEREXTEND_BASE = 45;
const RESCAN_TICKS = 120;
const PICK_SAMPLE = 48;

export type FrontState = 'advancing' | 'holding' | 'withdrawing';

/** Set of cells with O(1) add, delete and random access. */
export class Frontier {
  private readonly items: number[] = [];
  private readonly pos = new Map<number, number>();

  get size() {
    return this.items.length;
  }

  has(c: number) {
    return this.pos.has(c);
  }

  add(c: number) {
    if (this.pos.has(c)) return;
    this.pos.set(c, this.items.length);
    this.items.push(c);
  }

  delete(c: number) {
    const i = this.pos.get(c);
    if (i === undefined) return;
    const last = this.items.pop()!;
    if (i < this.items.length) {
      this.items[i] = last;
      this.pos.set(last, i);
    }
    this.pos.delete(c);
  }

  clear() {
    this.items.length = 0;
    this.pos.clear();
  }

  at(i: number) {
    return this.items[i];
  }

  [Symbol.iterator]() {
    return this.items[Symbol.iterator]();
  }
}

export interface Attack {
  id: number;
  attacker: number;
  target: number;
  state: FrontState;
  troops: number;
  committed: number;
  focus: number;
  startTick: number;
  endTick: number;
  progress: number;
  frontier: Frontier;
  landing: number;
  landingTick: number;
  /** Cells this front took that have not settled yet, oldest first. */
  fresh: number[];
  freshHead: number;
  garrisonCells: number;
  lastRescan: number;
  taken: number;
  attackerLosses: number;
  defenderLosses: number;
  counterBonusShown: boolean;
  returnAt: number;
  returning: number;
  bbox: [number, number, number, number];
  /** Fresh cells recently lost to a counter-attack; decays over time. */
  lostFresh: number;
  routed?: boolean;
  overTick: number;
  overValue: boolean;
  /** Owners whose land this front may push out from (allies granting passage). */
  via: number[];
  /** Set by the history system when this front matches a counter-strategy. */
  counterTag?: string;
}

/** How many unsettled cells a front can hold before it is overextended. */
export function holdLimit(game: Game, a: Attack): number {
  const f = game.faction(a.attacker);
  return (OVEREXTEND_BASE + Math.max(0, a.troops) / 250) * (1 + game.effect(f, 'overextend'));
}

export function isOverextended(game: Game, a: Attack): boolean {
  if (a.overTick === game.tick) return a.overValue;
  a.overTick = game.tick;
  if (a.state === 'withdrawing' || a.troops <= 0) a.overValue = false;
  else {
    // Hysteresis: a stretched front stays stretched until it is well inside its limit.
    const limit = holdLimit(game, a);
    a.overValue = a.overValue ? a.garrisonCells > limit * 0.7 : a.garrisonCells > limit;
  }
  return a.overValue;
}

/** Density of defenders per cell the attacker must push through. */
export function defenderDensity(game: Game, target: number, cell: number): number {
  if (target === NEUTRAL) return game.neutralDensityAt(cell);
  const f = game.faction(target);
  return f.troops / Math.max(1, f.cells);
}

export function cellCost(game: Game, a: Attack, cell: number): { troops: number; progress: number; kill: number } {
  const t = game.terrain[cell];
  const info = TERRAIN[t] ?? TERRAIN[Terrain.Plains];
  const att = game.faction(a.attacker);
  const density = defenderDensity(game, a.target, cell);

  let terrainDefence = info.defence;
  if (t === Terrain.Mountain || t === Terrain.Forest) {
    const bonus = game.bonus(att, 'mountainAttack');
    terrainDefence = 1 + (terrainDefence - 1) * Math.max(0.2, 1 - bonus);
  }
  let speed = info.speed;
  if (t === Terrain.Plains || t === Terrain.Coast) speed *= 1 + game.effect(att, 'plainsSpeed') + game.bonus(att, 'plainsSpeed');

  let fort = 1;
  if (a.target !== NEUTRAL) {
    const def = game.faction(a.target);
    fort = game.fortificationAt(cell, a.target);
    const siege = Math.min(0.8, game.effect(att, 'siege') + game.bonus(att, 'siege'));
    fort = 1 + (fort - 1) * (1 - siege);
    const defenceMult = 1 + game.effect(def, 'defence') + game.bonus(def, 'defence') + game.modifier(def, 'defence');
    terrainDefence *= defenceMult;
  }
  const attackMult = 1 + game.effect(att, 'attack') + game.bonus(att, 'attack') + game.modifier(att, 'attack');

  let cost = ((2 + density * 1.1) * terrainDefence * fort) / attackMult;

  // Retaking ground the enemy has not settled is cheap, and kills its garrison.
  let kill = 0;
  const holder = game.capturedBy[cell];
  if (holder >= 0) {
    const enemyFront = game.attackById.get(holder);
    if (enemyFront && enemyFront.attacker === a.target && enemyFront.target === a.attacker && isOverextended(game, enemyFront)) {
      cost *= 0.4;
      kill = GARRISON_PER_CELL;
      speed *= 1.5;
    }
  }
  if (counterBonusActive(game, a)) {
    cost *= 0.75;
    speed *= 1.2;
  }
  if (isCaughtOverextended(game, a)) cost *= 1.8;
  cost *= game.supplyMultiplier(a.attacker, cell);
  const historyMult = game.history?.costMultiplier(a, cell) ?? 1;
  cost *= historyMult;
  return { troops: cost, progress: 1 / speed, kill };
}

/** An overextended front whose victim is striking back at it: fighting on two sides. */
export function isCaughtOverextended(game: Game, a: Attack): boolean {
  if (a.target === NEUTRAL || !isOverextended(game, a)) return false;
  return game.attacks.some((o) => o.attacker === a.target && o.target === a.attacker && o.state === 'advancing');
}

/** True when the target has an overextended front pointed at this attacker. */
export function counterBonusActive(game: Game, a: Attack): boolean {
  if (a.target === NEUTRAL) return false;
  for (const other of game.attacks)
    if (other.attacker === a.target && other.target === a.attacker && isOverextended(game, other)) return true;
  return false;
}

function sideOwns(o: number, owner: number, via: number[]): boolean {
  return o === owner || (via.length > 0 && via.includes(o));
}

function hasNeighbourOwnedBy(game: Game, cell: number, owner: number, via: number[] = []): boolean {
  const { w, n, owner: own } = game;
  const x = cell % w;
  return (
    (x > 0 && sideOwns(own[cell - 1], owner, via)) ||
    (x < w - 1 && sideOwns(own[cell + 1], owner, via)) ||
    (cell >= w && sideOwns(own[cell - w], owner, via)) ||
    (cell + w < n && sideOwns(own[cell + w], owner, via))
  );
}

function rescanFrontier(game: Game, a: Attack) {
  a.frontier.clear();
  const { owner, n } = game;
  for (let i = 0; i < n; i++) if (owner[i] === a.target && hasNeighbourOwnedBy(game, i, a.attacker, a.via)) a.frontier.add(i);
  a.lastRescan = game.tick;
}

/**
 * Finds a beachhead for an attack across water: the nearest target coast cell
 * reachable by sea from the attacker's coast within LANDING_RANGE cells.
 */
export function findLanding(game: Game, attacker: number, target: number, focus: number): { cell: number; distance: number } | null {
  const { w, h, n, owner, terrain } = game;
  const dist = new Int16Array(n).fill(-1);
  const queue: number[] = [];
  const ports = game.buildings.filter((b) => b.owner === attacker && b.kind === 'port');
  if (ports.length === 0) return null;
  const nearPort = (c: number) => ports.some((p) => Math.hypot((p.cell % w) - (c % w), ((p.cell / w) | 0) - ((c / w) | 0)) <= PORT_RANGE);
  for (let i = 0; i < n; i++) {
    if (terrain[i] !== Terrain.Sea || !hasNeighbourOwnedBy(game, i, attacker) || !nearPort(i)) continue;
    dist[i] = 0;
    queue.push(i);
  }
  let best = -1;
  let bestScore = Infinity;
  let bestDist = 0;
  const fx = focus % w;
  const fy = (focus / w) | 0;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    const d = dist[c];
    const x = c % w;
    const y = (c / w) | 0;
    const nbs = [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, y > 0 ? c - w : -1, y < h - 1 ? c + w : -1];
    for (const nb of nbs) {
      if (nb < 0) continue;
      if (owner[nb] === target && isPassable(terrain[nb])) {
        const score = d * 2 + Math.hypot((nb % w) - fx, ((nb / w) | 0) - fy);
        if (score < bestScore) {
          bestScore = score;
          best = nb;
          bestDist = d;
        }
      }
      if (terrain[nb] === Terrain.Sea && dist[nb] < 0 && d + 1 <= LANDING_RANGE) {
        dist[nb] = d + 1;
        queue.push(nb);
      }
    }
  }
  return best < 0 ? null : { cell: best, distance: bestDist };
}

export function launchAttack(game: Game, attacker: number, target: number, troops: number, focus: number, via: number[] = []): Attack | string {
  const att = game.faction(attacker);
  if (!att.alive) return 'That faction is gone.';
  if (target === attacker) return 'You cannot attack your own land.';
  if (target === NONE) return 'Nothing to attack there.';
  if (target !== NEUTRAL && !game.faction(target).alive) return 'That faction is gone.';
  const blocked = game.politics?.attackBlocked(attacker, target);
  if (blocked) return blocked;
  troops = Math.floor(Math.min(troops, att.troops));
  if (troops < 50) return 'Not enough troops to open a front.';

  const existing = game.attacks.find((a) => a.attacker === attacker && a.target === target && a.state === 'advancing');
  if (existing) {
    // Reinforce rather than open a second front against the same enemy.
    att.troops -= troops;
    existing.troops += troops;
    existing.committed += troops;
    existing.focus = focus;
    game.emit({ type: 'reinforce', attack: existing.id, troops, faction: attacker });
    return existing;
  }

  const a: Attack = {
    id: game.nextAttackId++,
    attacker,
    target,
    state: 'advancing',
    troops,
    committed: troops,
    focus,
    startTick: game.tick,
    endTick: -1,
    progress: 0,
    frontier: new Frontier(),
    landing: -1,
    landingTick: 0,
    fresh: [],
    freshHead: 0,
    garrisonCells: 0,
    lastRescan: game.tick,
    taken: 0,
    attackerLosses: 0,
    defenderLosses: 0,
    counterBonusShown: false,
    returnAt: -1,
    returning: 0,
    bbox: [game.w, game.h, -1, -1],
    via: via.filter((v) => v !== target),
    lostFresh: 0,
    overTick: -1,
    overValue: false,
  };
  rescanFrontier(game, a);
  if (a.frontier.size === 0) {
    const landing = findLanding(game, attacker, target, focus);
    if (!landing) return game.buildings.some((b) => b.owner === attacker && b.kind === 'port') ? 'Too far to sail from your ports.' : 'Build a port to cross the sea.';
    const naval = game.bonus(att, 'naval');
    const loss = Math.floor(troops * Math.max(0, 0.12 - naval));
    a.troops -= loss;
    a.attackerLosses += loss;
    a.landing = landing.cell;
    a.landingTick = game.tick + Math.ceil(landing.distance * 1.5);
    a.frontier.add(landing.cell);
  }
  att.troops -= troops;
  game.attacks.push(a);
  game.attackById.set(a.id, a);
  game.emit({ type: 'attack', attack: a.id, faction: attacker, target, troops, naval: a.landing >= 0 });
  return a;
}

function pickCell(game: Game, a: Attack): number {
  const { w, rng } = game;
  const fx = a.focus % w;
  const fy = (a.focus / w) | 0;
  let best = -1;
  let bestScore = Infinity;
  const stale: number[] = [];
  const size = a.frontier.size;
  const sampled = size > PICK_SAMPLE;
  const count = sampled ? PICK_SAMPLE : size;
  for (let k = 0; k < count; k++) {
    const c = sampled ? a.frontier.at(rng.int(size)) : a.frontier.at(k);
    const valid =
      game.owner[c] === a.target && (hasNeighbourOwnedBy(game, c, a.attacker, a.via) || (c === a.landing && a.taken === 0));
    if (!valid) {
      stale.push(c);
      continue;
    }
    const info = TERRAIN[game.terrain[c]];
    let score = Math.hypot((c % w) - fx, ((c / w) | 0) - fy) + rng.next() * 7 + (info.defence - 1) * 5;
    const holder = game.capturedBy[c];
    if (holder >= 0 && game.attackById.get(holder)?.attacker === a.target) score -= 25;
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  for (const c of stale) a.frontier.delete(c);
  return best;
}

function capture(game: Game, a: Attack, cell: number, kill: number) {
  const prevHolder = game.capturedBy[cell];
  if (prevHolder >= 0) {
    const other = game.attackById.get(prevHolder);
    if (other) {
      if (other.attacker === a.target && isOverextended(game, other)) other.lostFresh++;
      other.garrisonCells = Math.max(0, other.garrisonCells - 1);
      if (kill > 0) {
        const lost = Math.min(other.troops, kill);
        other.troops -= lost;
        other.attackerLosses += lost;
        a.defenderLosses += lost;
      }
    }
  }
  game.setOwner(cell, a.attacker, a.id);
  a.fresh.push(cell);
  a.garrisonCells++;
  a.overTick = -1;
  a.taken++;
  const x = cell % game.w;
  const y = (cell / game.w) | 0;
  const bb = a.bbox;
  if (x < bb[0]) bb[0] = x;
  if (y < bb[1]) bb[1] = y;
  if (x > bb[2]) bb[2] = x;
  if (y > bb[3]) bb[3] = y;

  a.frontier.delete(cell);
  const { w, n } = game;
  const nbs = [x > 0 ? cell - 1 : -1, x < w - 1 ? cell + 1 : -1, cell - w, cell + w];
  for (const nb of nbs) if (nb >= 0 && nb < n && game.owner[nb] === a.target) a.frontier.add(nb);
}

function settle(game: Game, a: Attack) {
  while (a.freshHead < a.fresh.length) {
    const cell = a.fresh[a.freshHead];
    if (game.tick - game.capturedAt[cell] < SETTLE_TICKS && game.capturedBy[cell] === a.id) break;
    a.freshHead++;
    if (game.capturedBy[cell] === a.id) {
      game.capturedBy[cell] = -1;
      game.markDirty(cell);
      a.garrisonCells = Math.max(0, a.garrisonCells - 1);
    }
  }
  if (a.freshHead > 512) {
    a.fresh = a.fresh.slice(a.freshHead);
    a.freshHead = 0;
  }
}

function finish(game: Game, a: Attack, reason: 'done' | 'collapsed' | 'withdrawn' | 'target-gone') {
  if (a.endTick >= 0) return;
  a.endTick = game.tick;
  const att = game.faction(a.attacker);
  if (reason !== 'withdrawn' && att.alive) att.troops += Math.max(0, a.troops);
  for (let k = a.freshHead; k < a.fresh.length; k++) {
    const c = a.fresh[k];
    if (game.capturedBy[c] === a.id) {
      game.capturedBy[c] = -1;
      game.markDirty(c);
    }
  }
  game.attackById.delete(a.id);
  game.onAttackEnded(a, reason);
}

export function withdraw(game: Game, attackId: number): string | null {
  const a = game.attackById.get(attackId);
  if (!a || a.state === 'withdrawing') return 'That front is already withdrawing.';
  const att = game.faction(a.attacker);
  const lossShare = Math.max(0.03, BASE_WITHDRAW_LOSS * (1 - game.effect(att, 'retreatLoss')));
  const lost = Math.floor(a.troops * lossShare);
  a.attackerLosses += lost;
  a.returning = a.troops - lost;
  a.troops = 0;
  a.state = 'withdrawing';
  a.returnAt = game.tick + WITHDRAW_TICKS;
  // Unsettled ground goes back to whoever held it before.
  let given = 0;
  for (let k = a.freshHead; k < a.fresh.length; k++) {
    const c = a.fresh[k];
    if (game.capturedBy[c] !== a.id || game.owner[c] !== a.attacker) continue;
    let prev = game.prevOwner[c];
    if (prev !== NEUTRAL && !game.faction(prev).alive) prev = NEUTRAL;
    game.setOwner(c, prev, -1);
    given++;
  }
  a.garrisonCells = 0;
  game.emit({ type: 'withdraw', attack: a.id, faction: a.attacker, saved: a.returning, lost, cellsGiven: given });
  return null;
}

const ROUT_LOSS = 0.4;

/**
 * An overextended front that keeps losing its fresh ground to a counter-attack
 * breaks: it gives up all unsettled ground and loses a large part of its army.
 */
function rout(game: Game, a: Attack) {
  const lost = Math.floor(a.troops * ROUT_LOSS);
  a.attackerLosses += lost;
  a.returning = a.troops - lost;
  a.troops = 0;
  a.state = 'withdrawing';
  a.returnAt = game.tick + WITHDRAW_TICKS;
  let given = 0;
  for (let k = a.freshHead; k < a.fresh.length; k++) {
    const c = a.fresh[k];
    if (game.capturedBy[c] !== a.id || game.owner[c] !== a.attacker) continue;
    let prev = game.prevOwner[c];
    if (prev !== NEUTRAL && !game.faction(prev).alive) prev = NEUTRAL;
    game.setOwner(c, prev, -1);
    given++;
  }
  a.garrisonCells = 0;
  a.routed = true;
  game.emit({ type: 'routed', attack: a.id, faction: a.attacker, target: a.target, lost, cellsGiven: given });
}

export function stepAttacks(game: Game) {
  for (const a of game.attacks) {
    if (a.endTick >= 0) continue;
    if (a.state === 'withdrawing') {
      if (game.tick >= a.returnAt) {
        const att = game.faction(a.attacker);
        if (att.alive) att.troops += a.returning;
        finish(game, a, 'withdrawn');
      }
      continue;
    }
    settle(game, a);
    if (game.tick % 100 === 0) a.lostFresh = Math.floor(a.lostFresh / 2);
    if (a.lostFresh >= Math.max(8, a.garrisonCells * 0.25) && a.target !== NEUTRAL) {
      rout(game, a);
      continue;
    }
    if (a.target !== NEUTRAL && !game.faction(a.target).alive) {
      finish(game, a, 'target-gone');
      continue;
    }
    if (a.state === 'holding') {
      if (a.garrisonCells === 0) finish(game, a, a.troops > 0 ? 'done' : 'collapsed');
      else if (a.troops <= 0) finish(game, a, 'collapsed');
      continue;
    }
    if (a.landing >= 0 && a.taken === 0 && game.tick < a.landingTick) continue;
    if (a.troops <= 0) {
      finish(game, a, 'collapsed');
      continue;
    }

    if (game.tick - a.lastRescan >= RESCAN_TICKS && a.landing < 0) rescanFrontier(game, a);
    if (a.frontier.size === 0 && a.landing < 0) rescanFrontier(game, a);

    const density = defenderDensity(game, a.target, a.focus);
    const att = game.faction(a.attacker);
    const free = a.troops - a.garrisonCells * GARRISON_PER_CELL * 0.5;
    let rate = 0.2 * Math.sqrt(Math.max(0, free) / (density * 20 + 60));
    rate *= 1 + game.modifier(att, 'speed');
    if (isCaughtOverextended(game, a)) rate *= 0.5;
    rate = Math.min(rate, 0.7, a.frontier.size * 0.06 + 0.05);
    a.progress += rate;

    let guard = 8;
    while (a.progress > 0 && guard-- > 0) {
      const cell = pickCell(game, a);
      if (cell < 0) {
        if (game.tick - a.lastRescan > 2) {
          rescanFrontier(game, a);
          if (a.frontier.size > 0) continue;
        }
        a.state = 'holding';
        game.emit({ type: 'frontHolding', attack: a.id, faction: a.attacker, reason: 'no-border' });
        break;
      }
      const cost = cellCost(game, a, cell);
      if (a.progress < cost.progress) break;
      if (a.troops - a.garrisonCells * GARRISON_PER_CELL < cost.troops) {
        a.state = 'holding';
        game.emit({ type: 'frontHolding', attack: a.id, faction: a.attacker, reason: 'spent' });
        break;
      }
      a.progress -= cost.progress;
      a.troops -= cost.troops;
      a.attackerLosses += cost.troops;
      if (a.target !== NEUTRAL) {
        const def = game.faction(a.target);
        const loss = Math.min(def.troops, defenderDensity(game, a.target, cell) * 0.5);
        def.troops -= loss;
        a.defenderLosses += loss;
      }
      capture(game, a, cell, cost.kill);
      if (!a.counterBonusShown && counterBonusActive(game, a)) {
        a.counterBonusShown = true;
        game.emit({ type: 'counterBonus', attack: a.id, faction: a.attacker, target: a.target, cell });
      }
    }
    if (a.progress > 2) a.progress = 2;
  }
  game.attacks = game.attacks.filter((a) => a.endTick < 0);
}
