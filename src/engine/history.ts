import type { BattleRecord } from './battles';
import { type Attack, isOverextended } from './combat';
import { type FactionState, type Game, type HistorySystem, NEUTRAL, TICK_RATE } from './game';
import type { BattleDef, Bonuses, CounterDef, EventDef, LeaderDef } from './scenario';

export interface Fate {
  leader: string;
  faction: string;
  date: string;
  cause: 'date' | 'battle' | 'lost-province';
  /** True when the death came at a different time than it did in history. */
  alternate: boolean;
}

const PLAYER_MAX_SUCCESSION_LOSS = 0.1;

/**
 * Leaders, succession, counter-strategies, historical battles and the
 * timeline. Everything here is driven by the scenario's history data.
 */
export class History implements HistorySystem {
  private readonly leaders = new Map<string, LeaderDef>();
  private readonly provinceIndex = new Map<string, number>();
  private readonly firedEvents = new Set<string>();
  private readonly matchedBattles = new Set<string>();
  private readonly counterShown = new Set<string>();
  readonly fates: Fate[] = [];

  constructor(private readonly game: Game) {
    for (const l of game.sc.history.leaders) this.leaders.set(l.id, l);
    game.sc.map.provinces.forEach((p, i) => this.provinceIndex.set(p.id, i + 1));
  }

  leaderOf(f: FactionState): LeaderDef | null {
    const id = f.def.leaders[f.leaderIndex];
    return id ? (this.leaders.get(id) ?? null) : null;
  }

  leaderName(f: FactionState): string {
    return this.leaderOf(f)?.name ?? `${f.def.name} elders`;
  }

  strategyOf(f: FactionState): string {
    return this.leaderOf(f)?.strategy ?? 'cautious';
  }

  leaderBonus(f: FactionState, key: keyof Bonuses): number {
    return this.leaderOf(f)?.bonuses?.[key] ?? 0;
  }

  leaderById(id: string): LeaderDef | undefined {
    return this.leaders.get(id);
  }

  hasHappened(eventId: string): boolean {
    return this.firedEvents.has(eventId);
  }

  /** Real events still to come, in date order. */
  upcoming(): { def: EventDef; tick: number }[] {
    return this.game.sc.history.events
      .filter((e) => !this.firedEvents.has(e.id))
      .map((def) => ({ def, tick: this.game.calendar.tickOf(def.date) }))
      .sort((a, b) => a.tick - b.tick);
  }

  step() {
    const g = this.game;
    if (g.tick % 10 !== 0) return;
    for (const f of g.factions) {
      if (!f.alive) continue;
      const l = this.leaderOf(f);
      if (!l) continue;
      const rule = l.death;
      if (rule.kind === 'date' && l.died && g.tick >= g.calendar.tickOf(l.died)) this.die(f, 'date');
      else if (rule.kind === 'loseProvince' && g.tick % 50 === 0 && !this.holdsProvince(f.idx, rule.province)) this.die(f, 'lost-province');
    }
    for (const e of g.sc.history.events) {
      if (this.firedEvents.has(e.id) || g.tick < g.calendar.tickOf(e.date)) continue;
      this.firedEvents.add(e.id);
      for (const effect of e.effects ?? []) g.politics?.applyEffect?.(effect);
      g.emit({ type: 'historyEvent', event: e.id });
    }
  }

  private holdsProvince(owner: number, provinceId: string): boolean {
    const p = this.provinceIndex.get(provinceId);
    if (!p) return true;
    const { owner: own, province } = this.game;
    for (let i = 0; i < own.length; i++) if (province[i] === p && own[i] === owner) return true;
    return false;
  }

  private die(f: FactionState, cause: Fate['cause']) {
    const g = this.game;
    const old = this.leaderOf(f);
    if (!old) return;
    const alternate = cause !== 'date' && (!old.died || g.date.slice(0, 7) !== old.died.slice(0, 7));
    this.fates.push({ leader: old.id, faction: f.def.id, date: g.date, cause, alternate });
    f.leaderIndex++;
    const heir = this.leaderOf(f);
    const s = old.succession;
    let loss = s?.troopLoss ?? 0.05;
    if (f.isPlayer) loss = Math.min(loss, PLAYER_MAX_SUCCESSION_LOSS);
    const lost = Math.floor(f.troops * loss);
    f.troops -= lost;
    const months = s?.unrestMonths ?? 6;
    if (months > 0)
      g.addModifier(f, {
        id: 'succession',
        label: `Succession: ${heir?.name ?? 'the elders'} takes over`,
        growth: f.isPlayer ? -0.2 : -0.35,
        until: g.tick + Math.round(months * g.sc.core.monthSeconds * TICK_RATE),
      });
    g.emit({ type: 'succession', faction: f.idx, from: old.id, to: heir?.id ?? null, cause, lost, alternate });
  }

  onAttackEnded(a: Attack, record: BattleRecord | null) {
    const g = this.game;
    if (a.attacker !== NEUTRAL) {
      const f = g.faction(a.attacker);
      const l = this.leaderOf(f);
      if (f.alive && l?.death.kind === 'frontDestroyedBy' && a.routed && a.target !== NEUTRAL) {
        const rule = l.death;
        if (g.faction(a.target).def.id === rule.by && g.tick < g.calendar.tickOf(rule.before)) this.die(f, 'battle');
      }
    }
    if (record) this.matchBattle(record);
  }

  private matchBattle(record: BattleRecord) {
    const g = this.game;
    if (record.attacker === NEUTRAL || record.target === NEUTRAL) return;
    const att = g.faction(record.attacker).def.id;
    const def = g.faction(record.target).def.id;
    for (const b of g.sc.history.battles) {
      if (this.matchedBattles.has(b.id)) continue;
      if (!b.attackers.includes(att) || !b.defenders.includes(def)) continue;
      if (!b.provinces.includes(record.province)) continue;
      if (record.startTick > g.calendar.tickOf(b.window[1]) || record.endTick < g.calendar.tickOf(b.window[0])) continue;
      this.matchedBattles.add(b.id);
      record.historical = b.id;
      record.name = b.name;
      g.emit({ type: 'historicalBattle', battle: record.id, def: b.id });
      return;
    }
  }

  battleDef(id: string): BattleDef | undefined {
    return this.game.sc.history.battles.find((b) => b.id === id);
  }

  counterDef(id: string): CounterDef | undefined {
    return this.game.sc.history.counters.find((c) => c.id === id);
  }

  /** Counters that work against a faction's current strategy. */
  countersFor(f: FactionState): CounterDef[] {
    const s = this.strategyOf(f);
    return this.game.sc.history.counters.filter((c) => c.against.includes(s));
  }

  costMultiplier(a: Attack, cell: number): number {
    if (a.target === NEUTRAL) return 1;
    const g = this.game;
    const att = g.faction(a.attacker);
    const def = g.faction(a.target);
    const attStrategy = this.strategyOf(att);
    const defStrategy = this.strategyOf(def);
    let mult = 1;
    for (const c of g.sc.history.counters) {
      let winner: FactionState | null = null;
      switch (c.trigger) {
        case 'counterOverextended':
          if (c.against.includes(defStrategy) && g.attacks.some((o) => o.attacker === def.idx && o.target === att.idx && isOverextended(g, o))) {
            mult *= 1 - c.bonus;
            winner = att;
          }
          break;
        case 'defendFortifiedWithFirearms':
          if (
            c.against.includes(attStrategy) &&
            (!c.requiresUpgrade || (def.upgrades[c.requiresUpgrade] ?? 0) > 0) &&
            g.fortificationAt(cell, def.idx) > 1.01
          ) {
            mult *= 1 + c.bonus;
            winner = def;
          }
          break;
        case 'siegeBlockaded':
          if (c.against.includes(defStrategy) && g.effect(att, 'siege') > 0 && (def.saltShort || g.politics?.isBlockaded?.(def.idx))) {
            mult *= 1 - c.bonus;
            winner = att;
          }
          break;
        case 'outlastOffensive':
          if (
            c.against.includes(attStrategy) &&
            g.fortificationAt(cell, def.idx) > 1.01 &&
            !g.attacks.some((o) => o.attacker === def.idx && o.target === att.idx)
          ) {
            mult *= 1 + c.bonus;
            winner = def;
          }
          break;
        case 'embargo':
          if (c.against.includes(defStrategy) && def.saltShort) {
            mult *= 1 - c.bonus;
            winner = att;
          }
          break;
      }
      if (winner) {
        const key = `${c.id}:${a.id}`;
        if (!this.counterShown.has(key)) {
          this.counterShown.add(key);
          a.counterTag = c.id;
          const loser = winner === att ? def : att;
          g.emit({ type: 'counterStrategy', counter: c.id, faction: winner.idx, against: loser.idx, cell });
        }
      }
    }
    return mult;
  }
}
