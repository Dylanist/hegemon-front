import type { ReactNode } from 'react';
import { formatDate } from '../engine/calendar';
import type { Game } from '../engine/game';
import type { History } from '../engine/history';
import type { LeaderDef } from '../engine/scenario';
import { useUi } from '../game/store';
import { Dialog } from './Dialog';
import { longDate } from './format';
import { BattleFacts, ReplayCanvas } from './ReplayModal';
import { Seal } from './Seal';

function history(game: Game): History | null {
  return (game.history as History | null) ?? null;
}

const year = (d?: string) => (d ? d.slice(0, 4) : '?');

export function Sources({ game, ids }: { game: Game; ids: string[] }) {
  return (
    <p className="mt-3 text-[12px] leading-snug text-lacquer-soft">
      Sources:{' '}
      {ids.map((id, i) => {
        const s = game.sc.sources[id];
        if (!s) return null;
        return (
          <span key={id}>
            {i > 0 && '; '}
            {s.url ? (
              <a className="underline decoration-lacquer/40 underline-offset-2 hover:text-lacquer" href={s.url} target="_blank" rel="noreferrer">
                {s.title}
              </a>
            ) : (
              s.title
            )}
          </span>
        );
      })}
    </p>
  );
}

function H3({ children }: { children: ReactNode }) {
  return <h3 className="mt-4 font-display text-[16px] font-bold">{children}</h3>;
}

export function LeaderModal({ game, factionId }: { game: Game; factionId: string }) {
  const h = history(game);
  const f = game.factionById(factionId);
  const pick = useUi((s) => s.leaderPick);
  const setPick = useUi((s) => s.setLeaderPick);
  const close = () => useUi.getState().openModal(null);
  if (!h || !f) return null;
  const line = f.def.leaders.map((id) => h.leaderById(id)).filter((l): l is LeaderDef => !!l);
  if (line.length === 0)
    return (
      <Dialog open onClose={close} title={`The ${f.def.name}`} testId="leader-card">
        <div className="flex items-start gap-3">
          <Seal text={f.def.kanji} color={f.def.color} size={52} />
          <p className="text-[15px] leading-relaxed">{f.def.blurb}</p>
        </div>
        <p className="mt-3 text-[14px] leading-snug">
          This scenario has no verified leader data for the {f.def.name}, so they are led by their council of elders and fight cautiously.
        </p>
        <p className="mt-2 text-[13px] leading-snug text-lacquer-soft">{f.def.troops.note}</p>
      </Dialog>
    );
  const current = h.leaderOf(f);
  const shown = line.find((l) => l.id === pick) ?? current ?? line[line.length - 1];
  const fate = h.fates.find((x) => x.leader === shown.id);
  const counters = game.sc.history.counters.filter((c) => c.against.includes(shown.strategy));
  const isCurrent = current?.id === shown.id;
  const position = f.def.leaders.indexOf(shown.id);

  return (
    <Dialog open onClose={close} title={shown.name} testId="leader-card">
      <div className="flex items-start gap-3">
        <Seal text={f.def.kanji} color={f.def.color} size={52} />
        <div className="leading-snug">
          <p className="num text-[14px] font-medium">
            {year(shown.born)}–{year(shown.died)}, {f.def.name}
          </p>
          {shown.nameAtStart && <p className="text-[13px] text-lacquer-soft">In 1560 known as {shown.nameAtStart}</p>}
          <p className="text-[13px] text-lacquer-soft">
            {fate
              ? `Died ${longDate(fate.date)}${fate.alternate && shown.died ? ` (in history, ${formatDate(shown.died)})` : ''}.`
              : isCurrent
                ? `Leads the ${f.def.name} now.`
                : position > f.leaderIndex
                  ? 'Heir.'
                  : 'Former leader.'}
          </p>
        </div>
      </div>
      <p className="mt-3 font-display text-[16px] leading-relaxed">{shown.story}</p>
      <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
        <div>
          <H3>Strengths</H3>
          <ul className="mt-1 list-disc pl-5 text-[14px] leading-snug">
            {shown.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div>
          <H3>Weakness</H3>
          <p className="mt-1 text-[14px] leading-snug">{shown.weakness}</p>
        </div>
      </div>
      <H3>How they fight</H3>
      <p className="mt-1 text-[14px] leading-snug">{shown.strategyNote}</p>
      {counters.length > 0 && (
        <>
          <H3>How history beat them</H3>
          {counters.map((c) => (
            <p key={c.id} className="mt-1 text-[14px] leading-snug">
              <b>{c.name}.</b> {c.explanation}
            </p>
          ))}
        </>
      )}
      <H3>Fate</H3>
      <p className="mt-1 text-[14px] leading-snug">{shown.deathNote}</p>
      {line.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Line of succession">
          {line.map((l) => (
            <button
              key={l.id}
              onClick={() => setPick(l.id)}
              className={`rounded-full px-3 py-1 text-[13px] font-medium ${l.id === shown.id ? 'bg-lacquer text-gofun' : 'ring-1 ring-lacquer/30'}`}
            >
              {l.name}
            </button>
          ))}
        </div>
      )}
      <Sources game={game} ids={shown.sources} />
    </Dialog>
  );
}

export function HistoryModal({ game, battle }: { game: Game; battle: number }) {
  const h = history(game);
  const close = () => useUi.getState().openModal(null);
  const record = game.battles.find((b) => b.id === battle);
  const def = record?.historical ? h?.battleDef(record.historical) : undefined;
  if (!record || !def) return null;
  const winnerIdx = record.outcome === 'won' ? record.attacker : record.outcome === 'stalemate' ? -1 : record.target;
  const yourWinner = winnerIdx < 0 ? 'inconclusive' : game.faction(winnerIdx).def.id;
  const realName = def.realWinner === 'inconclusive' ? 'Neither side' : (game.factionById(def.realWinner)?.def.name ?? def.realWinner);
  const same = yourWinner === def.realWinner;
  return (
    <Dialog open onClose={close} title={def.name} kanji={def.kanji} wide testId="history-panel">
      <p className="mb-3 font-display text-[17px] font-bold">{same ? 'History repeated itself.' : 'History took another turn.'}</p>
      <div className="grid gap-5 md:grid-cols-2">
        <section className="order-2 md:order-1">
          <h3 className="font-display text-[16px] font-bold">Your battle</h3>
          <div className="mt-2">
            <ReplayCanvas game={game} record={record} />
          </div>
          <BattleFacts game={game} record={record} />
        </section>
        <section className="order-1 md:order-2">
          <h3 className="font-display text-[16px] font-bold">What really happened, {formatDate(def.date)}</h3>
          <p className="mt-2 text-[14px] leading-relaxed">{def.realOutcome}</p>
          <p className="mt-2 text-[14px] leading-relaxed">
            <b>Winner:</b> {realName}.
          </p>
          <p className="mt-2 text-[14px] leading-relaxed">
            <b>Why:</b> {def.why}
          </p>
          <p className="mt-2 text-[14px] leading-relaxed">
            <b>Strengths:</b> {def.strengths}
          </p>
          <p className="mt-2 border-l-2 border-lacquer/30 pl-3 text-[13px] leading-snug text-lacquer-soft">
            <b>Debated:</b> {def.debate}
          </p>
          <Sources game={game} ids={def.sources} />
        </section>
      </div>
    </Dialog>
  );
}

export function CounterModal({ game, counter }: { game: Game; counter: string }) {
  const c = history(game)?.counterDef(counter);
  const close = () => useUi.getState().openModal(null);
  if (!c) return null;
  return (
    <Dialog open onClose={close} title={c.name} testId="counter-panel">
      <p className="text-[15px] leading-relaxed">{c.explanation}</p>
      <h3 className="mt-4 font-display text-[16px] font-bold">Why it worked in history</h3>
      <p className="mt-1 text-[14px] leading-relaxed">{c.history}</p>
      <Sources game={game} ids={c.sources} />
    </Dialog>
  );
}

const AXIS_START = 1555;
const AXIS_END = 1595;

/** Timeline tab: today, the lifespan of every leader, and the real events. */
export function Timeline({ game }: { game: Game }) {
  const h = history(game);
  const openModal = useUi((s) => s.openModal);
  if (!h) return null;
  const nowYear = Number(game.date.slice(0, 4)) + (Number(game.date.slice(5, 7)) - 1) / 12;
  const pct = (y: number) => ((Math.min(AXIS_END, Math.max(AXIS_START, y)) - AXIS_START) / (AXIS_END - AXIS_START)) * 100;
  return (
    <div data-testid="timeline">
      <p className="font-display text-[15px] font-bold">Now: {longDate(game.date)}</p>
      <h3 className="mt-3 text-[13px] font-bold text-lacquer-soft">Leaders</h3>
      <ul className="mt-1 flex flex-col">
        {game.factions.flatMap((f) =>
          f.def.leaders
            .map((id) => h.leaderById(id))
            .filter((l): l is LeaderDef => !!l)
            .map((l) => {
              const born = Number(year(l.born));
              const died = Number(year(l.died));
              const fate = h.fates.find((x) => x.leader === l.id);
              const end = fate ? Number(fate.date.slice(0, 4)) : died;
              const left = pct(born);
              return (
                <li key={l.id}>
                  <button
                    className="grid w-full grid-cols-[minmax(0,44%)_1fr] items-center gap-2 rounded py-0.5 text-left hover:bg-lacquer/5"
                    onClick={() => openModal({ kind: 'leader', faction: f.def.id })}
                    aria-label={`${l.name}, ${born} to ${died}`}
                  >
                    <span className="truncate text-[12px] font-medium">{l.name}</span>
                    <span className="relative block h-4">
                      <span className="absolute inset-y-0 w-px bg-cinnabar" style={{ left: `${pct(nowYear)}%` }} aria-hidden="true" />
                      <span className="absolute inset-y-0.5 rounded-sm opacity-80" style={{ left: `${left}%`, width: `${Math.max(1, pct(end) - left)}%`, background: f.def.color }} />
                    </span>
                  </button>
                </li>
              );
            }),
        )}
      </ul>
      <div className="num mt-1 grid grid-cols-[minmax(0,44%)_1fr] gap-2 text-[11px] text-lacquer-soft">
        <span />
        <span className="flex justify-between">
          <span>{AXIS_START}</span>
          <span>1575</span>
          <span>{AXIS_END}</span>
        </span>
      </div>
      <p className="mt-1 text-[12px] text-lacquer-soft">Bars run from birth to death; the red line is today.</p>
      <h3 className="mt-4 text-[13px] font-bold text-lacquer-soft">What happened in history</h3>
      <ol className="mt-1 flex flex-col gap-1.5">
        {game.sc.history.events.map((e) => {
          const past = h.hasHappened(e.id);
          return (
            <li key={e.id} className={`rounded-xl px-3 py-2 ring-1 ring-lacquer/15 ${past ? 'bg-gofun/30 text-lacquer-soft' : 'bg-gofun/70'}`}>
              <span className="num block text-[12px]">{formatDate(e.date)}</span>
              <span className="block font-display text-[15px] font-bold leading-tight">{e.title}</span>
              <span className="block text-[13px] leading-snug">{e.text}</span>
              {e.disputed && <span className="mt-1 block text-[12px] italic leading-snug">Disputed: {e.disputed}</span>}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-[12px] leading-snug text-lacquer-soft">{game.sc.core.calendarNote}</p>
    </div>
  );
}

export function LeaderList({ game }: { game: Game }) {
  const h = history(game);
  const openModal = useUi((s) => s.openModal);
  if (!h) return null;
  return (
    <ul className="flex flex-col gap-1.5">
      {game.factions.map((f) => (
        <li key={f.idx}>
          <button
            className="flex w-full items-center gap-3 rounded-xl bg-gofun/50 px-3 py-2 text-left ring-1 ring-lacquer/15 hover:bg-gofun"
            onClick={() => openModal({ kind: 'leader', faction: f.def.id })}
          >
            <Seal text={f.def.kanji} color={f.def.color} size={30} />
            <span className="flex-1 leading-tight">
              <span className="block font-display text-[15px] font-bold">{h.leaderName(f)}</span>
              <span className="block text-[12px] text-lacquer-soft">
                {f.def.name}
                {f.alive ? `, ${Math.round(game.share(f) * 100)}% of the land` : ', destroyed'}
              </span>
            </span>
          </button>
        </li>
      ))}
      <li>
        <p className="mt-2 text-[12px] leading-snug text-lacquer-soft">{game.sc.core.estimatesNote}</p>
      </li>
    </ul>
  );
}
