import { useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from '../audio/sfx';
import { Game } from '../engine/game';
import { createSystems } from '../engine/systems';
import { startGame } from '../game/runner';
import { MapRenderer } from '../render/MapRenderer';
import { loadScenario } from '../scenarios';
import { Seal } from './Seal';

const SCENARIO = 'sengoku-1560';
const DIFFICULTIES = [
  { id: 'easy', label: 'Gentle' },
  { id: 'normal', label: 'Even' },
  { id: 'hard', label: 'Harsh' },
] as const;

export function TitleScreen() {
  const scenario = loadScenario(SCENARIO);
  const preview = useMemo(() => createSystems(new Game({ scenario, player: null, seed: 1 })), [scenario]);
  const factions = scenario.core.factions.filter((f) => f.playable);
  const [choice, setChoice] = useState(factions[0].id);
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]['id']>('normal');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<MapRenderer | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const r = new MapRenderer(canvas, preview);
    rendererRef.current = r;
    let raf = 0;
    const fit = () => {
      r.resize();
      r.insets = { top: 16, bottom: 16, left: 16, right: 16 };
      r.fitTo();
    };
    fit();
    const loop = (now: number) => {
      r.render(now);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    window.addEventListener('resize', fit);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', fit);
    };
  }, [preview]);

  useEffect(() => {
    const r = rendererRef.current;
    const f = preview.factionById(choice);
    if (r && f) r.selected = f.capital;
  }, [choice, preview]);

  const chosen = factions.find((f) => f.id === choice)!;
  const leaderName = (id: string) => preview.history?.leaderName?.(preview.factionById(id)!) ?? null;

  return (
    <main className="flex h-full flex-col bg-azurite md:flex-row">
      <section className="relative h-[34dvh] shrink-0 md:order-2 md:h-full md:flex-1">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-label="Map of central Japan in 1560" />
      </section>

      <section className="leaf scroll-thin flex min-h-0 flex-1 flex-col overflow-y-auto md:w-[440px] md:flex-none md:shadow-[8px_0_30px_rgb(20_14_8/0.4)]">
        <div className="px-6 pb-3 pt-6 md:px-8 md:pt-10">
          <h1 className="font-display text-[44px] font-extrabold leading-[0.95] md:text-[56px]">Hegemon Front</h1>
          <p className="mt-3 max-w-[34ch] font-display text-[17px] leading-snug">{scenario.core.subtitle}. Every rival is a real lord of that summer, fighting the way they really fought.</p>
        </div>

        <h2 className="px-6 pt-2 font-display text-[19px] font-bold md:px-8">Choose your house</h2>
        <ul className="flex flex-col gap-1.5 px-4 py-2 md:px-6" role="radiogroup" aria-label="Choose your house">
          {factions.map((f) => {
            const active = f.id === choice;
            const leader = leaderName(f.id);
            return (
              <li key={f.id}>
                <button
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    sfx.unlock();
                    sfx.play('click');
                    setChoice(f.id);
                  }}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors ${active ? 'bg-lacquer text-gofun' : 'hover:bg-lacquer/10'}`}
                  data-testid={`pick-${f.id}`}
                >
                  <Seal text={f.kanji} color={f.color} size={38} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[17px] font-bold leading-tight">
                      {f.name}
                      {leader && <span className={`ml-2 text-[13px] font-medium ${active ? 'text-gofun/75' : 'text-lacquer-soft'}`}>{leader}</span>}
                    </span>
                    <span className={`block text-[13px] leading-snug ${active ? 'text-gofun/85' : 'text-lacquer-soft'}`}>{f.blurb}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="leaf sticky bottom-0 mt-auto border-t border-leaf-deep/30 px-6 pb-5 pt-4 shadow-[0_-8px_20px_rgb(60_40_10/0.12)] md:px-8">
          <div className="mb-3 flex items-center gap-2" role="radiogroup" aria-label="Difficulty">
            <span className="mr-1 text-[13px] text-lacquer-soft">Rivals</span>
            {DIFFICULTIES.map((d) => (
              <button
                key={d.id}
                role="radio"
                aria-checked={difficulty === d.id}
                onClick={() => setDifficulty(d.id)}
                className={`rounded-full px-3 py-1 text-[13px] font-bold ${difficulty === d.id ? 'bg-lacquer text-gofun' : 'ring-1 ring-lacquer/30'}`}
              >
                {d.label}
              </button>
            ))}
          </div>
          <button
            className="w-full rounded-full bg-cinnabar py-3 font-display text-[19px] font-bold text-gofun shadow-lg active:scale-[0.99]"
            onClick={() => {
              sfx.unlock();
              sfx.play('taiko');
              startGame({ scenario: SCENARIO, faction: chosen.id, difficulty });
            }}
            data-testid="start"
          >
            Begin as the {chosen.name}
          </button>
          <p className="mt-3 text-[11px] leading-snug text-lacquer-soft">Map from Natural Earth and Mapzen terrain tiles. Historical figures carry their sources in the game.</p>
        </div>
      </section>
    </main>
  );
}
