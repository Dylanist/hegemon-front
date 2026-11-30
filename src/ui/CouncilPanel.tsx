import * as Tabs from '@radix-ui/react-tabs';
import { useState } from 'react';
import { sfx } from '../audio/sfx';
import type { FactionState, Game } from '../engine/game';
import { type OfferKind, type Politics, RAID_TROOPS, TERMS, type TradeRoute, type Treaty } from '../engine/politics';
import { useUi } from '../game/store';
import { fmt, monthYear } from './format';
import { Sheet } from './Sheet';
import { Seal } from './Seal';

const OFFERS: OfferKind[] = ['alliance', 'pact', 'ceasefire', 'tribute'];

export function politicsOf(game: Game): Politics | null {
  return (game.politics as Politics | null) ?? null;
}

export function reputationWord(r: number): string {
  if (r >= 75) return 'Honourable';
  if (r >= 55) return 'Trusted';
  if (r >= 35) return 'Doubted';
  return 'Faithless';
}

export function relationLabel(game: Game, me: number, other: number): { text: string; tone: 'ally' | 'peace' | 'war' | 'neutral' } {
  const p = politicsOf(game);
  if (!p) return { text: 'No agreement', tone: 'neutral' };
  const t = p.treatyBetween(me, other);
  if (t) {
    const until = t.until >= 0 ? ` until ${monthYear(game.calendar.isoAt(t.until))}` : '';
    if (t.kind === 'alliance') return { text: 'Allied', tone: 'ally' };
    if (t.kind === 'vassal') return { text: t.a === me ? 'Your overlord' : 'Your vassal', tone: 'ally' };
    if (t.kind === 'tribute') return { text: `${t.payer === me ? 'You pay tribute' : 'Pays you tribute'}${until}`, tone: 'peace' };
    return { text: `${TERMS[t.kind].name}${until}`, tone: 'peace' };
  }
  if (p.atWar(me, other)) return { text: 'At war', tone: 'war' };
  return { text: 'No agreement', tone: 'neutral' };
}

const TONE: Record<string, string> = {
  ally: 'bg-malachite text-gofun',
  peace: 'bg-azurite text-gofun',
  war: 'bg-cinnabar text-gofun',
  neutral: 'ring-1 ring-lacquer/30',
};

export function CouncilPanel({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const close = () => useUi.getState().openPanel(null);
  const p = politicsOf(game);
  const me = game.player!;
  if (!p) return null;
  const rep = p.reputation[me.idx - 1];
  return (
    <Sheet title="Council" onClose={close} testId="council">
      <p className="mb-3 text-[13px] leading-snug">
        Your word: <b>{reputationWord(rep)}</b> <span className="num text-lacquer-soft">({Math.round(rep)} of 100)</span>. Breaking agreements, raiding and being caught
        spying cost you trust; other houses accept less from a faithless lord.
      </p>
      <Proposals p={p} />
      <Tabs.Root defaultValue="houses">
        <Tabs.List className="mb-3 flex gap-1 rounded-full bg-lacquer/10 p-1" aria-label="Council sections">
          {[
            ['houses', 'Houses'],
            ['trade', 'Trade'],
          ].map(([id, label]) => (
            <Tabs.Trigger
              key={id}
              value={id}
              className="flex-1 rounded-full px-2 py-1.5 text-[13px] font-bold text-lacquer-soft data-[state=active]:bg-lacquer data-[state=active]:text-gofun"
            >
              {label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="houses" className="outline-none">
          <Houses game={game} p={p} />
        </Tabs.Content>
        <Tabs.Content value="trade" className="outline-none">
          <Trade game={game} p={p} />
        </Tabs.Content>
      </Tabs.Root>
    </Sheet>
  );
}

function Proposals({ p }: { p: Politics }) {
  const toast = useUi((s) => s.toast);
  if (p.proposals.length === 0) return null;
  return (
    <ul className="mb-3 flex flex-col gap-1.5">
      {p.proposals.map((o) => (
        <li key={o.id} className="rounded-2xl bg-lacquer px-3 py-2.5 text-gofun">
          <p className="text-[13px] leading-snug">{o.reason}</p>
          <p className="mt-0.5 text-[12px] opacity-80">{TERMS[o.kind].desc}</p>
          <div className="mt-2 flex gap-2">
            <button
              className="rounded-full bg-leaf-pale px-3 py-1 text-[13px] font-bold text-lacquer"
              onClick={() => {
                const err = p.acceptProposal(o.id);
                if (err) toast(err, 'bad');
                else sfx.play('stamp');
              }}
            >
              Accept
            </button>
            <button className="rounded-full px-3 py-1 text-[13px] font-bold ring-1 ring-gofun/40" onClick={() => p.declineProposal(o.id)}>
              Decline
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Houses({ game, p }: { game: Game; p: Politics }) {
  const me = game.player!;
  const [open, setOpen] = useState<number | null>(null);
  const others = game.factions
    .filter((f) => f.alive && f !== me)
    .sort((a, b) => Number(game.adjacency.has(me.idx * 256 + b.idx)) - Number(game.adjacency.has(me.idx * 256 + a.idx)) || b.cells - a.cells);
  return (
    <ul className="flex flex-col gap-1.5">
      {others.map((f) => {
        const rel = relationLabel(game, me.idx, f.idx);
        const neighbour = game.adjacency.has(me.idx * 256 + f.idx);
        return (
          <li key={f.idx} className="rounded-2xl bg-gofun/50 ring-1 ring-lacquer/15">
            <button className="flex w-full items-center gap-3 px-3 py-2 text-left" onClick={() => setOpen(open === f.idx ? null : f.idx)} aria-expanded={open === f.idx}>
              <Seal text={f.def.kanji} color={f.def.color} size={30} />
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block font-display text-[15px] font-bold">{f.def.name}</span>
                <span className="block truncate text-[12px] text-lacquer-soft">
                  {game.history?.leaderName?.(f) ?? ''}
                  {neighbour ? ', borders you' : ''}
                </span>
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[rel.tone]}`}>{rel.text}</span>
            </button>
            {open === f.idx && <HouseActions game={game} p={p} other={f} />}
          </li>
        );
      })}
    </ul>
  );
}

function HouseActions({ game, p, other }: { game: Game; p: Politics; other: FactionState }) {
  const me = game.player!;
  const toast = useUi((s) => s.toast);
  const treaty: Treaty | undefined = p.treatyBetween(me.idx, other.idx);
  return (
    <div className="border-t border-lacquer/15 px-3 pb-3 pt-2">
      {treaty ? (
        <div>
          <p className="text-[13px] leading-snug">{TERMS[treaty.kind === 'vassal' ? 'alliance' : treaty.kind].desc}</p>
          <button
            className="mt-2 rounded-full px-3 py-1 text-[13px] font-bold text-cinnabar ring-1 ring-cinnabar/50"
            onClick={() => {
              p.breakTreaty(me.idx, treaty);
              sfx.play('warn');
              toast(`You broke your word to the ${other.def.name}.`, 'bad');
            }}
          >
            Break it (costs {TERMS[treaty.kind === 'vassal' ? 'alliance' : treaty.kind].breakCost} trust)
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {OFFERS.map((kind) => {
            const w = p.willingness(other, me, kind);
            const likely = w >= 0.5;
            return (
              <li key={kind} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-bold">{TERMS[kind].name}</span>
                  <span className="block text-[12px] leading-snug text-lacquer-soft">{TERMS[kind].desc}</span>
                </span>
                <button
                  className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-bold ${likely ? 'bg-lacquer text-gofun' : 'ring-1 ring-lacquer/30 text-lacquer-soft'}`}
                  onClick={() => {
                    const r = p.propose(me.idx, other.idx, kind);
                    toast(r.text, r.accepted ? 'good' : 'bad');
                    if (r.accepted) sfx.play('stamp');
                  }}
                  title={likely ? 'They are likely to agree' : 'They are unlikely to agree'}
                >
                  {likely ? 'Offer' : 'Try'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function routeStatus(game: Game, p: Politics, r: TradeRoute): { text: string; bad: boolean } {
  if (r.raidedUntil > game.tick) return { text: `Raided until ${monthYear(game.calendar.isoAt(r.raidedUntil))}`, bad: true };
  if (r.blockedBy >= 0) return { text: `Blockaded by the ${game.faction(r.blockedBy).def.name}`, bad: true };
  if (!p.flowing(r)) return { text: 'Idle: not enough salt or gold', bad: true };
  return { text: 'Flowing', bad: false };
}

function Trade({ game, p }: { game: Game; p: Politics }) {
  const me = game.player!;
  const toast = useUi((s) => s.toast);
  const month = game.sc.core.monthSeconds;
  const mine = p.routes.filter((r) => r.seller === me.idx || r.buyer === me.idx);
  const others = p.routes.filter((r) => r.seller !== me.idx && r.buyer !== me.idx && !p.canRaid(me.idx, r));
  const partners = game.factions.filter((f) => f.alive && f !== me && !mine.some((r) => r.seller === f.idx || r.buyer === f.idx));
  const good = game.sc.core.tradeGood.name.toLowerCase();
  return (
    <div className="flex flex-col gap-4">
      <section>
        <h3 className="mb-1 text-[13px] font-bold text-lacquer-soft">Your routes</h3>
        {mine.length === 0 && <p className="text-[13px] text-lacquer-soft">No trade yet. Routes are drawn on the map between capitals.</p>}
        <ul className="flex flex-col gap-1.5">
          {mine.map((r) => {
            const selling = r.seller === me.idx;
            const partner = game.faction(selling ? r.buyer : r.seller);
            const status = routeStatus(game, p, r);
            return (
              <li key={r.id} className="flex items-center gap-2 rounded-xl bg-gofun/50 px-3 py-2 ring-1 ring-lacquer/15">
                <span className="min-w-0 flex-1 text-[13px] leading-snug">
                  {selling ? 'Selling' : 'Buying'} {good} {selling ? 'to' : 'from'} the {partner.def.name}
                  <span className={`block text-[12px] ${status.bad ? 'text-cinnabar' : 'text-lacquer-soft'}`}>{status.text}</span>
                </span>
                <button className="rounded-full px-3 py-1 text-[12px] font-bold ring-1 ring-lacquer/30" onClick={() => p.closeRoute(r.id)}>
                  Close
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-1 text-[12px] leading-snug text-lacquer-soft">
          A flowing route moves {fmt(1.2 * month)} {good} a month for {fmt(1.5 * month)} gold, and both sides earn {fmt(month)} gold from the traffic. A route through
          the land of a house at war with either side is blockaded.
        </p>
      </section>
      <section>
        <h3 className="mb-1 text-[13px] font-bold text-lacquer-soft">Open a route</h3>
        <ul className="flex flex-col gap-1.5">
          {partners.map((f) => {
            const willing = p.willTrade(f, me);
            return (
              <li key={f.idx} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-[13px]">
                  The {f.def.name}
                  {f.saltShort && <span className="text-[12px] text-cinnabar"> need {good}</span>}
                  {!willing && <span className="text-[12px] text-lacquer-soft"> will not trade</span>}
                </span>
                {(['buy', 'sell'] as const).map((dir) => (
                  <button
                    key={dir}
                    disabled={!willing}
                    className="rounded-full px-3 py-1 text-[12px] font-bold ring-1 ring-lacquer/30 disabled:opacity-40"
                    onClick={() => {
                      const err = p.requestTrade(me.idx, f.idx, dir);
                      toast(err ?? `Trade with the ${f.def.name} is open.`, err ? 'bad' : 'good');
                    }}
                  >
                    {dir === 'buy' ? 'Buy' : 'Sell'}
                  </button>
                ))}
              </li>
            );
          })}
        </ul>
      </section>
      {others.length > 0 && (
        <section>
          <h3 className="mb-1 text-[13px] font-bold text-lacquer-soft">Raid a route near your land</h3>
          <ul className="flex flex-col gap-1.5">
            {others.map((r) => (
              <li key={r.id} className="flex items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1">
                  The {game.faction(r.seller).def.name} to the {game.faction(r.buyer).def.name}
                </span>
                <button
                  className="rounded-full bg-cinnabar px-3 py-1 text-[12px] font-bold text-gofun"
                  onClick={() => {
                    const err = p.raid(me.idx, r.id);
                    if (err) toast(err, 'bad');
                  }}
                >
                  Raid ({RAID_TROOPS} troops)
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[12px] leading-snug text-lacquer-soft">Raiding steals gold, stops the route for six months and starts a war with both houses.</p>
        </section>
      )}
    </div>
  );
}
