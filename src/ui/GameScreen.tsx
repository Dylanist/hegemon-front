import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';
import type { Game } from '../engine/game';
import type { GameRunner } from '../game/runner';
import { type Panel, useUi } from '../game/store';
import { BottomBand, TOOLS } from './BottomBand';
import { BuildPanel } from './BuildPanel';
import { ChroniclePanel } from './ChroniclePanel';
import { CouncilPanel } from './CouncilPanel';
import { DetailPanel } from './DetailPanel';
import { MapView } from './MapView';
import { CounterModal, HistoryModal, LeaderModal } from './HistoryViews';
import { HelpModal, HintCard, OverModal, Toasts } from './Overlays';
import { ReplayModal } from './ReplayModal';
import { SpiesPanel } from './SpiesPanel';
import { TopBand } from './TopBand';
import { UpgradesPanel } from './UpgradesPanel';

export const PANELS: Partial<Record<Exclude<Panel, null>, (game: Game) => ReactNode>> = {
  build: (game) => <BuildPanel game={game} />,
  upgrades: (game) => <UpgradesPanel game={game} />,
  chronicle: (game) => <ChroniclePanel game={game} />,
  council: (game) => <CouncilPanel game={game} />,
  spies: (game) => <SpiesPanel game={game} />,
};

export const MODALS: Record<string, (game: Game, modal: NonNullable<ReturnType<typeof useUi.getState>['modal']>) => ReactNode> = {
  replay: (game, m) => (m.kind === 'replay' ? <ReplayModal game={game} battle={m.battle} /> : null),
  over: (game) => <OverModal game={game} />,
  help: (game) => <HelpModal game={game} />,
  leader: (game, m) => (m.kind === 'leader' ? <LeaderModal game={game} factionId={m.faction} /> : null),
  history: (game, m) => (m.kind === 'history' ? <HistoryModal game={game} battle={m.battle} /> : null),
  counter: (game, m) => (m.kind === 'counter' ? <CounterModal game={game} counter={m.counter} /> : null),
};

export function GameScreen({ runner }: { runner: GameRunner }) {
  const panel = useUi((s) => s.panel);
  const modal = useUi((s) => s.modal);
  const paused = useUi((s) => s.paused);
  const game = runner.game;
  const panelView = panel ? PANELS[panel]?.(game) : null;

  return (
    <Tooltip.Provider>
      <main className="relative h-full overflow-hidden">
        <MapView runner={runner} />
        <TopBand game={game} />
        {panelView ?? <DetailPanel game={game} />}
        <Toasts />
        <HintCard />
        <BottomBand game={game} tools={TOOLS} />
        {paused && !modal && (
          <div className="pointer-events-none absolute inset-x-0 top-[74px] z-10 text-center sm:top-[92px]">
            <span className="rounded-full bg-lacquer/80 px-3 py-1 font-display text-[14px] text-gofun">Paused</span>
          </div>
        )}
        {modal && MODALS[modal.kind]?.(game, modal)}
      </main>
    </Tooltip.Provider>
  );
}
