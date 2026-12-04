import { useState } from 'react';
import { sfx } from '../audio/sfx';
import type { Game } from '../engine/game';
import { quitToTitle } from '../game/runner';
import { type DrawerTab, useUi } from '../game/store';
import { ChroniclePanel } from './ChroniclePanel';
import { CouncilPanel } from './CouncilPanel';
import { longDate } from './format';
import { Icon } from './Icons';
import { SpiesPanel } from './SpiesPanel';
import { UpgradesPanel } from './UpgradesPanel';

const SPEEDS = [1, 2, 4];

const TABS: { id: DrawerTab; label: string }[] = [
  { id: 'army', label: 'Army' },
  { id: 'diplomacy', label: 'Diplomacy' },
  { id: 'chronicle', label: 'Chronicle' },
  { id: 'game', label: 'Game' },
];

/** The one panel that holds everything beyond attacking: closed by default. */
export function Drawer({ game }: { game: Game }) {
  const tab = useUi((s) => s.drawer);
  const openDrawer = useUi((s) => s.openDrawer);
  const badge = useUi((s) => s.chronicleBadge);
  useUi((s) => s.tick);
  if (!tab) return null;
  return (
    <aside
      className="leaf slide-in pointer-events-auto absolute inset-x-0 bottom-0 z-30 flex max-h-[78dvh] flex-col rounded-t-[22px] shadow-[0_-8px_30px_rgb(30_20_10/0.35)] ring-1 ring-leaf-deep/40 sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-3 sm:max-h-none sm:w-[400px] sm:rounded-[22px]"
      aria-label="Menu"
      data-testid="drawer"
    >
      <header className="flex items-center gap-2 border-b border-lacquer/15 px-4 pb-2 pt-3 sm:min-h-[72px] sm:pr-[128px]">
        <Clock game={game} />
      </header>
      <nav className="flex gap-1 px-3 pt-2" role="tablist" aria-label="Menu sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => {
              sfx.play('click');
              openDrawer(t.id);
            }}
            className={`relative min-h-11 flex-1 rounded-full px-2 text-[14px] font-bold ${tab === t.id ? 'bg-lacquer text-gofun' : 'text-lacquer-soft hover:bg-lacquer/10'}`}
            data-testid={`tab-${t.id}`}
          >
            {t.label}
            {t.id === 'chronicle' && badge && <span className="absolute right-2 top-2 size-2 rounded-full bg-cinnabar" />}
          </button>
        ))}
      </nav>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-4 pt-3">
        {tab === 'army' && <UpgradesPanel game={game} />}
        {tab === 'diplomacy' && (
          <>
            <CouncilPanel game={game} />
            <SpiesPanel game={game} />
          </>
        )}
        {tab === 'chronicle' && <ChroniclePanel game={game} />}
        {tab === 'game' && <GameTab game={game} />}
      </div>
    </aside>
  );
}

function Clock({ game }: { game: Game }) {
  const speed = useUi((s) => s.speed);
  const paused = useUi((s) => s.paused);
  const setSpeed = useUi((s) => s.setSpeed);
  const togglePause = useUi((s) => s.togglePause);
  return (
    <>
      <span className="flex-1 font-display text-[16px] font-bold" data-testid="date">
        {longDate(game.date)}
      </span>
      <button
        className="grid size-10 place-items-center rounded-full bg-lacquer text-gofun"
        onClick={togglePause}
        aria-label={paused ? 'Resume' : 'Pause'}
        title="Space"
      >
        {paused ? <Icon.Play size={16} /> : <Icon.Pause size={16} />}
      </button>
      <div className="flex items-center rounded-full bg-lacquer/10 p-0.5" role="group" aria-label="Game speed">
        {SPEEDS.map((s) => (
          <button
            key={s}
            onClick={() => setSpeed(s)}
            className={`min-h-9 min-w-9 rounded-full px-2 text-[13px] font-bold ${speed === s && !paused ? 'bg-lacquer text-gofun' : 'text-lacquer-soft'}`}
            aria-pressed={speed === s}
          >
            {s}×
          </button>
        ))}
      </div>
    </>
  );
}

function GameTab({ game }: { game: Game }) {
  const [muted, setMuted] = useState(sfx.muted);
  const resetHints = useUi((s) => s.resetHints);
  const say = useUi((s) => s.say);
  const s = game.sc.core.strike;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const controls: [string, string][] = coarse
    ? [
        ['Tap land next to yours', 'Attack it'],
        ['Tap it again', 'Stop that attack'],
        ['Press and hold your land', 'Build'],
        ['Press and hold enemy land', `${s.verb} or pull back`],
        ['Drag, pinch', 'Move and zoom'],
      ]
    : [
        ['Click land next to yours', 'Attack it'],
        ['Click it again, or Esc', 'Stop that attack'],
        ['Right-click your land', 'Build'],
        ['Right-click enemy land', `${s.verb} or pull back`],
        ['1 2 3 4, Shift + wheel', 'How many troops to send'],
        ['Drag, wheel', 'Move and zoom'],
        ['Space, M', 'Pause, this menu'],
      ];
  return (
    <section className="flex flex-col gap-4 pb-4 text-[14px] leading-snug" data-testid="game-tab">
      <div>
        <h2 className="mb-1 font-display text-[20px] font-bold">Controls</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {controls.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-bold">{k}</dt>
              <dd className="text-lacquer-soft">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <h2 className="mb-1 font-display text-[20px] font-bold">How the war works</h2>
        <p>
          The side with more troops at a border wins ground. Forests, rivers and mountains help the defender, and so do {game.buildingName('city').toLowerCase()}s. A front
          that pushes too far is <b>stretched</b>: enemies counter-attack it cheaply, so pull back in time. You need a {game.buildingName('port').toLowerCase()} to cross the sea.
        </p>
        <p className="mt-2">
          Win by holding {Math.round(game.sc.core.victoryShare * 100)}% of the land, or the most when the scenario ends in {game.sc.core.end.slice(0, 4)}.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          className="flex min-h-11 items-center gap-2 rounded-full px-4 font-bold ring-1 ring-lacquer/40"
          onClick={() => {
            sfx.setMuted(!muted);
            setMuted(!muted);
          }}
        >
          {muted ? <Icon.Mute size={18} /> : <Icon.Sound size={18} />}
          {muted ? 'Sound off' : 'Sound on'}
        </button>
        <button
          className="min-h-11 rounded-full px-4 font-bold ring-1 ring-lacquer/40"
          onClick={() => {
            resetHints();
            say('Tips will show again', 'info');
          }}
        >
          Show tips again
        </button>
        <button className="min-h-11 rounded-full bg-cinnabar px-4 font-bold text-gofun" onClick={quitToTitle} data-testid="leave">
          Leave game
        </button>
      </div>
    </section>
  );
}
