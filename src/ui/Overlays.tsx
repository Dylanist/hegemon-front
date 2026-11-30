import type { Game } from '../engine/game';
import { quitToTitle } from '../game/runner';
import { useUi } from '../game/store';
import { Dialog } from './Dialog';
import { Icon } from './Icons';
import { Seal } from './Seal';

export function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const drop = useUi((s) => s.dropToast);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[70px] z-30 flex flex-col items-center gap-1.5 px-3 sm:top-[84px]" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`rise pointer-events-auto flex max-w-[560px] items-center gap-3 rounded-full py-1.5 pl-4 pr-1.5 text-[13px] leading-snug shadow-lg ${
            t.tone === 'bad' ? 'bg-cinnabar text-gofun' : t.tone === 'good' ? 'bg-malachite text-gofun' : 'bg-lacquer text-gofun'
          }`}
        >
          <span className="flex-1">{t.text}</span>
          {t.action ? (
            <button
              className="shrink-0 rounded-full bg-gofun px-3 py-1 text-[12px] font-bold text-lacquer"
              onClick={() => {
                t.action!.run();
                drop(t.id);
              }}
            >
              {t.action.label}
            </button>
          ) : (
            <button className="grid size-7 shrink-0 place-items-center rounded-full opacity-70 hover:opacity-100" onClick={() => drop(t.id)} aria-label="Dismiss">
              <Icon.Close size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function HintCard() {
  const hint = useUi((s) => s.hint);
  const dismiss = useUi((s) => s.dismissHint);
  if (!hint) return null;
  return (
    <div
      className="rise pointer-events-auto absolute left-2 z-30 w-[min(360px,calc(100vw-16px))] rounded-2xl bg-lacquer p-4 text-gofun shadow-xl sm:left-4 bottom-[178px] sm:bottom-[120px]"
      role="status"
      data-testid="hint"
    >
      <h3 className="font-display text-[17px] font-bold">{hint.title}</h3>
      <p className="mt-1 text-[14px] leading-snug opacity-90">{hint.text}</p>
      <button className="mt-3 rounded-full bg-leaf-pale px-4 py-1.5 text-[13px] font-bold text-lacquer" onClick={dismiss}>
        Got it
      </button>
    </div>
  );
}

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

export function HelpModal({ game }: { game: Game }) {
  const close = () => useUi.getState().openModal(null);
  const resetHints = useUi((s) => s.resetHints);
  return (
    <Dialog open onClose={close} title="How to play" testId="help">
      <div className="flex flex-col gap-3 text-[14px] leading-relaxed">
        <p>
          <b>Attack.</b> Tap land next to yours and press the red button. The slider sets how much of your army goes. The side with more troops at the border wins
          ground; forests, rivers and mountains favour the defender, and so do posts.
        </p>
        <p>
          <b>Overextension.</b> New ground is held by part of the front until it settles (stippled cells). When most of a front is holding ground, its banner turns red: it
          is overextended, and anyone who strikes that ground pays far less.
        </p>
        <p>
          <b>Withdraw.</b> Tap your banner and withdraw to bring most of the troops home. You give up every cell that has not settled.
        </p>
        <p>
          <b>Grow.</b> Troops grow faster when you are below your cap. Cities raise the cap, markets earn gold, and coast makes {game.sc.core.tradeGood.name.toLowerCase()}. Without{' '}
          {game.sc.core.tradeGood.name.toLowerCase()} your troops grow about a third more slowly.
        </p>
        <p>
          <b>Win.</b> Hold {Math.round(game.sc.core.victoryShare * 100)}% of the land, or hold the most when the scenario ends in {game.sc.core.end.slice(0, 4)}.
        </p>
        <p className="text-[13px] text-lacquer-soft">Keys: Space pauses, 1–3 set speed, A attacks the selected region, Esc closes panels.</p>
        <button className="self-start rounded-full px-3 py-1 text-[13px] font-medium ring-1 ring-lacquer/40" onClick={resetHints}>
          Show first-time tips again
        </button>
        <button className="self-start rounded-full px-3 py-1 text-[13px] font-medium ring-1 ring-lacquer/40" onClick={quitToTitle}>
          Leave this game
        </button>
      </div>
    </Dialog>
  );
}
