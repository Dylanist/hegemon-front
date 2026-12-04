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
  const [choice, setChoice] = useState(scenario.core.defaultFaction);
  const [open, setOpen] = useState(false);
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
      r.insets = window.innerWidth < 640 ? { top: 8, bottom: 300, left: 8, right: 8 } : { top: 24, bottom: 24, left: 460, right: 24 };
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

  const begin = () => {
    sfx.unlock();
    sfx.play('taiko');
    startGame({ scenario: SCENARIO, faction: chosen.id, difficulty });
  };

  return (
    <main className="relative h-full overflow-hidden bg-azurite">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-label="Map of central Japan in 1560" />

      <section className="leaf rise absolute inset-x-2 bottom-2 flex max-h-[calc(100dvh-16px)] flex-col rounded-[24px] shadow-[0_10px_40px_rgb(20_14_8/0.45)] ring-1 ring-leaf-deep/50 sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[420px]">
        <div className="px-5 pb-2 pt-5 sm:px-7 sm:pt-6">
          <h1 className="font-display text-[40px] font-extrabold leading-[0.95] sm:text-[52px]">Hegemon Front</h1>
          <p className="mt-2 max-w-[36ch] text-[16px] leading-snug">{scenario.core.subtitle}. Take land from real rival lords until the realm is yours.</p>
        </div>

        {open && (
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto border-t border-leaf-deep/30 px-3 py-2 sm:px-5" data-testid="house-list">
            <ul className="flex flex-col gap-1" role="radiogroup" aria-label="Choose your house">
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
                      className={`flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 py-1.5 text-left transition-colors ${active ? 'bg-lacquer text-gofun' : 'hover:bg-lacquer/10'}`}
                      data-testid={`pick-${f.id}`}
                    >
                      <Seal text={f.kanji} color={f.color} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-display text-[16px] font-bold leading-tight">
                          {f.name}
                          {leader && <span className={`ml-2 text-[13px] font-medium ${active ? 'text-gofun/75' : 'text-lacquer-soft'}`}>{leader}</span>}
                        </span>
                        <span className={`block text-[13px] leading-snug ${active ? 'text-gofun/85' : 'text-lacquer-soft'}`}>{f.blurb}</span>
                        {f.hardStart && <span className={`mt-0.5 block text-[12px] font-bold ${active ? 'text-[#ffb4a0]' : 'text-cinnabar'}`}>{f.hardStart}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="mt-2 flex items-center gap-2 px-2 pb-1" role="radiogroup" aria-label="Difficulty">
              <span className="mr-1 text-[13px] text-lacquer-soft">Rivals</span>
              {DIFFICULTIES.map((d) => (
                <button
                  key={d.id}
                  role="radio"
                  aria-checked={difficulty === d.id}
                  onClick={() => setDifficulty(d.id)}
                  className={`min-h-10 rounded-full px-3 text-[13px] font-bold ${difficulty === d.id ? 'bg-lacquer text-gofun' : 'ring-1 ring-lacquer/30'}`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 border-t border-leaf-deep/30 px-5 pb-5 pt-4 sm:px-7">
          <button
            className="flex min-h-14 w-full items-center justify-center gap-3 rounded-full bg-cinnabar font-display text-[21px] font-bold text-gofun shadow-lg active:scale-[0.99]"
            onClick={begin}
            data-testid="start"
            autoFocus
          >
            <Seal text={chosen.kanji} color={chosen.color} size={30} />
            Play as the {chosen.name}
          </button>
          <button className="min-h-10 text-[14px] font-bold text-lacquer-soft underline-offset-4 hover:underline" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="choose-house">
            {open ? 'Done' : 'Choose another house'}
          </button>
        </div>
      </section>
      <p className="absolute right-3 top-2 hidden text-[11px] text-gofun/70 sm:block">Map: Natural Earth, Mapzen terrain. Sources are cited in the game.</p>
    </main>
  );
}
