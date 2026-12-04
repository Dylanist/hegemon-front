import { useEffect, useRef, useState } from 'react';
import { sfx } from '../audio/sfx';
import { isOverextended } from '../engine/combat';
import { type Game, NONE } from '../engine/game';
import type { History } from '../engine/history';
import { STRENGTHS, useUi } from '../game/store';
import { formatTroops } from '../render/MapRenderer';
import { frontAgainst, frontTaking, ownerName, troopsToSend } from './commands';
import { fmt } from './format';
import { Icon } from './Icons';
import { useHover } from './MapView';
import { Seal } from './Seal';

const coarse = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;

/** A number that eases towards its target and flashes green or red when it moves. */
function useTween(target: number): [number, 'up' | 'down' | null] {
  const [shown, setShown] = useState(target);
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prev = useRef(target);
  useEffect(() => {
    const diff = target - prev.current;
    if (Math.abs(diff) >= Math.max(20, prev.current * 0.02)) {
      setFlash(diff > 0 ? 'up' : 'down');
      const t = setTimeout(() => setFlash(null), 600);
      prev.current = target;
      setShown(target);
      return () => clearTimeout(t);
    }
    setShown(target);
  }, [target]);
  return [shown, flash];
}

export function ResourcePlaque({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const openDrawer = useUi((s) => s.openDrawer);
  const me = game.player!;
  const [troops, flash] = useTween(Math.round(me.troops));
  const flashClass = flash === 'up' ? 'text-[#1d6b3a]' : flash === 'down' ? 'text-cinnabar' : '';
  return (
    <div className="pointer-events-auto absolute left-2 top-2 z-20 flex items-center gap-2 sm:left-4 sm:top-4">
      <div className="leaf flex items-center gap-3 rounded-full py-1 pl-1 pr-4 shadow-[0_4px_14px_rgb(30_20_10/0.3)] ring-1 ring-leaf-deep/50">
        <Seal text={me.def.kanji} color={me.def.color} size={34} />
        <span className="flex items-center gap-1.5" data-testid="troops" title="Troops">
          <Icon.Troops size={18} />
          <span className={`num text-[17px] font-bold transition-colors ${flashClass}`}>{fmt(troops)}</span>
        </span>
        <span className="flex items-center gap-1.5" title="Gold">
          <Icon.Gold size={18} />
          <span className="num text-[17px] font-bold" data-testid="gold">
            {fmt(me.gold)}
          </span>
        </span>
      </div>
      {me.saltShort && (
        <button
          className="rounded-full bg-cinnabar px-3 py-1.5 text-[13px] font-bold text-gofun shadow"
          onClick={() => openDrawer('diplomacy')}
          title={`Out of ${game.sc.core.tradeGood.name.toLowerCase()}: troops grow more slowly. Buy it in Diplomacy.`}
        >
          No {game.sc.core.tradeGood.name.toLowerCase()}
        </button>
      )}
    </div>
  );
}

export function MenuButton() {
  const drawer = useUi((s) => s.drawer);
  const badge = useUi((s) => s.chronicleBadge);
  const paused = useUi((s) => s.paused);
  const openDrawer = useUi((s) => s.openDrawer);
  return (
    <div className="pointer-events-auto absolute right-2 top-2 z-[35] flex items-center gap-2 sm:right-4 sm:top-4">
      {paused && <span className="rounded-full bg-lacquer/85 px-3 py-1 font-display text-[14px] text-gofun">Paused</span>}
      <button
        className="relative flex h-12 items-center gap-2 rounded-full bg-lacquer px-4 font-bold text-gofun shadow-[0_4px_14px_rgb(30_20_10/0.35)]"
        onClick={() => {
          sfx.play('click');
          openDrawer(drawer ? null : 'army');
        }}
        aria-label={drawer ? 'Close menu' : 'Open menu'}
        aria-expanded={!!drawer}
        data-testid="menu"
      >
        {drawer ? <Icon.Close size={18} /> : <Icon.Menu size={20} />}
        <span className="text-[15px]">{drawer ? 'Close' : 'Menu'}</span>
        {badge && !drawer && <span className="absolute right-1 top-1 size-3 rounded-full bg-cinnabar ring-2 ring-lacquer" aria-label="New in the Chronicle" />}
      </button>
    </div>
  );
}

const LABEL = (s: number) => (s >= 1 ? 'All' : `${Math.round(s * 100)}%`);

export function StrengthControl({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const strength = useUi((s) => s.strength);
  const setStrength = useUi((s) => s.setStrength);
  const stepStrength = useUi((s) => s.stepStrength);
  return (
    <div
      className="leaf pointer-events-auto flex items-center gap-1 rounded-full p-1 shadow-[0_4px_14px_rgb(30_20_10/0.3)] ring-1 ring-leaf-deep/50"
      role="radiogroup"
      aria-label="Attack strength"
      onWheel={(e) => stepStrength(e.deltaY > 0 ? -1 : 1)}
      data-testid="strength"
    >
      <span className="hidden pl-3 pr-1 text-[12px] font-medium text-lacquer-soft sm:inline" title="Keys 1 to 4, or Shift and the mouse wheel">
        Send
      </span>
      {STRENGTHS.map((s, i) => (
        <button
          key={s}
          role="radio"
          aria-checked={strength === s}
          onClick={() => {
            sfx.play('click');
            setStrength(s);
          }}
          title={`Key ${i + 1}`}
          className={`min-h-11 min-w-12 rounded-full px-3 text-[15px] font-bold ${strength === s ? 'bg-lacquer text-gofun' : 'text-lacquer hover:bg-lacquer/10'}`}
        >
          {LABEL(s)}
        </button>
      ))}
      <span className="num pl-1 pr-3 text-[13px] text-lacquer-soft" aria-live="polite">
        {formatTroops(troopsToSend(game))}
      </span>
    </div>
  );
}

export function FrontChips({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const me = game.player!;
  const fronts = game.attacks.filter((a) => a.attacker === me.idx && a.state !== 'withdrawing');
  if (!fronts.length) return null;
  return (
    <ul className="pointer-events-auto flex flex-wrap justify-center gap-1.5" aria-label="Your attacks">
      {fronts.map((a) => {
        const color = a.target === 0 ? '#a89a76' : game.faction(a.target).def.color;
        const stretched = isOverextended(game, a);
        return (
          <li key={a.id}>
            <button
              className={`flex min-h-10 items-center gap-2 rounded-full bg-lacquer py-1 pl-2 pr-3 text-[13px] text-gofun shadow ${stretched ? 'ring-2 ring-cinnabar' : ''}`}
              onClick={() => {
                game.withdraw(me.idx, a.id);
                sfx.play('click');
              }}
              aria-label={`Stop attacking ${ownerName(game, a.target)}`}
              title="Stop this attack"
              data-testid="front-chip"
            >
              <span className="size-3 rounded-full ring-1 ring-gofun/60" style={{ background: color }} />
              <span className="font-bold">{ownerName(game, a.target)}</span>
              <span className="num opacity-80">{formatTroops(a.troops)}</span>
              {stretched && <span className="text-[11px] font-bold text-[#ffb4a0]">stretched</span>}
              <Icon.Close size={12} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function NoticeBar() {
  const notice = useUi((s) => s.notice);
  const modal = useUi((s) => s.modal);
  const dismiss = useUi((s) => s.dismissNotice);
  if (!notice || modal) return null;
  const tone = notice.tone === 'bad' ? 'bg-cinnabar' : notice.tone === 'good' ? 'bg-[#1d6b3a]' : 'bg-lacquer';
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[68px] z-20 flex justify-center px-3 sm:top-5" aria-live="polite">
      <div key={notice.id} className={`rise pointer-events-auto flex max-w-[480px] items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 text-[14px] text-gofun shadow-lg ${tone}`} data-testid="notice">
        <span>{notice.text}</span>
        {notice.action ? (
          <button
            className="rounded-full bg-gofun px-3 py-1 text-[13px] font-bold text-lacquer"
            onClick={() => {
              notice.action!.run();
              dismiss();
            }}
          >
            {notice.action.label}
          </button>
        ) : (
          <button className="grid size-7 place-items-center rounded-full opacity-75 hover:opacity-100" onClick={dismiss} aria-label="Dismiss">
            <Icon.Close size={12} />
          </button>
        )}
      </div>
    </div>
  );
}

export function HintBubble({ game }: { game: Game }) {
  const hint = useUi((s) => s.hint);
  const modal = useUi((s) => s.modal);
  const dismiss = useUi((s) => s.dismissHint);
  if (!hint || modal) return null;
  const strike = game.sc.core.strike;
  const text = {
    attack: coarse ? 'Tap the glowing land to attack' : 'Click the glowing land to attack',
    build: coarse ? 'Press and hold your land to build' : 'Right-click your land to build',
    strike: coarse
      ? `Press and hold enemy land near your ${strike.building.toLowerCase()} to ${strike.verb.toLowerCase()}`
      : `Right-click enemy land near your ${strike.building.toLowerCase()} to ${strike.verb.toLowerCase()}`,
  }[hint];
  return (
    <div className="rise pointer-events-auto flex items-center gap-2 rounded-full bg-lacquer py-1.5 pl-4 pr-1.5 text-[14px] font-medium text-gofun shadow-lg" role="status" data-testid="hint">
      {text}
      {hint !== 'attack' && (
        <button className="grid size-7 place-items-center rounded-full opacity-75 hover:opacity-100" onClick={dismiss} aria-label="Got it">
          <Icon.Close size={12} />
        </button>
      )}
    </div>
  );
}

export function HistoryCard({ game }: { game: Game }) {
  const id = useUi((s) => s.historyCard);
  const setCard = useUi((s) => s.setHistoryCard);
  const openModal = useUi((s) => s.openModal);
  const modal = useUi((s) => s.modal);
  const record = id === null || modal ? undefined : game.battles.find((b) => b.id === id);
  const def = record?.historical ? (game.history as History | null)?.battleDef(record.historical) : undefined;
  if (!record || !def) return null;
  return (
    <aside className="leaf rise pointer-events-auto absolute bottom-[132px] left-2 z-20 w-[min(300px,calc(100vw-16px))] rounded-2xl p-3 shadow-xl ring-1 ring-leaf-deep/50 sm:bottom-6 sm:left-4" data-testid="history-card">
      <p className="text-[12px] text-lacquer-soft">You just fought</p>
      <p className="font-display text-[18px] font-bold leading-tight">{def.name}</p>
      <div className="mt-2 flex gap-2">
        <button
          className="rounded-full bg-lacquer px-3 py-1.5 text-[13px] font-bold text-gofun"
          onClick={() => {
            setCard(null);
            openModal({ kind: 'history', battle: record.id });
          }}
        >
          What really happened
        </button>
        <button className="rounded-full px-3 py-1.5 text-[13px] font-bold ring-1 ring-lacquer/30" onClick={() => setCard(null)}>
          Later
        </button>
      </div>
    </aside>
  );
}

/** A small card by the cursor saying what a click on this land would do. */
export function HoverCard({ game }: { game: Game }) {
  const { cell, x, y } = useHover();
  const radial = useUi((s) => s.radial);
  useUi((s) => s.tick);
  if (coarse || cell < 0 || radial) return null;
  const owner = game.owner[cell];
  if (owner === NONE) return null;
  const me = game.player!;
  const own = owner === me.idx;
  const leader = owner > 0 && !own ? ((game.history as History | null)?.leaderName(game.faction(owner)) ?? '') : '';
  const front = own ? frontTaking(game, cell) : frontAgainst(game, owner);
  const blocked = own ? null : (game.politics?.attackBlocked(me.idx, owner) ?? null);
  const action = front
    ? 'Click to stop attacking'
    : own
      ? 'Right-click to build'
      : blocked
        ? blocked.split('. ')[0]
        : `Click to attack with ${formatTroops(troopsToSend(game))}`;
  return (
    <div className="pointer-events-none absolute z-10 rounded-lg bg-lacquer/90 px-2.5 py-1.5 text-[12px] leading-tight text-gofun shadow" style={{ left: x + 16, top: y + 14 }} data-testid="hover-card">
      <div className="font-bold">
        {own ? 'Your land' : ownerName(game, owner)}
        {leader && <span className="font-normal opacity-75">, {leader}</span>}
      </div>
      <div className="opacity-85">{action}</div>
    </div>
  );
}
