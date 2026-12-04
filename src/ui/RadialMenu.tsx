import { type ReactNode, useEffect, useRef, useState } from 'react';
import { sfx } from '../audio/sfx';
import type { Game } from '../engine/game';
import { useUi } from '../game/store';
import { type RadialOption, ownerName, radialOptions } from './commands';
import { fmt } from './format';
import { Icon } from './Icons';

const ICONS: Record<RadialOption['icon'], ReactNode> = {
  city: <Icon.Castle size={26} />,
  factory: <Icon.Market size={26} />,
  port: <Icon.Port size={26} />,
  battery: <Icon.Cannon size={26} />,
  strike: <Icon.Bomb size={26} />,
  stop: <Icon.Withdraw size={26} />,
  leader: <Icon.Seal size={26} />,
};

const RING = 74;
const BUTTON = 60;

/** Build or strike on the spot: one press opens it, one press picks. */
export function RadialMenu({ game }: { game: Game }) {
  const radial = useUi((s) => s.radial);
  const openRadial = useUi((s) => s.openRadial);
  useUi((s) => s.tick);
  const [focus, setFocus] = useState<string | null>(null);
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setFocus(null);
    first.current?.focus({ preventScroll: true });
  }, [radial]);

  if (!radial) return null;
  const options = radialOptions(game, radial.cell);
  if (!options.length) return null;
  const me = game.player!;
  const owner = game.owner[radial.cell];
  const own = owner === me.idx;
  const title = own ? 'Build here' : ownerName(game, owner);
  const shown = options.find((o) => o.id === focus);

  const margin = RING + BUTTON / 2 + 8;
  const x = Math.min(window.innerWidth - margin, Math.max(margin, radial.x));
  const y = Math.min(window.innerHeight - margin - 70, Math.max(margin, radial.y));
  const start = -Math.PI / 2 - ((options.length - 1) * 0.5 * Math.PI * 2) / Math.max(4, options.length);

  return (
    <div
      className="absolute inset-0 z-40"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) openRadial(null);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        openRadial(null);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') openRadial(null);
      }}
      data-testid="radial"
    >
      <div className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gofun ring-2 ring-lacquer" style={{ left: radial.x, top: radial.y }} />
      <div role="menu" aria-label={title}>
        {options.map((o, i) => {
          const angle = start + (i * Math.PI * 2) / Math.max(4, options.length);
          const bx = x + Math.cos(angle) * RING;
          const by = y + Math.sin(angle) * RING;
          const affordable = o.cost === undefined || me.gold >= o.cost;
          const off = !!o.disabled || !affordable;
          return (
            <button
              key={o.id}
              ref={i === 0 ? first : undefined}
              role="menuitem"
              aria-disabled={off}
              aria-label={`${o.label}${o.cost ? `, ${o.cost} gold` : ''}${o.disabled ? `. ${o.disabled}` : ''}`}
              className={`pop absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full shadow-[0_4px_14px_rgb(30_20_10/0.4)] ring-2 ${
                off ? 'bg-[#d9cfb5] text-lacquer/45 ring-lacquer/20' : 'leaf text-lacquer ring-lacquer hover:scale-110'
              } transition-transform`}
              style={{ left: bx, top: by, width: BUTTON, height: BUTTON, animationDelay: `${i * 30}ms` }}
              onPointerEnter={() => setFocus(o.id)}
              onFocus={() => setFocus(o.id)}
              onClick={() => {
                if (off) {
                  // On touch there is no hover, so the first tap on a greyed option explains it.
                  setFocus(o.id);
                  sfx.play('deny');
                  return;
                }
                o.run();
              }}
              data-testid={`radial-${o.id}`}
            >
              {ICONS[o.icon]}
              {o.cost ? <span className="num -mt-0.5 text-[11px] font-bold">{fmt(o.cost)}</span> : null}
            </button>
          );
        })}
      </div>
      <div
        className="pointer-events-none absolute w-[240px] -translate-x-1/2 rounded-xl bg-lacquer px-3 py-2 text-center text-[13px] leading-snug text-gofun shadow-lg"
        style={{ left: x, top: y + RING + BUTTON / 2 + 10 }}
        aria-live="polite"
      >
        <div className="font-display text-[15px] font-bold">{shown ? shown.label : title}</div>
        {shown ? (
          <>
            <div className="opacity-90">{shown.desc}</div>
            {shown.cost ? (
              <div className={`mt-0.5 font-bold ${me.gold < shown.cost ? 'text-[#ffb4a0]' : ''}`}>
                {fmt(shown.cost)} gold{me.gold < shown.cost ? ` (you have ${fmt(me.gold)})` : ''}
              </div>
            ) : null}
            {shown.disabled && <div className="mt-0.5 font-bold text-[#ffb4a0]">{shown.disabled}</div>}
          </>
        ) : (
          <div className="opacity-75">{own ? 'Pick a building' : 'Pick an action'}</div>
        )}
      </div>
    </div>
  );
}
