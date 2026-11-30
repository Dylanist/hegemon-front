import { AiBrain } from './ai';
import { recordBattle, type BattleRecord } from './battles';
import { GameCalendar } from './calendar';
import { type Attack, launchAttack, stepAttacks, withdraw as withdrawFront } from './combat';
import { Rng } from './rng';
import type { Bonuses, EffectKey, EventEffect, FactionDef, Scenario, UpgradeDef } from './scenario';
import { Terrain, isPassable } from './terrain';

export const TICK_RATE = 10;
export const NEUTRAL = 0;
export const NONE = 255;

export type BuildingKind = 'city' | 'market' | 'post';

export const BUILDINGS: Record<BuildingKind, { name: string; cost: number; spacing: number; desc: string }> = {
  city: { name: 'City', cost: 900, spacing: 4, desc: 'Raises your troop cap and troop growth.' },
  market: { name: 'Market', cost: 600, spacing: 4, desc: 'Earns gold every month.' },
  post: { name: 'Post', cost: 300, spacing: 3, desc: 'Fortifies nearby ground against attack.' },
};
const POST_RADIUS = 5;
export const SUPPLY_RANGE = 40;
const SUPPLY_FALLOFF = 50;
/** A house that has lost every castle town still fights, but badly supplied. */
const NO_CITY_SUPPLY = 1.3;
const CITY_RADIUS = 3;
const CITY_CAP = 6000;
const BOMB_COST = 400;
const BOMB_RANGE = 15;
const BOMB_RADIUS = 3;
const BOMB_COOLDOWN = 300;

export interface Building {
  id: number;
  kind: BuildingKind;
  cell: number;
  owner: number;
}

export interface Modifier {
  id: string;
  label: string;
  growth?: number;
  attack?: number;
  defence?: number;
  speed?: number;
  gold?: number;
  until: number;
}

export interface FactionState {
  idx: number;
  def: FactionDef;
  alive: boolean;
  isPlayer: boolean;
  troops: number;
  gold: number;
  salt: number;
  saltShort: boolean;
  cells: number;
  coastCells: number;
  value: number;
  capital: number;
  upgrades: Record<string, number>;
  modifiers: Modifier[];
  leaderIndex: number;
  bombReady: number;
  income: { gold: number; growth: number; saltNet: number; trade: number };
  stats: { taken: number; lost: number; peakCells: number };
}

export type GameEvent = { type: string; [key: string]: unknown };

export interface HistorySystem {
  step(): void;
  costMultiplier(a: Attack, cell: number): number;
  onAttackEnded(a: Attack, record: BattleRecord | null): void;
  leaderBonus(f: FactionState, key: keyof Bonuses): number;
  strategyOf(f: FactionState): string;
  leaderName?(f: FactionState): string;
}

export interface PoliticsSystem {
  step(): void;
  attackBlocked(attacker: number, target: number): string | null;
  onAttackLaunched(a: Attack): void;
  tradeIncome(f: FactionState): { gold: number; salt: number };
  isRevealed?(viewer: number, target: number): boolean;
  passageFor?(attacker: number, target: number): number[];
  applyEffect?(effect: EventEffect): void;
  isBlockaded?(faction: number): boolean;
}

export interface GameOptions {
  scenario: Scenario;
  player: string | null;
  seed: number | string;
  difficulty?: 'easy' | 'normal' | 'hard';
}

const CELL_VALUE: Record<number, number> = {
  [Terrain.Plains]: 1,
  [Terrain.Coast]: 1,
  [Terrain.River]: 1,
  [Terrain.Forest]: 0.55,
  [Terrain.Mountain]: 0.2,
};

const LOG_SIZE = 1 << 18;

export class Game {
  readonly sc: Scenario;
  readonly w: number;
  readonly h: number;
  readonly n: number;
  readonly terrain: Uint8Array;
  readonly province: Uint8Array;
  readonly owner: Uint8Array;
  readonly prevOwner: Uint8Array;
  readonly capturedAt: Int32Array;
  readonly capturedBy: Int32Array;
  readonly buildingAt: Int32Array;
  readonly playableCells: number;
  readonly calendar: GameCalendar;
  readonly rng: Rng;
  readonly seed: number | string;
  readonly difficulty: 'easy' | 'normal' | 'hard';
  readonly factions: FactionState[] = [];
  readonly player: FactionState | null;
  readonly upgradeById = new Map<string, UpgradeDef>();
  readonly endTick: number;

  tick = 0;
  attacks: Attack[] = [];
  attackById = new Map<number, Attack>();
  nextAttackId = 1;
  buildings: Building[] = [];
  private nextBuildingId = 1;
  battles: BattleRecord[] = [];
  events: GameEvent[] = [];
  commands: { tick: number; cmd: string; args: unknown[] }[] = [];
  over: { winner: number; reason: string } | null = null;
  ais = new Map<number, AiBrain>();
  history: HistorySystem | null = null;
  politics: PoliticsSystem | null = null;
  /** Pairs of owners sharing a border: key a*256+b -> a cell of b touching a. */
  adjacency = new Map<number, number>();

  // Change tracking for the renderer.
  readonly dirtyFlag: Uint8Array;
  dirty: number[] = [];

  // Every ownership change, for battle replays.
  readonly logTick = new Int32Array(LOG_SIZE);
  readonly logCell = new Int32Array(LOG_SIZE);
  readonly logPrev = new Uint8Array(LOG_SIZE);
  readonly logNext = new Uint8Array(LOG_SIZE);
  logCount = 0;

  private readonly neutralDensity: Float32Array;

  constructor(opts: GameOptions) {
    const { scenario } = opts;
    this.sc = scenario;
    this.seed = opts.seed;
    this.difficulty = opts.difficulty ?? 'normal';
    this.rng = new Rng(opts.seed);
    const map = scenario.map;
    this.w = map.width;
    this.h = map.height;
    this.n = this.w * this.h;
    this.terrain = map.terrain;
    this.province = map.province;
    this.owner = new Uint8Array(this.n).fill(NONE);
    this.prevOwner = new Uint8Array(this.n).fill(NONE);
    this.capturedAt = new Int32Array(this.n).fill(-100000);
    this.capturedBy = new Int32Array(this.n).fill(-1);
    this.buildingAt = new Int32Array(this.n).fill(-1);
    this.dirtyFlag = new Uint8Array(this.n);
    const ticksPerDay = (TICK_RATE * scenario.core.monthSeconds) / 30.4375;
    this.calendar = new GameCalendar(scenario.core.start, ticksPerDay);
    this.endTick = this.calendar.tickOf(scenario.core.end);
    for (const u of scenario.core.upgrades) this.upgradeById.set(u.id, u);

    let playable = 0;
    for (let i = 0; i < this.n; i++) {
      if (isPassable(this.terrain[i]) && this.province[i]) {
        this.owner[i] = NEUTRAL;
        playable++;
      }
    }
    this.playableCells = playable;

    this.neutralDensity = new Float32Array(map.provinces.length + 1);
    map.provinces.forEach((p, pi) => {
      this.neutralDensity[pi + 1] = scenario.core.neutral.provinces[p.id]?.density ?? scenario.core.neutral.density;
    });

    const provinceIndex = new Map(map.provinces.map((p, i) => [p.id, i + 1]));
    scenario.core.factions.forEach((def, k) => {
      const idx = k + 1;
      const [cx, cy] = map.project(def.capital.lon, def.capital.lat);
      const f: FactionState = {
        idx,
        def,
        alive: true,
        isPlayer: def.id === opts.player,
        troops: def.troops.value,
        gold: def.gold,
        salt: 200,
        saltShort: false,
        cells: 0,
        coastCells: 0,
        value: 0,
        capital: -1,
        upgrades: {},
        modifiers: [],
        leaderIndex: 0,
        bombReady: 0,
        income: { gold: 0, growth: 0, saltNet: 0, trade: 0 },
        stats: { taken: 0, lost: 0, peakCells: 0 },
      };
      this.factions.push(f);
      const provs = new Set(def.provinces.map((id) => provinceIndex.get(id)!));
      for (let i = 0; i < this.n; i++) if (this.owner[i] === NEUTRAL && provs.has(this.province[i])) this.claim(i, idx);
      f.capital = this.nearestOwnedCell(Math.round(cx), Math.round(cy), idx);
      if (f.capital >= 0) this.placeBuilding('city', f.capital, idx);
    });
    for (const f of this.factions) f.stats.peakCells = f.cells;
    this.player = this.factions.find((f) => f.isPlayer) ?? null;
    for (const f of this.factions) if (!f.isPlayer) this.ais.set(f.idx, new AiBrain(this, f.idx));
    this.scanAdjacency();
    for (const o of scenario.core.openingFronts ?? []) {
      const att = this.factionById(o.attacker);
      const def = this.factionById(o.target);
      if (!att || !def || def.capital < 0) continue;
      const via = (o.via ?? []).map((id) => this.factionById(id)?.idx).filter((x): x is number => x !== undefined);
      launchAttack(this, att.idx, def.idx, att.troops * o.share, def.capital, via);
    }
  }

  // --- lookups -------------------------------------------------------------

  faction(idx: number): FactionState {
    return this.factions[idx - 1];
  }

  factionById(id: string): FactionState | undefined {
    return this.factions.find((f) => f.def.id === id);
  }

  get date(): string {
    return this.calendar.isoAt(this.tick);
  }

  provinceAt(cell: number) {
    const p = this.province[cell];
    return p ? this.sc.map.provinces[p - 1] : null;
  }

  neutralDensityAt(cell: number): number {
    return this.neutralDensity[this.province[cell]] || this.sc.core.neutral.density;
  }

  effect(f: FactionState, key: EffectKey): number {
    let total = 0;
    for (const id in f.upgrades) {
      const value = this.upgradeById.get(id)?.effects[key];
      if (value) total += value * f.upgrades[id];
    }
    return total;
  }

  bonus(f: FactionState, key: keyof Bonuses): number {
    return this.history?.leaderBonus(f, key) ?? 0;
  }

  modifier(f: FactionState, key: 'growth' | 'attack' | 'defence' | 'speed' | 'gold'): number {
    let total = 0;
    for (const m of f.modifiers) if (m[key]) total += m[key]!;
    return total;
  }

  addModifier(f: FactionState, m: Modifier) {
    f.modifiers = f.modifiers.filter((x) => x.id !== m.id);
    f.modifiers.push(m);
  }

  /**
   * Land value with diminishing returns past a mid-sized domain: distant
   * provinces were harder to tax and levy, which keeps runaway empires in check.
   */
  effectiveValue(f: FactionState): number {
    const knee = 500;
    const far = 2000;
    if (f.value <= knee) return f.value;
    if (f.value <= far) return knee + (f.value - knee) * 0.55;
    return knee + (far - knee) * 0.55 + (f.value - far) * 0.3;
  }

  troopCap(f: FactionState): number {
    return 2000 + this.effectiveValue(f) * 20 + this.count(f.idx, 'city') * CITY_CAP;
  }

  count(owner: number, kind: BuildingKind): number {
    let c = 0;
    for (const b of this.buildings) if (b.owner === owner && b.kind === kind) c++;
    return c;
  }

  buildCost(owner: number, kind: BuildingKind): number {
    return Math.round(BUILDINGS[kind].cost * (1 + 0.5 * this.count(owner, kind)));
  }

  upgradeCost(f: FactionState, id: string): number | null {
    const u = this.upgradeById.get(id);
    if (!u) return null;
    const level = f.upgrades[id] ?? 0;
    return level < u.costs.length ? u.costs[level] : null;
  }

  /** Defence multiplier from posts and castle towns covering a cell. */
  /**
   * Armies were supplied from castle towns. Ground more than SUPPLY_RANGE cells
   * from the attacker's nearest city costs progressively more to take.
   */
  supplyMultiplier(owner: number, cell: number): number {
    const x = cell % this.w;
    const y = (cell / this.w) | 0;
    let best = Infinity;
    for (const b of this.buildings) {
      if (b.owner !== owner || b.kind !== 'city') continue;
      const dx = (b.cell % this.w) - x;
      const dy = ((b.cell / this.w) | 0) - y;
      const d = dx * dx + dy * dy;
      if (d < best) best = d;
    }
    if (best === Infinity) return NO_CITY_SUPPLY;
    const distance = Math.sqrt(best);
    return distance <= SUPPLY_RANGE ? 1 : 1 + (distance - SUPPLY_RANGE) / SUPPLY_FALLOFF;
  }

  fortificationAt(cell: number, owner: number): number {
    const x = cell % this.w;
    const y = (cell / this.w) | 0;
    let best = 1;
    const f = this.faction(owner);
    const postBonus = 1.6 + this.effect(f, 'postDefence');
    for (const b of this.buildings) {
      if (b.owner !== owner) continue;
      const dx = (b.cell % this.w) - x;
      const dy = ((b.cell / this.w) | 0) - y;
      const d2 = dx * dx + dy * dy;
      if (b.kind === 'post' && d2 <= POST_RADIUS * POST_RADIUS) best = Math.max(best, postBonus);
      else if (b.kind === 'city' && d2 <= CITY_RADIUS * CITY_RADIUS) best = Math.max(best, 1.35);
    }
    return best;
  }

  isOwnCellNearBorder(cell: number, owner: number, radius: number): boolean {
    const x0 = cell % this.w;
    const y0 = (cell / this.w) | 0;
    for (let dy = -radius; dy <= radius; dy++)
      for (let dx = -radius; dx <= radius; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        const o = this.owner[y * this.w + x];
        if (o !== owner && o !== NONE) return true;
      }
    return false;
  }

  nearestOwnedCell(x: number, y: number, owner: number, maxR = 60): number {
    for (let r = 0; r <= maxR; r++) {
      let best = -1;
      let bestD = Infinity;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const cx = x + dx;
          const cy = y + dy;
          if (cx < 0 || cy < 0 || cx >= this.w || cy >= this.h) continue;
          const i = cy * this.w + cx;
          if (this.owner[i] !== owner) continue;
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
      if (best >= 0) return best;
    }
    return -1;
  }

  // --- state changes -------------------------------------------------------

  emit(e: GameEvent) {
    this.events.push({ tick: this.tick, ...e });
  }

  drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private claim(cell: number, owner: number) {
    this.owner[cell] = owner;
    const f = this.faction(owner);
    f.cells++;
    f.value += CELL_VALUE[this.terrain[cell]] ?? 0;
    if (this.terrain[cell] === Terrain.Coast) f.coastCells++;
  }

  setOwner(cell: number, owner: number, byAttack: number) {
    const prev = this.owner[cell];
    if (prev === owner) return;
    const value = CELL_VALUE[this.terrain[cell]] ?? 0;
    const coast = this.terrain[cell] === Terrain.Coast ? 1 : 0;
    if (prev !== NEUTRAL && prev !== NONE) {
      const p = this.faction(prev);
      p.cells--;
      p.value -= value;
      p.coastCells -= coast;
      p.stats.lost++;
    }
    if (owner !== NEUTRAL && owner !== NONE) {
      const f = this.faction(owner);
      f.cells++;
      f.value += value;
      f.coastCells += coast;
      f.stats.taken++;
      if (f.cells > f.stats.peakCells) f.stats.peakCells = f.cells;
    }
    this.prevOwner[cell] = prev;
    this.owner[cell] = owner;
    this.capturedAt[cell] = this.tick;
    this.capturedBy[cell] = byAttack;
    this.markDirty(cell);

    const slot = this.logCount % LOG_SIZE;
    this.logTick[slot] = this.tick;
    this.logCell[slot] = cell;
    this.logPrev[slot] = prev;
    this.logNext[slot] = owner;
    this.logCount++;

    const b = this.buildingAt[cell];
    if (b >= 0) this.captureBuilding(b, owner);
    if (prev !== NEUTRAL && prev !== NONE && this.faction(prev).cells === 0) this.eliminate(prev, owner);
  }

  markDirty(cell: number) {
    if (!this.dirtyFlag[cell]) {
      this.dirtyFlag[cell] = 1;
      this.dirty.push(cell);
    }
  }

  drainDirty(): number[] {
    const out = this.dirty;
    for (const c of out) this.dirtyFlag[c] = 0;
    this.dirty = [];
    return out;
  }

  private captureBuilding(id: number, newOwner: number) {
    const b = this.buildings.find((x) => x.id === id);
    if (!b) return;
    if (b.kind === 'post' || newOwner === NEUTRAL || newOwner === NONE) {
      this.removeBuilding(b);
      this.emit({ type: 'buildingLost', kind: b.kind, cell: b.cell, owner: b.owner });
    } else {
      const old = b.owner;
      b.owner = newOwner;
      this.emit({ type: 'buildingCaptured', kind: b.kind, cell: b.cell, from: old, to: newOwner });
    }
  }

  destroyBuilding(b: Building) {
    this.removeBuilding(b);
    this.emit({ type: 'buildingLost', kind: b.kind, cell: b.cell, owner: b.owner });
  }

  private removeBuilding(b: Building) {
    this.buildings = this.buildings.filter((x) => x !== b);
    this.buildingAt[b.cell] = -1;
    this.markDirty(b.cell);
  }

  private eliminate(idx: number, by: number) {
    const f = this.faction(idx);
    if (!f.alive) return;
    f.alive = false;
    f.troops = 0;
    for (const a of this.attacks) if (a.attacker === idx) a.troops = 0;
    for (const b of [...this.buildings]) if (b.owner === idx) this.removeBuilding(b);
    this.emit({ type: 'eliminated', faction: idx, by });
  }

  placeBuilding(kind: BuildingKind, cell: number, owner: number): Building {
    const b: Building = { id: this.nextBuildingId++, kind, cell, owner };
    this.buildings.push(b);
    this.buildingAt[cell] = b.id;
    this.markDirty(cell);
    return b;
  }

  canBuild(owner: number, kind: BuildingKind, cell: number): string | null {
    if (cell < 0 || this.owner[cell] !== owner) return 'You can only build on your own land.';
    if (!isPassable(this.terrain[cell])) return 'Nothing can be built there.';
    const spacing = BUILDINGS[kind].spacing;
    const x = cell % this.w;
    const y = (cell / this.w) | 0;
    for (const b of this.buildings) {
      const dx = (b.cell % this.w) - x;
      const dy = ((b.cell / this.w) | 0) - y;
      if (dx * dx + dy * dy < spacing * spacing) return 'Too close to another building.';
    }
    if (kind !== 'post' && this.terrain[cell] === Terrain.Mountain) return 'Towns cannot be built in the mountains.';
    const f = this.faction(owner);
    if (f.gold < this.buildCost(owner, kind)) return 'Not enough gold.';
    return null;
  }

  // --- commands (player or AI) ----------------------------------------------

  private log(cmd: string, args: unknown[]) {
    this.commands.push({ tick: this.tick, cmd, args });
  }

  attack(attacker: number, targetCell: number, troops: number): Attack | string {
    if (this.over) return 'The game is over.';
    const target = this.owner[targetCell];
    if (attacker === this.player?.idx) this.log('attack', [targetCell, troops]);
    const via = this.politics?.passageFor?.(attacker, target) ?? [];
    const result = launchAttack(this, attacker, target, troops, targetCell, via);
    if (typeof result !== 'string') this.politics?.onAttackLaunched(result);
    return result;
  }

  build(owner: number, kind: BuildingKind, cell: number): string | null {
    const err = this.canBuild(owner, kind, cell);
    if (err) return err;
    if (owner === this.player?.idx) this.log('build', [kind, cell]);
    const f = this.faction(owner);
    f.gold -= this.buildCost(owner, kind);
    this.placeBuilding(kind, cell, owner);
    this.emit({ type: 'built', kind, cell, faction: owner });
    return null;
  }

  buyUpgrade(owner: number, id: string): string | null {
    const f = this.faction(owner);
    const cost = this.upgradeCost(f, id);
    if (cost === null) return 'Already at the highest level.';
    if (f.gold < cost) return 'Not enough gold.';
    if (owner === this.player?.idx) this.log('upgrade', [id]);
    f.gold -= cost;
    f.upgrades[id] = (f.upgrades[id] ?? 0) + 1;
    this.emit({ type: 'upgraded', id, level: f.upgrades[id], faction: owner });
    return null;
  }

  withdraw(owner: number, attackId: number): string | null {
    const a = this.attackById.get(attackId);
    if (!a || a.attacker !== owner) return 'That front is not yours.';
    if (owner === this.player?.idx) this.log('withdraw', [attackId]);
    return withdrawFront(this, attackId);
  }

  bombCooldownLeft(f: FactionState): number {
    return Math.max(0, f.bombReady - this.tick);
  }

  canBombard(owner: number, cell: number): string | null {
    const f = this.faction(owner);
    if (this.effect(f, 'bombs') <= 0) return 'Research fire bombs first (Technology).';
    if (this.bombCooldownLeft(f) > 0) return 'Your bombers are still re-arming.';
    if (f.gold < BOMB_COST) return `Bombs cost ${BOMB_COST} gold.`;
    const target = this.owner[cell];
    if (target === owner || target === NONE || target === NEUTRAL) return 'Bomb enemy ground only.';
    if (!this.hasOwnCellWithin(cell, owner, BOMB_RANGE)) return 'Too far from your lines.';
    return null;
  }

  private hasOwnCellWithin(cell: number, owner: number, r: number): boolean {
    const x0 = cell % this.w;
    const y0 = (cell / this.w) | 0;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = x0 + dx;
        const y = y0 + dy;
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        if (this.owner[y * this.w + x] === owner) return true;
      }
    return false;
  }

  bombard(owner: number, cell: number): string | null {
    const err = this.canBombard(owner, cell);
    if (err) return err;
    if (owner === this.player?.idx) this.log('bombard', [cell]);
    const f = this.faction(owner);
    const target = this.faction(this.owner[cell]);
    f.gold -= BOMB_COST;
    f.bombReady = this.tick + Math.round(BOMB_COOLDOWN * (1 - Math.min(0.6, this.effect(f, 'bombCooldown'))));
    const damage = 1 + this.effect(f, 'bombDamage');
    const density = target.troops / Math.max(1, target.cells);
    const x0 = cell % this.w;
    const y0 = (cell / this.w) | 0;
    let hit = 0;
    for (let dy = -BOMB_RADIUS; dy <= BOMB_RADIUS; dy++)
      for (let dx = -BOMB_RADIUS; dx <= BOMB_RADIUS; dx++) {
        if (dx * dx + dy * dy > BOMB_RADIUS * BOMB_RADIUS) continue;
        const x = x0 + dx;
        const y = y0 + dy;
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        if (this.owner[y * this.w + x] === target.idx) hit++;
      }
    const killed = Math.min(target.troops, hit * density * 1.5 * damage);
    target.troops -= killed;
    let destroyed = 0;
    for (const b of [...this.buildings]) {
      if (b.owner !== target.idx || b.kind !== 'post') continue;
      const dx = (b.cell % this.w) - x0;
      const dy = ((b.cell / this.w) | 0) - y0;
      if (dx * dx + dy * dy <= (BOMB_RADIUS + 1) ** 2) {
        this.removeBuilding(b);
        destroyed++;
      }
    }
    this.emit({ type: 'bombard', faction: owner, target: target.idx, cell, killed: Math.round(killed), destroyed });
    return null;
  }

  // --- simulation ------------------------------------------------------------

  step() {
    if (this.over) return;
    this.tick++;
    this.economy();
    stepAttacks(this);
    for (const [idx, ai] of this.ais) if (this.faction(idx).alive) ai.think();
    this.history?.step();
    this.politics?.step();
    this.recordEnded();
    if (this.tick % 50 === 0) {
      this.scanAdjacency();
      this.checkVictory();
    }
    if (this.tick % 10 === 0) for (const f of this.factions) f.modifiers = f.modifiers.filter((m) => m.until > this.tick);
  }

  private economy() {
    const dt = 1 / TICK_RATE;
    const diff = this.difficulty === 'easy' ? 0.85 : this.difficulty === 'hard' ? 1.15 : 1;
    const good = this.sc.core.tradeGood;
    for (const f of this.factions) {
      if (!f.alive) continue;
      const cities = this.count(f.idx, 'city');
      const markets = this.count(f.idx, 'market');
      const trade = this.politics?.tradeIncome(f) ?? { gold: 0, salt: 0 };

      const saltIn = f.coastCells * good.production + trade.salt;
      const saltOut = (f.troops / 1000) * good.consumption;
      f.salt = Math.max(0, Math.min(3000, f.salt + (saltIn - saltOut) * dt));
      f.saltShort = f.salt <= 0 && saltOut > saltIn;

      const cap = this.troopCap(f);
      const value = this.effectiveValue(f);
      let growth = (15 + value * 0.3 + cities * 30) * Math.max(0, 1 - f.troops / cap);
      growth *= 1 + this.effect(f, 'troopGrowth') + this.bonus(f, 'growth') + this.modifier(f, 'growth');
      if (f.saltShort) growth *= 0.65;
      if (!f.isPlayer) growth *= diff;
      growth = Math.max(0, growth);
      f.troops += growth * dt;

      const gold = (1 + value * 0.012 + markets * 5) * (1 + this.bonus(f, 'gold') + this.modifier(f, 'gold')) + trade.gold;
      f.gold += gold * dt;
      f.income = { gold, growth, saltNet: saltIn - saltOut, trade: trade.gold };
    }
  }

  private scanAdjacency() {
    this.adjacency.clear();
    const { w, n, owner } = this;
    for (let i = 0; i < n; i++) {
      const o = owner[i];
      if (o === NONE) continue;
      const r = (i % w) < w - 1 ? owner[i + 1] : NONE;
      const d = i + w < n ? owner[i + w] : NONE;
      if (r !== o && r !== NONE) {
        this.adjacency.set(o * 256 + r, i + 1);
        this.adjacency.set(r * 256 + o, i);
      }
      if (d !== o && d !== NONE) {
        this.adjacency.set(o * 256 + d, i + w);
        this.adjacency.set(d * 256 + o, i);
      }
    }
  }

  neighboursOf(owner: number): number[] {
    const out: number[] = [];
    for (const key of this.adjacency.keys()) if (Math.floor(key / 256) === owner) out.push(key % 256);
    return out;
  }

  /** Fronts that closed this tick; recorded once the whole tick has played out. */
  private ended: { a: Attack; reason: string }[] = [];

  onAttackEnded(a: Attack, reason: string) {
    this.ended.push({ a, reason });
  }

  private recordEnded() {
    const ended = this.ended;
    this.ended = [];
    for (const { a, reason } of ended) this.closeFront(a, reason);
  }

  private closeFront(a: Attack, reason: string) {
    const record = recordBattle(this, a, reason);
    if (record) {
      this.battles.push(record);
      if (this.battles.length > 40) this.battles.shift();
    }
    this.history?.onAttackEnded(a, record);
    this.emit({ type: 'frontEnded', attack: a.id, faction: a.attacker, target: a.target, reason, taken: a.taken, battle: record?.id ?? null });
  }

  share(f: FactionState): number {
    return f.cells / this.playableCells;
  }

  private checkVictory() {
    const victory = this.sc.core.victoryShare;
    if (this.player) {
      if (!this.player.alive) {
        this.over = { winner: this.leader().idx, reason: 'defeated' };
      } else if (this.share(this.player) >= victory) {
        this.over = { winner: this.player.idx, reason: 'unified' };
      }
    } else {
      const top = this.leader();
      if (this.share(top) >= victory) this.over = { winner: top.idx, reason: 'unified' };
    }
    if (!this.over && this.tick >= this.endTick) this.over = { winner: this.leader().idx, reason: 'time' };
    if (this.over) this.emit({ type: 'gameOver', ...this.over });
  }

  leader(): FactionState {
    return this.factions.reduce((a, b) => (b.alive && b.cells > a.cells ? b : a));
  }
}
