import { useState } from 'react';
import type { Game } from '../engine/game';
import { SPY_MISSIONS, type SpyMission } from '../engine/politics';
import { useUi } from '../game/store';
import { politicsOf } from './CouncilPanel';
import { fmt, pct } from './format';
import { Icon } from './Icons';
import { Sheet } from './Sheet';
import { Seal } from './Seal';

export function SpiesPanel({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const close = () => useUi.getState().openPanel(null);
  const toast = useUi((s) => s.toast);
  const p = politicsOf(game);
  const me = game.player!;
  const rank = (idx: number) => (p?.atWar(me.idx, idx) ? 2 : 0) + (game.adjacency.has(me.idx * 256 + idx) ? 1 : 0) - (p?.isAllied(me.idx, idx) ? 4 : 0);
  const rivals = game.factions.filter((f) => f.alive && f !== me).sort((a, b) => rank(b.idx) - rank(a.idx));
  const [target, setTarget] = useState(rivals[0]?.idx ?? -1);
  if (!p || target < 0) return null;
  const t = game.faction(target);
  const chance = p.spyChance(me.idx, target);
  return (
    <Sheet title="Spies" onClose={close} testId="spies">
      <p className="mb-3 text-[13px] leading-snug text-lacquer-soft">
        Agents cost gold and may be caught. A caught spy costs you trust and angers their target.
      </p>
      <div className="mb-3 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Target house">
        {rivals.map((f) => (
          <button
            key={f.idx}
            role="radio"
            aria-checked={f.idx === target}
            onClick={() => setTarget(f.idx)}
            className={`flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-[12px] font-bold ${f.idx === target ? 'bg-lacquer text-gofun' : 'ring-1 ring-lacquer/25'}`}
          >
            <Seal text={f.def.kanji} color={f.def.color} size={22} />
            {f.def.name}
          </button>
        ))}
      </div>
      <p className="mb-2 text-[13px]">
        Odds of success against the {t.def.name}: <b className="num">{pct(chance)}</b>
        {p.isRevealed(me.idx, target) && <span className="text-malachite"> (their army is already counted)</span>}
      </p>
      <ul className="flex flex-col gap-1.5">
        {(Object.keys(SPY_MISSIONS) as SpyMission[]).map((m) => {
          const def = SPY_MISSIONS[m];
          return (
            <li key={m} className="flex items-center gap-3 rounded-2xl bg-gofun/60 px-3 py-2.5 ring-1 ring-lacquer/15">
              <Icon.Spy size={22} />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[15px] font-bold">{def.name}</span>
                <span className="block text-[12px] leading-snug text-lacquer-soft">{def.desc}</span>
              </span>
              <button
                className="flex shrink-0 items-center gap-1 rounded-full bg-lacquer px-3 py-1.5 text-[12px] font-bold text-gofun disabled:bg-lacquer/30"
                disabled={me.gold < def.cost}
                onClick={() => {
                  const r = p.spy(me.idx, target, m);
                  if (typeof r === 'string') toast(r, 'bad');
                }}
              >
                <Icon.Gold size={13} />
                <span className="num">{fmt(def.cost)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
