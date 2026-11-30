import * as Slider from '@radix-ui/react-slider';
import type { ReactNode } from 'react';
import { sfx } from '../audio/sfx';
import type { Game } from '../engine/game';
import { type Panel, useUi } from '../game/store';
import { attackTroops, contextAction } from './actions';
import { fmt } from './format';
import { Icon } from './Icons';

export interface Tool {
  id: Exclude<Panel, null>;
  label: string;
  icon: ReactNode;
}

export const TOOLS: Tool[] = [
  { id: 'build', label: 'Build', icon: <Icon.Castle size={20} /> },
  { id: 'upgrades', label: 'Upgrades', icon: <Icon.Fan size={20} /> },
  { id: 'council', label: 'Council', icon: <Icon.Seal size={20} /> },
  { id: 'spies', label: 'Spies', icon: <Icon.Spy size={20} /> },
  { id: 'chronicle', label: 'Chronicle', icon: <Icon.Scroll size={20} /> },
];

export function BottomBand({ game, tools = TOOLS }: { game: Game; tools?: Tool[] }) {
  useUi((s) => s.tick);
  useUi((s) => s.selected);
  useUi((s) => s.selectedFront);
  const ratio = useUi((s) => s.ratio);
  const setRatio = useUi((s) => s.setRatio);
  const panel = useUi((s) => s.panel);
  const openPanel = useUi((s) => s.openPanel);
  const action = contextAction(game);
  const troops = attackTroops(game, ratio);
  const tone =
    action.kind === 'withdraw' ? 'bg-lacquer-soft' : action.kind === 'attack' ? 'bg-cinnabar' : action.kind === 'build' ? 'bg-lacquer' : 'bg-lacquer/40';

  return (
    <footer className="pointer-events-none absolute inset-x-2 bottom-2 z-20 sm:inset-x-4 sm:bottom-3">
      <div className="leaf cloud-bottom pointer-events-auto flex flex-col gap-2 rounded-[28px] px-4 py-2.5 sm:flex-row sm:items-center sm:gap-5 sm:rounded-full sm:px-6">
        <div className="flex items-center gap-3 sm:w-64">
          <label className="shrink-0 text-[13px] leading-tight" htmlFor="ratio">
            Send <span className="num font-bold">{Math.round(ratio * 100)}%</span>
            <span className="num block text-[12px] text-lacquer-soft">{fmt(troops)} troops</span>
          </label>
          <Slider.Root
            id="ratio"
            className="relative flex h-6 flex-1 touch-none items-center"
            min={5}
            max={100}
            step={5}
            value={[Math.round(ratio * 100)]}
            onValueChange={([v]) => setRatio(v / 100)}
            aria-label="Share of troops to send"
          >
            <Slider.Track className="ratio-track">
              <Slider.Range className="ratio-range" />
            </Slider.Track>
            <Slider.Thumb className="ratio-thumb" aria-label="Share of troops to send" />
          </Slider.Root>
        </div>

        <button
          className={`flex min-h-12 flex-1 flex-col items-center justify-center rounded-full px-5 py-1.5 text-gofun transition-transform active:scale-[0.98] disabled:cursor-default ${tone}`}
          disabled={!action.enabled}
          onClick={() => {
            sfx.unlock();
            action.run();
          }}
          data-testid="primary-action"
        >
          <span className="flex items-center gap-2 font-display text-[17px] font-bold leading-tight">
            {action.kind === 'attack' && <Icon.Spear size={18} />}
            {action.kind === 'withdraw' && <Icon.Withdraw size={18} />}
            {action.kind === 'build' && <Icon.Castle size={18} />}
            {action.label}
          </span>
          <span className="text-[12px] leading-tight opacity-85">{action.detail}</span>
        </button>

        <nav className="flex items-center justify-around gap-1 sm:justify-end" aria-label="Tools">
          {tools.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                sfx.play('click');
                openPanel(t.id);
              }}
              className={`flex min-w-12 flex-col items-center rounded-2xl px-2 py-1 text-[11px] font-medium ${
                panel === t.id ? 'bg-lacquer text-gofun' : 'text-lacquer hover:bg-lacquer/10'
              }`}
              aria-pressed={panel === t.id}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>
      </div>
    </footer>
  );
}
