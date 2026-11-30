import { sfx } from '../audio/sfx';
import type { BattleRecord } from '../engine/battles';
import { Game, type GameEvent } from '../engine/game';
import { createSystems } from '../engine/systems';
import { MapRenderer, formatTroops } from '../render/MapRenderer';
import { loadScenario } from '../scenarios';
import { useUi } from './store';

export interface StartOptions {
  scenario: string;
  faction: string;
  difficulty: 'easy' | 'normal' | 'hard';
  seed?: number;
}

const TICK_MS = 100;

export class GameRunner {
  readonly game: Game;
  renderer: MapRenderer | null = null;
  private raf = 0;
  private acc = 0;
  private last = 0;
  private lastSync = 0;

  constructor(readonly options: StartOptions) {
    const scenario = loadScenario(options.scenario);
    this.game = new Game({
      scenario,
      player: options.faction,
      seed: options.seed ?? Math.floor(Math.random() * 1e9),
      difficulty: options.difficulty,
    });
    createSystems(this.game);
  }

  attach(canvas: HTMLCanvasElement) {
    this.renderer = new MapRenderer(canvas, this.game);
    this.resize();
    const player = this.game.player;
    if (player && player.capital >= 0) this.renderer.focusCell(player.capital, Math.max(2.4, this.renderer.view.scale * 2));
    this.introHints();
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  detach() {
    cancelAnimationFrame(this.raf);
    this.renderer = null;
  }

  resize() {
    if (!this.renderer) return;
    const r = this.renderer;
    r.resize();
    const narrow = r.width < 760;
    r.insets = narrow ? { top: 64, bottom: 150, left: 8, right: 8 } : { top: 84, bottom: 112, left: 16, right: 16 };
    r.fitTo();
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const ui = useUi.getState();
    const dt = this.last ? Math.min(250, now - this.last) : 0;
    this.last = now;
    const halted = ui.paused || ui.modal !== null || this.game.over !== null;
    if (!halted) {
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
    if (this.renderer) {
      this.renderer.selected = ui.selected;
      this.renderer.render(now);
    }
    if (now - this.lastSync > 200) {
      this.lastSync = now;
      ui.sync();
    }
  };

  private name(idx: number): string {
    return idx === 0 ? this.game.sc.core.neutral.name : this.game.faction(idx).def.name;
  }

  focusFront(id: number) {
    const a = this.game.attackById.get(id);
    if (!a || !this.renderer) return;
    this.renderer.focusCell(a.fresh[a.fresh.length - 1] ?? a.focus);
    useUi.getState().selectFront(id);
  }

  private handle(events: GameEvent[], now: number) {
    const ui = useUi.getState();
    const me = this.game.player?.idx ?? -1;
    for (const e of events) {
      const faction = e.faction as number;
      switch (e.type) {
        case 'attack':
          if (faction === me) {
            sfx.play('taiko');
            ui.showHint({
              id: 'front-opened',
              title: 'Your front is moving',
              text: 'Each cell costs troops. New ground is held by a garrison until it settles (the stippled cells). If most of a front is tied up holding ground, it is overextended and easy to throw back.',
            });
          } else if (e.target === me) {
            sfx.play('warn');
            ui.toast(`${this.name(faction)} has opened a front against you.`, 'bad', {
              label: 'Show',
              run: () => this.focusFront(e.attack as number),
            });
            ui.showHint({
              id: 'under-attack',
              title: 'Hold or strike back',
              text: 'Watch the enemy banner. When it turns red and dashed, that front is overextended: attack the stippled ground it just took and every cell costs you half.',
            });
          }
          break;
        case 'counterBonus':
          if (faction === me) {
            sfx.play('pluck');
            ui.toast('Counter-attack: their front is overextended, so your troops pay less for each cell.', 'good');
          } else if (e.target === me) {
            ui.toast(`${this.name(faction)} is hitting your overextended front. Withdrawing saves most of its troops.`, 'bad', {
              label: 'Show',
              run: () => {
                const mine = this.game.attacks.find((a) => a.attacker === me && a.target === faction);
                if (mine) this.focusFront(mine.id);
              },
            });
          }
          break;
        case 'withdraw':
          if (faction === me) {
            sfx.play('click');
            ui.toast(`Withdrawing: ${formatTroops(e.saved as number)} troops march home; ${e.cellsGiven} unsettled cells given up.`);
          }
          break;
        case 'routed':
          if (faction === me) {
            sfx.play('warn');
            ui.toast(`Your front broke and fled: ${formatTroops(e.lost as number)} troops lost, ${e.cellsGiven} cells given back.`, 'bad');
          } else if (e.target === me) {
            sfx.play('stamp');
            ui.toast(`The ${this.name(faction)} front broke and fled, leaving ${formatTroops(e.lost as number)} dead.`, 'good');
            ui.showHint({
              id: 'rout',
              title: 'A rout',
              text: 'Striking an overextended front where it is thin can break it outright. The broken army loses a large part of its men and every cell it had not settled.',
            });
          }
          break;
        case 'frontHolding':
          if (faction === me && e.reason === 'spent') ui.toast('A front has spent its strength and is holding its gains.');
          break;
        case 'frontEnded':
          this.onFrontEnded(e, me);
          break;
        case 'eliminated':
          if (faction === me) ui.toast('Your house has fallen.', 'bad');
          else ui.toast(`The ${this.name(faction)} have been destroyed.`, e.by === me ? 'good' : 'info');
          sfx.play('stamp');
          break;
        case 'built':
        case 'upgraded':
          if (faction === me) sfx.play('build');
          break;
        case 'bombard':
          this.renderer?.effects.push({ cell: e.cell as number, start: now, kind: 'bomb' });
          if (faction === me || e.target === me) sfx.play('bomb');
          if (e.target === me) ui.toast(`${this.name(faction)} bombed your lines.`, 'bad');
          break;
        case 'gameOver':
          sfx.play('stamp');
          ui.openModal({ kind: 'over' });
          break;
        default:
          this.extraEvent?.(e, me, now);
      }
    }
  }

  /** Hook for later rule systems (history, politics) to surface their events. */
  extraEvent?: (e: GameEvent, me: number, now: number) => void;

  private onFrontEnded(e: GameEvent, me: number) {
    const ui = useUi.getState();
    const record = this.game.battles.find((b) => b.id === e.battle);
    if (!record || (record.attacker !== me && record.target !== me)) return;
    sfx.play('stamp');
    ui.toast(battleSummary(this.game, record, me), outcomeTone(record, me), {
      label: 'Replay',
      run: () => ui.openModal({ kind: 'replay', battle: record.id }),
    });
    ui.showHint({
      id: 'replay',
      title: 'Battles are recorded',
      text: 'Major battles can be replayed from the toast or from the Chronicle. Replays are rebuilt exactly from the recorded moves.',
    });
  }

  private introHints() {
    const ui = useUi.getState();
    const player = this.game.player;
    if (!player) return;
    const opening = player.def.openingHint;
    ui.showHint({
      id: `start-${player.def.id}`,
      title: `You lead the ${player.def.name}`,
      text:
        opening ??
        'Tap land next to yours, then press Attack. The side with more troops at the border wins ground; hills, rivers and mountains favour the defender.',
    });
    if (useUi.getState().hint?.id.startsWith('start-')) useUi.setState({ paused: true });
    ui.showHint({
      id: 'controls',
      title: 'Moving around',
      text: 'Drag to pan, scroll or pinch to zoom. Space pauses. The slider at the bottom sets how many of your troops each attack sends.',
    });
  }
}

export function outcomeTone(record: BattleRecord, me: number): 'good' | 'bad' | 'info' {
  const won = record.outcome === 'won';
  if (record.attacker === me) return won ? 'good' : record.outcome === 'stalemate' ? 'info' : 'bad';
  return won ? 'bad' : 'good';
}

export function battleSummary(game: Game, record: BattleRecord, me: number): string {
  const enemy = record.attacker === me ? record.target : record.attacker;
  const enemyName = enemy === 0 ? 'local lords' : `the ${game.faction(enemy).def.name}`;
  switch (record.outcome) {
    case 'won':
      return record.attacker === me
        ? `${record.name}: you took ${record.taken} cells from ${enemyName}.`
        : `${record.name}: ${enemyName} took ${record.taken} cells from you.`;
    case 'repulsed':
      return record.attacker === me ? `${record.name}: your front was destroyed.` : `${record.name}: you broke the front of ${enemyName}.`;
    case 'withdrawn':
      return record.attacker === me ? `${record.name}: you withdrew in good order.` : `${record.name}: ${enemyName} pulled back.`;
    default:
      return `${record.name}: neither side gained much.`;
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
