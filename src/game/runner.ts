import { haptic, sfx } from '../audio/sfx';
import { Game, type GameEvent } from '../engine/game';
import type { History } from '../engine/history';
import { createSystems } from '../engine/systems';
import { MapRenderer, formatTroops } from '../render/MapRenderer';
import { loadScenario } from '../scenarios';
import { QUIET_START_MS, useUi } from './store';

export interface StartOptions {
  scenario: string;
  faction: string;
  difficulty: 'easy' | 'normal' | 'hard';
  seed?: number;
}

const TICK_MS = 100;
const GAIN = '#1d6b3a';
const LOSS = '#b3361f';

export class GameRunner {
  readonly game: Game;
  renderer: MapRenderer | null = null;
  private raf = 0;
  private acc = 0;
  private last = 0;
  private lastSync = 0;
  private lastTally = 0;
  private lastCells = 0;
  private readonly taken = new Map<number, number>();
  private readonly warned = new Map<number, number>();
  /** Historical battles the player fought, waiting for a quiet moment to be told. */
  private pendingHistory: number[] = [];

  constructor(readonly options: StartOptions) {
    this.game = createSystems(
      new Game({
        scenario: loadScenario(options.scenario),
        player: options.faction,
        seed: options.seed ?? Math.floor(Math.random() * 1e9),
        difficulty: options.difficulty,
      }),
    );
    this.lastCells = this.game.player?.cells ?? 0;
  }

  attach(canvas: HTMLCanvasElement) {
    this.renderer = new MapRenderer(canvas, this.game);
    this.resize();
    this.focusHome();
    useUi.getState().showHint('attack');
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Frame your land with a ring of neighbours around it, big enough to tap. */
  focusHome() {
    const r = this.renderer;
    const g = this.game;
    const me = g.player;
    if (!r || !me || me.capital < 0) return;
    let x0 = g.w, y0 = g.h, x1 = 0, y1 = 0;
    for (let i = 0; i < g.n; i++) {
      if (g.owner[i] !== me.idx) continue;
      const x = i % g.w;
      const y = (i / g.w) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const span = Math.max(12, x1 - x0 + 1, y1 - y0 + 1);
    const availW = r.width - r.insets.left - r.insets.right;
    const availH = r.height - r.insets.top - r.insets.bottom;
    const fit = r.view.scale;
    const scale = Math.max(fit * 1.5, Math.min(14, (Math.min(availW, availH) * 0.45) / span));
    r.focusCell(Math.round((y0 + y1) / 2) * g.w + Math.round((x0 + x1) / 2), scale);
  }

  detach() {
    cancelAnimationFrame(this.raf);
    this.renderer = null;
  }

  resize() {
    const r = this.renderer;
    if (!r) return;
    r.resize();
    r.insets = r.width < 640 ? { top: 70, bottom: 130, left: 8, right: 8 } : { top: 70, bottom: 100, left: 16, right: 16 };
    r.fitTo();
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const ui = useUi.getState();
    const dt = this.last ? Math.min(250, now - this.last) : 0;
    this.last = now;
    if (!ui.paused && ui.modal === null && this.game.over === null) {
      this.acc += dt * ui.speed;
      let steps = 0;
      while (this.acc >= TICK_MS && steps < 40) {
        this.game.step();
        this.acc -= TICK_MS;
        steps++;
      }
      if (steps >= 40) this.acc = 0;
    }
    const events = this.game.drainEvents();
    if (events.length) this.handle(events, now);
    this.feedback(now);
    if (this.renderer) {
      this.renderer.showAttackable = ui.hint === 'attack';
      this.renderer.render(now);
    }
    if (now - this.lastSync > 200) {
      this.lastSync = now;
      ui.sync();
      this.offerHistory();
      this.maybeHintBuild();
    }
  };

  /** Ticks while you gain ground, and rising numbers over every front you are in. */
  private feedback(now: number) {
    const me = this.game.player;
    if (!me) return;
    if (me.cells > this.lastCells) sfx.play('capture');
    this.lastCells = me.cells;
    if (now - this.lastTally < 1000 || !this.renderer) return;
    this.lastTally = now;
    for (const a of this.game.attacks) {
      if (a.attacker !== me.idx && a.target !== me.idx) continue;
      const before = this.taken.get(a.id) ?? 0;
      const gained = a.taken - before;
      this.taken.set(a.id, a.taken);
      if (gained <= 0) continue;
      const mine = a.attacker === me.idx;
      this.renderer.floatAt(this.renderer.frontAnchor(a), `${mine ? '+' : '−'}${gained}`, mine ? GAIN : LOSS);
    }
  }

  private name(idx: number): string {
    return idx === 0 ? this.game.sc.core.neutral.name : this.game.faction(idx).def.name;
  }

  focusFront(id: number) {
    const a = this.game.attackById.get(id);
    if (a && this.renderer) this.renderer.focusCell(a.fresh[a.fresh.length - 1] ?? a.focus);
  }

  private fighting(): boolean {
    const me = this.game.player?.idx;
    return this.game.attacks.some((a) => a.state === 'advancing' && (a.attacker === me || a.target === me));
  }

  private offerHistory() {
    const ui = useUi.getState();
    if (ui.historyCard !== null || !this.pendingHistory.length || this.fighting()) return;
    ui.setHistoryCard(this.pendingHistory.shift()!);
  }

  private maybeHintBuild() {
    const ui = useUi.getState();
    const me = this.game.player;
    if (!me || !me.alive || ui.seenHints.includes('build') || ui.hint || ui.modal) return;
    if (performance.now() - ui.startedAt < QUIET_START_MS) return;
    if (me.gold >= this.game.buildCost(me.idx, 'factory')) ui.showHint('build');
  }

  private handle(events: GameEvent[], now: number) {
    const ui = useUi.getState();
    const g = this.game;
    const me = g.player?.idx ?? -1;
    for (const e of events) {
      const faction = e.faction as number;
      switch (e.type) {
        case 'attack': {
          if (e.target !== me) break;
          const last = this.warned.get(faction) ?? -Infinity;
          if (now - last < 40_000) break;
          this.warned.set(faction, now);
          sfx.play('warn');
          ui.notify(`The ${this.name(faction)} are attacking you`, 'bad', 2, { label: 'Show', run: () => this.focusFront(e.attack as number) });
          break;
        }
        case 'counterBonus':
          if (faction === me) this.renderer?.floatAt(e.cell as number, 'Counter-attack!', GAIN);
          break;
        case 'counterStrategy': {
          const c = g.sc.history.counters.find((x) => x.id === e.counter);
          if (!c || faction !== me) break;
          sfx.play('pluck');
          this.renderer?.floatAt(e.cell as number, c.name, GAIN);
          ui.notify(`${c.name}: it worked in history too`, 'good', 2, { label: 'Why', run: () => ui.openModal({ kind: 'counter', counter: c.id }) });
          break;
        }
        case 'routed':
          if (faction === me) {
            sfx.play('warn');
            ui.notify(`Your front broke and fled: ${formatTroops(e.lost as number)} lost`, 'bad', 3);
          } else if (e.target === me) {
            sfx.play('stamp');
            haptic(30);
            ui.notify(`The ${this.name(faction)} front broke and fled`, 'good', 3);
          }
          break;
        case 'frontEnded': {
          const record = g.battles.find((b) => b.id === e.battle);
          if (record?.historical && (record.attacker === me || record.target === me)) this.pendingHistory.push(record.id);
          break;
        }
        case 'eliminated':
          if (faction === me) {
            sfx.play('warn');
            if (ui.hint) ui.dismissHint();
          } else if (e.by === me) {
            sfx.play('stamp');
            ui.notify(`The ${this.name(faction)} are destroyed`, 'good', 3);
          }
          break;
        case 'buildingCaptured':
          if (e.to === me) this.renderer?.floatAt(e.cell as number, `Took a ${g.buildingName(e.kind as never).toLowerCase()}`, GAIN);
          else if (e.from === me) ui.notify(`You lost a ${g.buildingName(e.kind as never).toLowerCase()}`, 'bad', 1);
          break;
        case 'strike':
          this.renderer?.effects.push({ cell: e.cell as number, from: e.from as number, start: now, weapon: g.sc.core.strike.weapon, radius: g.sc.core.strike.radius });
          if (faction === me) {
            sfx.play('bomb');
            this.renderer?.floatAt(e.cell as number, `−${formatTroops(e.killed as number)}`, LOSS);
          } else if (e.target === me) {
            sfx.play('bomb');
            ui.notify(`The ${this.name(faction)} are bombarding you`, 'bad', 2);
          }
          break;
        case 'gameOver':
          sfx.play('stamp');
          ui.openModal({ kind: 'over' });
          break;
        case 'succession':
          if (faction === me) this.onOwnSuccession(e);
          ui.setChronicleBadge(true);
          break;
        case 'historyEvent':
        case 'historicalBattle':
          ui.setChronicleBadge(true);
          break;
        default:
          this.onPolitics(e, me);
      }
    }
  }

  private onOwnSuccession(e: GameEvent) {
    const ui = useUi.getState();
    const h = this.game.history as History | null;
    const f = this.game.faction(e.faction as number);
    const from = h?.leaderById(e.from as string)?.name ?? 'Your lord';
    const heir = e.to ? (h?.leaderById(e.to as string)?.name ?? 'an heir') : 'the elders';
    sfx.play('warn');
    ui.notify(`${from} has died. ${heir} leads you now`, 'bad', 3, { label: 'Who', run: () => ui.openModal({ kind: 'leader', faction: f.def.id }) });
  }

  private onPolitics(e: GameEvent, me: number) {
    const ui = useUi.getState();
    const f = typeof e.faction === 'number' && e.faction > 0 ? this.name(e.faction) : '';
    const diplomacy = { label: 'Open', run: () => ui.openDrawer('diplomacy') };
    switch (e.type) {
      case 'proposal':
        sfx.play('pluck');
        ui.notify(`The ${f} send an offer`, 'info', 2, diplomacy);
        break;
      case 'tradeRequest':
        ui.notify(`The ${f} want to buy salt`, 'info', 1, diplomacy);
        break;
      case 'allyRequest':
        ui.notify(`Your ally the ${this.name(e.ally as number)} is attacked`, 'info', 2, {
          label: 'Show',
          run: () => {
            const front = this.game.attacks.find((a) => a.attacker === e.enemy && a.target === e.ally);
            if (front) this.focusFront(front.id);
          },
        });
        break;
      case 'allyJoined':
        if (e.enemy === me) ui.notify(`The ${f} join the war against you`, 'bad', 2);
        else if (e.ally === me) ui.notify(`Your ally the ${f} march to help`, 'good', 1);
        break;
      case 'betrayal':
        if (e.victim === me) {
          sfx.play('warn');
          ui.notify(`The ${f} have betrayed you`, 'bad', 3, diplomacy);
        }
        break;
      case 'treatyBroken':
        if (e.victim === me) ui.notify(`The ${f} broke their word`, 'bad', 2);
        break;
      case 'coalition':
        if (e.against === me) ui.notify(`The ${this.name(e.a as number)} and ${this.name(e.b as number)} unite against you`, 'bad', 2);
        break;
      case 'embargo':
        if (e.target === me) ui.notify(`The ${f} cut off your salt`, 'bad', 1, diplomacy);
        break;
      case 'raid':
        if (e.seller === me || e.buyer === me) ui.notify(`The ${f} raided your trade`, 'bad', 1);
        else if (e.faction === me) ui.notify(`Your raiders took ${e.loot} gold`, 'good', 1);
        break;
      case 'tradeBlocked':
        if (e.seller === me || e.buyer === me) ui.notify('A trade route is blockaded', 'bad', 1, diplomacy);
        break;
      case 'spy':
        if (e.faction === me) ui.notify(e.ok ? 'Your agents succeeded' : e.caught ? 'Your agent was caught' : 'Your agents failed', e.ok ? 'good' : 'bad', 1);
        else if (e.target === me && e.caught) ui.notify(`You caught a ${f} spy`, 'good', 1);
        break;
      case 'helpHonoured':
        if (e.faction === me) ui.notify(`The ${this.name(e.ally as number)} will remember your help`, 'good', 1);
        break;
    }
  }
}

let current: GameRunner | null = null;

export function getRunner(): GameRunner | null {
  return current;
}

export function startGame(options: StartOptions) {
  current?.detach();
  current = new GameRunner(options);
  useUi.getState().setScreen('game');
}

export function quitToTitle() {
  current?.detach();
  current = null;
  useUi.getState().setScreen('title');
}
