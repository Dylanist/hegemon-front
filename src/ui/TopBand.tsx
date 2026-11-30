import { useState } from 'react';
import { sfx } from '../audio/sfx';
import type { Game } from '../engine/game';
import { useUi } from '../game/store';
import { formatTroops } from '../render/MapRenderer';
import { fmt, longDate, shortDate } from './format';
import { Icon } from './Icons';
import { Seal } from './Seal';
import { Tip } from './Tip';

const SPEEDS = [1, 2, 4];

export function TopBand({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const paused = useUi((s) => s.paused);
  const speed = useUi((s) => s.speed);
  const togglePause = useUi((s) => s.togglePause);
  const setSpeed = useUi((s) => s.setSpeed);
  const openModal = useUi((s) => s.openModal);
  const [muted, setMuted] = useState(sfx.muted);
  const me = game.player!;
  const month = game.sc.core.monthSeconds;
  const cap = game.troopCap(me);
  const leader = game.history?.leaderName?.(me) ?? null;

  return (
    <header className="pointer-events-none absolute inset-x-2 top-2 z-20 sm:inset-x-4 sm:top-3">
      <div className="leaf cloud-top pointer-events-auto flex items-center gap-2 px-3 py-1.5 sm:gap-4 sm:px-5 sm:py-2">
        <button
          className="flex min-w-0 items-center gap-2 rounded-full pr-1 text-left"
          onClick={() => openModal({ kind: 'leader', faction: me.def.id })}
          aria-label={`${me.def.name} leader card`}
        >
          <span className="hidden sm:block">
            <Seal text={me.def.kanji} color={me.def.color} size={36} />
          </span>
          <span className="hidden min-w-0 flex-col leading-tight md:flex">
            <span className="truncate font-display text-[17px] font-bold">{me.def.name}</span>
            {leader && <span className="truncate text-[12px] text-lacquer-soft">{leader}</span>}
          </span>
        </button>

        <div className="flex flex-1 items-center justify-center gap-1 sm:gap-2">
          <Tip label={paused ? 'Resume (Space)' : 'Pause (Space)'}>
            <button
              className="grid size-8 place-items-center rounded-full bg-lacquer text-gofun"
              onClick={() => {
                sfx.unlock();
                togglePause();
              }}
              aria-label={paused ? 'Resume' : 'Pause'}
            >
              {paused ? <Icon.Play size={14} /> : <Icon.Pause size={14} />}
            </button>
          </Tip>
          <span className="num whitespace-nowrap text-center font-display text-[14px] font-bold sm:min-w-[7.5em] sm:text-[19px]" data-testid="date">
            <span className="hidden sm:inline">{longDate(game.date)}</span>
            <span className="sm:hidden">{shortDate(game.date)}</span>
          </span>
          <div className="hidden items-center rounded-full bg-lacquer/10 p-0.5 sm:flex" role="group" aria-label="Game speed">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => setSpeed(s)}
                className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${speed === s && !paused ? 'bg-lacquer text-gofun' : 'text-lacquer-soft'}`}
                aria-pressed={speed === s}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-4">
          <Tip label={`Troops: ${fmt(me.troops)} of a ${fmt(cap)} cap. Growing ${fmt(me.income.growth * month)} a month; growth slows as you near the cap. Cities raise it.`}>
            <span className="flex items-center gap-1" data-testid="troops">
              <Icon.Troops size={18} />
              <span className="num text-[14px] font-bold sm:text-[15px]">
                <span className="sm:hidden">{formatTroops(me.troops)}</span>
                <span className="hidden sm:inline">{fmt(me.troops)}</span>
              </span>
              <span className="num hidden text-[12px] text-lacquer-soft lg:inline">/ {fmt(cap)}</span>
            </span>
          </Tip>
          <Tip label={`Gold: ${fmt(me.gold)}. Earning ${fmt(me.income.gold * month)} a month from land, markets and trade.`}>
            <span className="flex items-center gap-1">
              <Icon.Gold size={18} />
              <span className="num text-[14px] font-bold sm:text-[15px]">{fmt(me.gold)}</span>
            </span>
          </Tip>
          <Tip
            label={
              me.saltShort
                ? `Out of ${game.sc.core.tradeGood.name.toLowerCase()}: troop growth drops by a third. Hold coast or buy it by trade.`
                : `${game.sc.core.tradeGood.name}: ${fmt(me.salt)} in store, ${me.income.saltNet >= 0 ? '+' : ''}${fmt(me.income.saltNet * month)} a month. ${game.sc.core.tradeGood.note}`
            }
          >
            <span className={`flex items-center gap-1 ${me.saltShort ? 'text-cinnabar' : ''}`}>
              <Icon.Salt size={18} />
              <span className="num text-[14px] font-bold sm:text-[15px]">{fmt(me.salt)}</span>
            </span>
          </Tip>
          <button
            className="hidden size-8 place-items-center rounded-full text-lacquer-soft hover:text-lacquer sm:grid"
            onClick={() => {
              sfx.setMuted(!muted);
              setMuted(!muted);
            }}
            aria-label={muted ? 'Sound on' : 'Sound off'}
          >
            {muted ? <Icon.Mute size={18} /> : <Icon.Sound size={18} />}
          </button>
          <button
            className="grid size-8 place-items-center rounded-full text-lacquer-soft hover:text-lacquer"
            onClick={() => openModal({ kind: 'help' })}
            aria-label="How to play"
          >
            <Icon.Help size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}
