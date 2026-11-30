import * as Tabs from '@radix-ui/react-tabs';
import type { Game } from '../engine/game';
import type { UpgradeTab } from '../engine/scenario';
import { useUi } from '../game/store';
import { fmt } from './format';
import { Icon } from './Icons';
import { Sheet } from './Sheet';

const TABS: { id: UpgradeTab; label: string }[] = [
  { id: 'military', label: 'Military' },
  { id: 'fronts', label: 'Fronts' },
  { id: 'technology', label: 'Technology' },
];

export function UpgradesPanel({ game }: { game: Game }) {
  useUi((s) => s.tick);
  const close = () => useUi.getState().openPanel(null);
  const toast = useUi((s) => s.toast);
  const me = game.player!;

  return (
    <Sheet title="Upgrades" onClose={close} testId="upgrades-panel">
      <Tabs.Root defaultValue="military">
        <Tabs.List className="mb-3 flex gap-1 rounded-full bg-lacquer/10 p-1" aria-label="Upgrade categories">
          {TABS.map((t) => (
            <Tabs.Trigger
              key={t.id}
              value={t.id}
              className="flex-1 rounded-full px-2 py-1.5 text-[13px] font-bold text-lacquer-soft data-[state=active]:bg-lacquer data-[state=active]:text-gofun"
            >
              {t.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {TABS.map((t) => (
          <Tabs.Content key={t.id} value={t.id} className="flex flex-col gap-2 outline-none">
            {game.sc.core.upgrades
              .filter((u) => u.tab === t.id)
              .map((u) => {
                const level = me.upgrades[u.id] ?? 0;
                const cost = game.upgradeCost(me, u.id);
                const affordable = cost !== null && me.gold >= cost;
                return (
                  <div key={u.id} className="rounded-2xl bg-gofun/60 px-3 py-2.5 ring-1 ring-lacquer/15">
                    <div className="flex items-baseline gap-2">
                      <h3 className="flex-1 font-display text-[16px] font-bold">{u.name}</h3>
                      <span className="flex gap-0.5" aria-label={`Level ${level} of ${u.costs.length}`}>
                        {u.costs.map((_, i) => (
                          <span key={i} className={`size-2 rotate-45 ${i < level ? 'bg-lacquer' : 'ring-1 ring-lacquer/40'}`} />
                        ))}
                      </span>
                    </div>
                    <p className="text-[13px] leading-snug">{u.desc}</p>
                    {u.history && <p className="mt-1 font-display text-[13px] italic leading-snug text-lacquer-soft">{u.history}</p>}
                    <button
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-full bg-lacquer px-3 py-1.5 text-[13px] font-bold text-gofun disabled:bg-lacquer/30"
                      disabled={!affordable}
                      onClick={() => {
                        const err = game.buyUpgrade(me.idx, u.id);
                        if (err) toast(err, 'bad');
                      }}
                    >
                      {cost === null ? (
                        'Complete'
                      ) : (
                        <>
                          {level === 0 ? 'Adopt' : 'Improve'} for <Icon.Gold size={14} />
                          <span className="num">{fmt(cost)}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
          </Tabs.Content>
        ))}
      </Tabs.Root>
    </Sheet>
  );
}
