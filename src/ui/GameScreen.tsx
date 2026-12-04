import * as Tooltip from '@radix-ui/react-tooltip';
import type { ReactNode } from 'react';
import type { Game } from '../engine/game';
import type { GameRunner } from '../game/runner';
import { type Modal, useUi } from '../game/store';
import { Drawer } from './Drawer';
import { CounterModal, HistoryModal, LeaderModal } from './HistoryViews';
import { FrontChips, HintBubble, HistoryCard, HoverCard, MenuButton, NoticeBar, ResourcePlaque, StrengthControl } from './Hud';
import { MapView } from './MapView';
import { OverModal } from './Overlays';
import { RadialMenu } from './RadialMenu';
import { ReplayModal } from './ReplayModal';

function modalView(game: Game, m: NonNullable<Modal>): ReactNode {
  switch (m.kind) {
    case 'replay':
      return <ReplayModal game={game} battle={m.battle} />;
    case 'history':
      return <HistoryModal game={game} battle={m.battle} />;
    case 'leader':
      return <LeaderModal game={game} factionId={m.faction} />;
    case 'counter':
      return <CounterModal game={game} counter={m.counter} />;
    case 'over':
      return <OverModal game={game} />;
  }
}

/** The map fills the screen; troops, gold and the strength control are all that sit on it. */
export function GameScreen({ runner }: { runner: GameRunner }) {
  const modal = useUi((s) => s.modal);
  const game = runner.game;
  return (
    <Tooltip.Provider>
      <main className="relative h-full overflow-hidden">
        <MapView runner={runner} />
        <HoverCard game={game} />
        <ResourcePlaque game={game} />
        <MenuButton />
        <NoticeBar />
        <HistoryCard game={game} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-2 pb-[max(12px,env(safe-area-inset-bottom))]">
          <HintBubble game={game} />
          <FrontChips game={game} />
          <StrengthControl game={game} />
        </div>
        <Drawer game={game} />
        <RadialMenu game={game} />
        {modal && modalView(game, modal)}
      </main>
    </Tooltip.Provider>
  );
}
