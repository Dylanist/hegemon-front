import type { Game } from '../engine/game';
import { quitToTitle } from '../game/runner';
import { Dialog } from './Dialog';
import { Seal } from './Seal';

export function OverModal({ game }: { game: Game }) {
  const over = game.over;
  const me = game.player!;
  if (!over) return null;
  const won = over.winner === me.idx;
  const winner = game.faction(over.winner);
  const title = won ? (over.reason === 'unified' ? 'The realm is yours' : 'You end the age as the greatest house') : over.reason === 'defeated' ? 'Your house has fallen' : 'The age ends';
  const ranking = [...game.factions].sort((a, b) => b.cells - a.cells).slice(0, 5);
  return (
    <Dialog open onClose={() => {}} title={title} testId="game-over">
      <div className="flex items-center gap-3">
        <Seal text={winner.def.kanji} color={winner.def.color} size={56} className="stamp" />
        <p className="text-[15px] leading-snug">
          {won
            ? over.reason === 'unified'
              ? `You hold ${Math.round(game.share(me) * 100)}% of the map by ${game.date.slice(0, 4)}.`
              : `By ${game.date.slice(0, 4)} no one had united the land, but the ${me.def.name} held the most of it.`
            : `The ${winner.def.name} ${over.reason === 'unified' ? 'united the land' : 'held the most land'} by ${game.date.slice(0, 4)}.`}
        </p>
      </div>
      <ol className="mt-4 flex flex-col gap-1">
        {ranking.map((f, i) => (
          <li key={f.idx} className="flex items-center gap-2 text-[14px]">
            <span className="num w-4 text-lacquer-soft">{i + 1}</span>
            <span className="size-3 rounded-sm" style={{ background: f.def.color }} />
            <span className="flex-1 font-medium">{f.def.name}</span>
            <span className="num">{Math.round(game.share(f) * 100)}%</span>
          </li>
        ))}
      </ol>
      <button className="mt-5 w-full rounded-full bg-lacquer py-2.5 font-display text-[17px] font-bold text-gofun" onClick={quitToTitle}>
        Choose another lord
      </button>
    </Dialog>
  );
}
