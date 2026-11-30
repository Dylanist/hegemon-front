import { sfx } from '../audio/sfx';
import type { BattleRecord } from '../engine/battles';
import { formatDate } from '../engine/calendar';
import type { History } from '../engine/history';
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
              text: 'Watch the enemy banner. When it turns red and dashed, that front is overextended: attack the stippled ground it just took and every cell costs far less.',
            });
          }
          break;
        case 'counterBonus':
          if (faction === me) {
            sfx.play('pluck');
            ui.showHint({
              id: 'counter-bonus',
              title: 'Counter-attack',
              text: 'Their front is overextended, so your troops pay much less for each cell of its fresh ground, and every cell you retake kills part of its garrison.',
            });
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
        case 'succession':
          this.onSuccession(e, me);
          break;
        case 'historyEvent': {
          const def = this.game.sc.history.events.find((x) => x.id === e.event);
          if (def) ui.toast(`In history, ${formatDate(def.date)}: ${def.title}.`, 'info', { label: 'Timeline', run: () => ui.openPanel('chronicle') });
          break;
        }
        case 'historicalBattle': {
          const record = this.game.battles.find((b) => b.id === e.battle);
          if (record && record.attacker !== me && record.target !== me)
            ui.toast(`${record.name} has been fought again.`, 'info', {
              label: 'Compare',
              run: () => ui.openModal({ kind: 'history', battle: record.id }),
            });
          break;
        }
        case 'counterStrategy':
          this.onCounter(e, me);
          break;
        default:
          this.onPolitics(e, me);
      }
    }
  }

  private onPolitics(e: GameEvent, me: number) {
    const ui = useUi.getState();
    const f = typeof e.faction === 'number' && e.faction > 0 ? this.name(e.faction) : '';
    const council = { label: 'Council', run: () => ui.openPanel('council') };
    switch (e.type) {
      case 'proposal':
        sfx.play('pluck');
        ui.toast(e.reason as string, 'info', council);
        ui.showHint({
          id: 'proposal',
          title: 'An offer',
          text: 'Other houses send offers when it suits them. Accept or decline them in the Council; offers lapse after six months.',
        });
        break;
      case 'tradeRequest':
        ui.toast(e.reason as string, 'info', council);
        break;
      case 'allyRequest':
        sfx.play('warn');
        ui.toast(`The ${this.name(e.enemy as number)} attack your ally the ${this.name(e.ally as number)}. Strike them to keep your word.`, 'info', {
          label: 'Show',
          run: () => {
            const front = this.game.attacks.find((a) => a.attacker === e.enemy && a.target === e.ally);
            if (front) this.focusFront(front.id);
          },
        });
        break;
      case 'helpHonoured':
        if (e.faction === me) ui.toast(`The ${this.name(e.ally as number)} will remember that you came to their aid.`, 'good');
        break;
      case 'allyJoined':
        if (e.enemy === me) ui.toast(`The ${f} join their ally the ${this.name(e.ally as number)} against you.`, 'bad');
        else if (e.ally === me) ui.toast(`Your ally the ${f} march to your defence.`, 'good');
        break;
      case 'betrayal':
        sfx.play('warn');
        if (e.victim === me) ui.toast(`The ${f} have broken their alliance with you.`, 'bad', council);
        else ui.toast(`The ${f} have betrayed the ${this.name(e.victim as number)}.`, 'info');
        ui.showHint({
          id: 'betrayal',
          title: 'Betrayal',
          text: 'Some lords keep their word; others break it when an ally grows weak. Leader cards say how each one fights. Breaking your own word costs trust.',
        });
        break;
      case 'treatyBroken':
        if (e.victim === me) ui.toast(`The ${f} have broken their agreement with you.`, 'bad');
        break;
      case 'treatyExpired':
        if (e.a === me || e.b === me) ui.toast(`An agreement with the ${this.name((e.a === me ? e.b : e.a) as number)} has run out.`, 'info', council);
        break;
      case 'coalition':
        if (e.against === me) {
          sfx.play('warn');
          ui.toast(`The ${this.name(e.a as number)} and the ${this.name(e.b as number)} have allied against you.`, 'bad');
        }
        break;
      case 'embargo':
        if (e.target === me) ui.toast(`The ${f} have cut off your salt.`, 'bad');
        else if (e.faction !== me) ui.toast(`The ${f} cut off salt to the ${this.name(e.target as number)}.`, 'info');
        break;
      case 'raid':
        if (e.seller === me || e.buyer === me) ui.toast(`The ${f} raided your trade and took ${e.loot} gold.`, 'bad');
        else if (e.faction === me) {
          sfx.play('taiko');
          ui.toast(`Your raiders took ${e.loot} gold. The route is cut for six months.`, 'good');
        }
        break;
      case 'tradeBlocked':
        if (e.seller === me || e.buyer === me) ui.toast(`The ${this.name(e.by as number)} are blockading one of your trade routes.`, 'bad', council);
        break;
      case 'spy':
        if (e.faction === me) {
          const target = this.name(e.target as number);
          if (e.ok) {
            sfx.play('pluck');
            ui.toast(`Your agents succeeded against the ${target}.`, 'good');
          } else ui.toast(e.caught ? `Your agent was caught by the ${target}.` : `Your agents failed against the ${target}.`, 'bad');
        } else if (e.target === me && e.caught) ui.toast(`You caught a ${f} spy.`, 'good');
        else if (e.target === me && e.ok && e.mission !== 'reveal') ui.toast(`${f} agents have been at work in your lands.`, 'bad');
        break;
    }
  }

  private onSuccession(e: GameEvent, me: number) {
    const ui = useUi.getState();
    const history = this.game.history as History | null;
    if (!history) return;
    const f = this.game.faction(e.faction as number);
    const from = history.leaderById(e.from as string)?.name ?? 'The lord';
    const heir = e.to ? (history.leaderById(e.to as string)?.name ?? 'an heir') : `the ${f.def.name} elders`;
    const how = e.cause === 'date' ? 'has died' : e.cause === 'battle' ? 'has fallen in battle' : 'has died as his lands fell';
    const card = { label: 'Leader', run: () => ui.openModal({ kind: 'leader', faction: f.def.id }) };
    if (f.idx === me) {
      sfx.play('warn');
      ui.toast(`${from} ${how}. ${heir} now leads your house.`, 'bad', card);
      ui.showHint({
        id: 'succession',
        title: 'Your lord has died',
        text: 'Leaders die when they did in history, or in battle. Your land and armies carry on under the heir, but a new reign brings some losses and a few months of slower growth.',
      });
    } else {
      sfx.play('pluck');
      ui.toast(`${from} of the ${f.def.name} ${how}. ${heir} succeeds.`, 'info', card);
    }
  }

  private onCounter(e: GameEvent, me: number) {
    const ui = useUi.getState();
    const c = this.game.sc.history.counters.find((x) => x.id === e.counter);
    if (!c) return;
    const why = { label: 'Why it works', run: () => ui.openModal({ kind: 'counter', counter: c.id }) };
    if (e.faction === me) {
      sfx.play('pluck');
      ui.toast(`${c.name}: ${c.explanation}`, 'good', why);
      ui.showHint({
        id: 'counter',
        title: 'A historical counter',
        text: 'Fighting a leader the way history beat them earns a bonus. Each leader card lists how they were beaten.',
      });
    } else if (e.against === me) {
      ui.toast(`The ${this.name(e.faction as number)} turn "${c.name.toLowerCase()}" against you.`, 'bad', why);
    }
  }

  private onFrontEnded(e: GameEvent, me: number) {
    const ui = useUi.getState();
    const record = this.game.battles.find((b) => b.id === e.battle);
    if (!record || (record.attacker !== me && record.target !== me)) return;
    sfx.play('stamp');
    const action = record.historical
      ? { label: 'What really happened', run: () => ui.openModal({ kind: 'history', battle: record.id }) }
      : { label: 'Replay', run: () => ui.openModal({ kind: 'replay', battle: record.id }) };
    ui.toast(battleSummary(this.game, record, me), outcomeTone(record, me), action);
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
