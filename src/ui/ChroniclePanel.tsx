import * as Tabs from '@radix-ui/react-tabs';
import type { ReactNode } from 'react';
import type { Game } from '../engine/game';
import { useUi } from '../game/store';
import { longDate } from './format';
import { LeaderList, Timeline } from './HistoryViews';
import { Sheet } from './Sheet';

export interface ChronicleTab {
  id: string;
  label: string;
  render: (game: Game) => ReactNode;
}

export const CHRONICLE_TABS: ChronicleTab[] = [
  { id: 'timeline', label: 'Timeline', render: (game) => <Timeline game={game} /> },
  { id: 'battles', label: 'Battles', render: (game) => <BattleList game={game} /> },
  { id: 'leaders', label: 'Leaders', render: (game) => <LeaderList game={game} /> },
];

export function ChroniclePanel({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const close = () => useUi.getState().openPanel(null);
  const tabs = CHRONICLE_TABS;
  return (
    <Sheet title="Chronicle" onClose={close} testId="chronicle">
      <Tabs.Root defaultValue={tabs[0].id}>
        {tabs.length > 1 && (
          <Tabs.List className="mb-3 flex gap-1 rounded-full bg-lacquer/10 p-1" aria-label="Chronicle sections">
            {tabs.map((t) => (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                className="flex-1 rounded-full px-2 py-1.5 text-[13px] font-bold text-lacquer-soft data-[state=active]:bg-lacquer data-[state=active]:text-gofun"
              >
                {t.label}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        )}
        {tabs.map((t) => (
          <Tabs.Content key={t.id} value={t.id} className="outline-none">
            {t.render(game)}
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </Sheet>
  );
}

function BattleList({ game }: { game: Game }) {
  const openModal = useUi((s) => s.openModal);
  const me = game.player?.idx ?? -1;
  const battles = [...game.battles].reverse();
  if (battles.length === 0)
    return <p className="text-[14px] leading-snug text-lacquer-soft">No major battles yet. Fronts that take or cost a lot of ground are recorded here and can be replayed.</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {battles.map((b) => {
        const involved = b.attacker === me || b.target === me;
        return (
          <li key={b.id}>
            <button
              className={`w-full rounded-xl px-3 py-2 text-left ring-1 ring-lacquer/15 hover:bg-gofun ${involved ? 'bg-gofun/70' : 'bg-gofun/30'}`}
              onClick={() => openModal(b.historical ? { kind: 'history', battle: b.id } : { kind: 'replay', battle: b.id })}
            >
              <span className="block font-display text-[15px] font-bold leading-tight">{b.name}</span>
              <span className="num block text-[12px] text-lacquer-soft">
                {longDate(b.startDate)}, {b.attacker ? game.faction(b.attacker).def.name : 'Local lords'} against{' '}
                {b.target ? game.faction(b.target).def.name : 'local lords'}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
