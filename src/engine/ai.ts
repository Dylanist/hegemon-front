import { GARRISON_PER_CELL, isOverextended } from './combat';
import type { BuildingKind, FactionState, Game } from './game';
import { NEUTRAL, NONE } from './game';
import type { UpgradeTab } from './scenario';
import { Terrain } from './terrain';

export interface StrategyParams {
  /** Launch an offensive once troops reach this share of the cap. */
  attackAt: number;
  /** Share of current troops sent with each offensive. */
  commit: number;
  maxFronts: number;
  neutralWeight: number;
  /** How much a weaker neighbour attracts an attack. */
  weakWeight: number;
  /** Chance per think to strike an overextended enemy front. */
  counter: number;
  /** Chance per think to pull back an overextended front under counter-attack. */
  withdraw: number;
  build: Record<BuildingKind, number>;
  tabs: UpgradeTab[];
  bombs: number;
  /** Months (0 = January) in which new offensives are opened; empty = any. */
  campaignMonths: number[];
  /** One big front at a time, aimed at the richest neighbour. */
  grandMarch: boolean;
  /** Prefers attacking across mountains and hills. */
  likesHighGround: boolean;
  spy: number;
  treachery: number;
  /** How readily the faction agrees to alliances and treaties. */
  diplomacy: number;
}

export const STRATEGIES: Record<string, StrategyParams> = {
  balanced: {
    attackAt: 0.35,
    commit: 0.45,
    maxFronts: 3,
    neutralWeight: 1,
    weakWeight: 1,
    counter: 0.4,
    withdraw: 0.3,
    build: { city: 1, market: 1, post: 0.6 },
    tabs: ['military', 'fronts', 'technology'],
    bombs: 0.1,
    campaignMonths: [],
    grandMarch: false,
    likesHighGround: false,
    spy: 0.05,
    treachery: 0.2,
    diplomacy: 0.5,
  },
};

export function strategyParams(id: string): StrategyParams {
  return STRATEGIES[id] ?? STRATEGIES.balanced;
}

export class AiBrain {
  private readonly offset: number;

  constructor(
    private readonly game: Game,
    private readonly idx: number,
  ) {
    this.offset = (idx * 3) % 10;
  }

  get faction(): FactionState {
    return this.game.faction(this.idx);
  }

  params(): StrategyParams {
    const id = this.game.history?.strategyOf(this.faction) ?? 'balanced';
    return strategyParams(id);
  }

  think() {
    const g = this.game;
    if ((g.tick + this.offset) % 10 !== 0) return;
    const p = this.params();
    this.manageFronts(p);
    this.counterAttack(p);
    if ((g.tick + this.offset * 5) % 50 === 0) {
      this.spend(p);
    }
    this.offensive(p);
  }

  private myFronts() {
    return this.game.attacks.filter((a) => a.attacker === this.idx && a.state !== 'withdrawing');
  }

  private manageFronts(p: StrategyParams) {
    const g = this.game;
    for (const a of this.myFronts()) {
      if (!isOverextended(g, a) || a.target === NEUTRAL) continue;
      const underCounter = g.attacks.some((o) => o.attacker === a.target && o.target === this.idx && o.state === 'advancing');
      if (underCounter && g.rng.chance(p.withdraw)) g.withdraw(this.idx, a.id);
    }
  }

  private counterAttack(p: StrategyParams) {
    const g = this.game;
    const f = this.faction;
    if (f.troops < 800) return;
    for (const enemy of g.attacks) {
      if (enemy.target !== this.idx || enemy.state === 'withdrawing') continue;
      if (!isOverextended(g, enemy)) continue;
      if (g.attacks.some((a) => a.attacker === this.idx && a.target === enemy.attacker)) continue;
      if (!g.rng.chance(p.counter)) continue;
      const fresh = enemy.fresh[enemy.fresh.length - 1];
      const focus = fresh !== undefined && g.owner[fresh] === enemy.attacker ? fresh : enemy.focus;
      const troops = Math.max(f.troops * 0.55, enemy.garrisonCells * GARRISON_PER_CELL * 0.8);
      g.attack(this.idx, focus, Math.min(troops, f.troops));
      return;
    }
  }

  private spend(p: StrategyParams) {
    const g = this.game;
    const f = this.faction;
    const reserve = 150;
    // Upgrades first when rich, buildings otherwise.
    for (const tab of p.tabs) {
      const options = g.sc.core.upgrades
        .filter((u) => u.tab === tab)
        .map((u) => ({ u, cost: g.upgradeCost(f, u.id) }))
        .filter((o): o is { u: (typeof o)['u']; cost: number } => o.cost !== null)
        .sort((a, b) => a.cost - b.cost);
      const pick = options[0];
      if (pick && f.gold > pick.cost * 1.6 + reserve) {
        g.buyUpgrade(this.idx, pick.u.id);
        return;
      }
    }
    const kinds = (Object.keys(p.build) as BuildingKind[]).filter((k) => p.build[k] > 0);
    const totalWeight = kinds.reduce((s, k) => s + p.build[k], 0);
    let roll = g.rng.next() * totalWeight;
    let kind: BuildingKind = 'market';
    for (const k of kinds) {
      roll -= p.build[k];
      if (roll <= 0) {
        kind = k;
        break;
      }
    }
    if (kind === 'city' && f.troops < g.troopCap(f) * 0.6) kind = 'market';
    if (f.gold < g.buildCost(this.idx, kind) + reserve) return;
    const cell = kind === 'post' ? this.postSite() : this.townSite();
    if (cell >= 0) g.build(this.idx, kind, cell);
  }

  private randomOwnCell(tries = 300, filter?: (c: number) => boolean): number {
    const g = this.game;
    const f = this.faction;
    const cx = f.capital % g.w;
    const cy = (f.capital / g.w) | 0;
    for (let t = 0; t < tries; t++) {
      const r = 4 + t / 6;
      const x = Math.round(cx + (g.rng.next() * 2 - 1) * r * 2);
      const y = Math.round(cy + (g.rng.next() * 2 - 1) * r * 2);
      if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
      const c = y * g.w + x;
      if (g.owner[c] !== this.idx) continue;
      if (filter && !filter(c)) continue;
      return c;
    }
    return -1;
  }

  private townSite(): number {
    const g = this.game;
    return this.randomOwnCell(300, (c) => g.canBuild(this.idx, 'market', c) === null && !g.isOwnCellNearBorder(c, this.idx, 4));
  }

  private postSite(): number {
    const g = this.game;
    let worst = -1;
    let worstTroops = -1;
    for (const nb of g.neighboursOf(this.idx)) {
      if (nb === NEUTRAL || nb === NONE) continue;
      const t = g.faction(nb).troops;
      if (t > worstTroops) {
        worstTroops = t;
        worst = nb;
      }
    }
    if (worst < 0) return -1;
    const touching = g.adjacency.get(worst * 256 + this.idx);
    if (touching === undefined) return -1;
    const x0 = touching % g.w;
    const y0 = (touching / g.w) | 0;
    for (let t = 0; t < 40; t++) {
      const x = x0 + g.rng.int(9) - 4;
      const y = y0 + g.rng.int(9) - 4;
      if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
      const c = y * g.w + x;
      if (g.canBuild(this.idx, 'post', c) === null) return c;
    }
    return -1;
  }

  private offensive(p: StrategyParams) {
    const g = this.game;
    const f = this.faction;
    const fronts = this.myFronts().filter((a) => a.state === 'advancing');
    if (fronts.length >= (p.grandMarch ? 1 : p.maxFronts)) return;
    const cap = g.troopCap(f);
    if (f.troops < cap * p.attackAt || f.troops < 600) return;
    if (p.campaignMonths.length && !p.campaignMonths.includes(g.calendar.monthIndex(g.tick))) return;

    const target = this.chooseTarget(p);
    if (!target) return;
    const share = p.grandMarch ? Math.max(p.commit, 0.55) : p.commit;
    g.attack(this.idx, target.focus, f.troops * share);
    if (p.bombs > 0 && target.owner !== NEUTRAL && g.rng.chance(p.bombs)) g.bombard(this.idx, target.focus);
  }

  private chooseTarget(p: StrategyParams): { owner: number; focus: number } | null {
    const g = this.game;
    const f = this.faction;
    const myDensity = f.troops / Math.max(1, f.cells);
    let best: { owner: number; focus: number } | null = null;
    let bestScore = 0;
    for (const nb of g.neighboursOf(this.idx)) {
      if (nb === NONE) continue;
      const focus = g.adjacency.get(this.idx * 256 + nb);
      if (focus === undefined) continue;
      if (g.politics?.attackBlocked(this.idx, nb)) continue;
      if (g.attacks.some((a) => a.attacker === this.idx && a.target === nb)) continue;
      // Rivals rarely coordinated; a lord already fighting two wars is left alone by the rest.
      if (nb !== NEUTRAL && g.attacks.filter((a) => a.target === nb && a.attacker !== this.idx && a.state !== 'withdrawing').length >= 2) continue;
      let score: number;
      if (nb === NEUTRAL) {
        score = p.neutralWeight * 1.4 * (myDensity / Math.max(1, g.neutralDensityAt(focus)));
      } else {
        const other = g.faction(nb);
        const ratio = f.troops / Math.max(1, other.troops);
        if (ratio < 0.7 && !p.grandMarch && !(other.idx === g.leader().idx && g.share(other) > 0.2)) continue;
        score = p.weakWeight * ratio;
        // Neighbours close ranks against whoever is pulling ahead, as the leagues against Nobunaga did.
        const share = g.share(other);
        if (share > 0.15 && other.idx === g.leader().idx) score *= 1 + (share - 0.15) * 6;
        if (p.grandMarch) score += other.value / 400;
      }
      if (p.likesHighGround) {
        const t = g.terrain[focus];
        if (t === Terrain.Mountain || t === Terrain.Forest) score *= 1.3;
      }
      score *= 0.8 + g.rng.next() * 0.4;
      if (score > bestScore) {
        bestScore = score;
        best = { owner: nb, focus };
      }
    }
    return bestScore > 0.6 ? best : null;
  }
}
