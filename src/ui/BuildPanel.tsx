import type { ReactNode } from 'react';
import { BUILDINGS, type BuildingKind, type Game } from '../engine/game';
import { useUi } from '../game/store';
import { fmt } from './format';
import { Icon } from './Icons';
import { Sheet } from './Sheet';

const ICONS: Record<BuildingKind, ReactNode> = {
  city: <Icon.Castle size={26} />,
  market: <Icon.Market size={26} />,
  post: <Icon.Post size={26} />,
};

export function BuildPanel({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const selected = useUi((s) => s.selected);
  const close = () => useUi.getState().openPanel(null);
  const toast = useUi((s) => s.toast);
  const me = game.player!;
  const own = selected >= 0 && game.owner[selected] === me.idx;
  const province = own ? game.provinceAt(selected) : null;

  return (
    <Sheet title="Build" onClose={close} testId="build-panel">
      <p className="mb-3 text-[13px] leading-snug text-lacquer-soft">
        {own ? `Building in ${province?.name ?? 'your land'}.` : 'Tap a spot in your own land first, then choose what to build there.'}
      </p>
      <ul className="flex flex-col gap-2">
        {(Object.keys(BUILDINGS) as BuildingKind[]).map((kind) => {
          const b = BUILDINGS[kind];
          const cost = game.buildCost(me.idx, kind);
          const err = own ? game.canBuild(me.idx, kind, selected) : 'Choose your own land on the map.';
          return (
            <li key={kind}>
              <button
                className="flex w-full items-center gap-3 rounded-2xl bg-gofun/60 px-3 py-2.5 text-left ring-1 ring-lacquer/15 hover:bg-gofun disabled:opacity-60"
                disabled={!!err}
                onClick={() => {
                  const e = game.build(me.idx, kind, selected);
                  if (e) toast(e, 'bad');
                  else toast(`${b.name} built in ${province?.name ?? 'your land'}.`, 'good');
                }}
                title={err ?? undefined}
              >
                <span className="text-lacquer">{ICONS[kind]}</span>
                <span className="flex-1">
                  <span className="block font-display text-[16px] font-bold">{b.name}</span>
                  <span className="block text-[13px] leading-snug text-lacquer-soft">{b.desc}</span>
                  {err && own && <span className="block text-[12px] text-cinnabar">{err}</span>}
                </span>
                <span className="num flex items-center gap-1 text-[14px] font-bold">
                  <Icon.Gold size={16} />
                  {fmt(cost)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[12px] text-lacquer-soft">Each building of a kind costs more than the last. Posts are lost if captured; cities and markets change hands.</p>
    </Sheet>
  );
}
