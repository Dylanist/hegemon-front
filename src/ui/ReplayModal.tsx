import { useEffect, useRef, useState } from 'react';
import { type BattleRecord, replayFrame } from '../engine/battles';
import { type Game, NEUTRAL, NONE } from '../engine/game';
import { Terrain } from '../engine/terrain';
import { useUi } from '../game/store';
import { TERRAIN_RGB, hexToRgb } from '../render/MapRenderer';
import { Dialog } from './Dialog';
import { fmt, longDate } from './format';

const DURATION = 6000;

export function ReplayModal({ game, battle }: { game: Game; battle: number }) {
  const close = () => useUi.getState().openModal(null);
  const record = game.battles.find((b) => b.id === battle);
  if (!record) return null;
  return (
    <Dialog open onClose={close} title={record.name} testId="replay">
      <ReplayCanvas game={game} record={record} />
      <BattleFacts game={game} record={record} />
    </Dialog>
  );
}

export function ReplayCanvas({ game, record }: { game: Game; record: BattleRecord }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [progress, setProgress] = useState(0);
  const [run, setRun] = useState(0);
  const [rx, ry, rw, rh] = record.rect;

  useEffect(() => {
    const canvas = ref.current!;
    canvas.width = rw;
    canvas.height = rh;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(rw, rh);
    const colors = game.factions.map((f) => hexToRgb(f.def.color));
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const start = performance.now();
    const draw = (now: number) => {
      const p = reduce ? 1 : Math.min(1, (now - start) / DURATION);
      const state = replayFrame(record, p);
      for (let y = 0; y < rh; y++) {
        for (let x = 0; x < rw; x++) {
          const local = y * rw + x;
          const cell = (ry + y) * game.w + rx + x;
          const t = game.terrain[cell];
          const o = local * 4;
          if (t === Terrain.Sea || t === Terrain.Lake) {
            img.data.set([47, 78, 120, 255], o);
            continue;
          }
          let [r, g, b] = TERRAIN_RGB[t] ?? [200, 190, 150];
          const owner = state[local];
          if (owner !== NEUTRAL && owner !== NONE) {
            const c = colors[owner - 1];
            r = r * 0.35 + c[0] * 0.65;
            g = g * 0.35 + c[1] * 0.65;
            b = b * 0.35 + c[2] * 0.65;
          }
          img.data.set([r, g, b, 255], o);
        }
      }
      ctx.putImageData(img, 0, 0);
      setProgress(p);
      if (p < 1) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [game, record, rx, ry, rw, rh, run]);

  const date = game.calendar.isoAt(record.startTick + Math.round(progress * (record.endTick - record.startTick)));
  return (
    <div>
      <div className="relative overflow-hidden rounded-xl bg-azurite ring-1 ring-lacquer/30">
        <canvas ref={ref} className="block w-full" style={{ imageRendering: 'pixelated', aspectRatio: `${rw} / ${rh}`, maxHeight: 'min(46dvh, 60vw)', objectFit: 'contain' }} />
        <span className="num absolute left-2 top-2 rounded-full bg-lacquer/80 px-2.5 py-0.5 text-[12px] text-gofun">{longDate(date)}</span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        <div className="h-1 flex-1 overflow-hidden rounded bg-lacquer/15">
          <div className="h-full bg-lacquer" style={{ width: `${progress * 100}%` }} />
        </div>
        {progress < 1 ? (
          <button className="rounded-full px-3 py-1 text-[13px] font-bold ring-1 ring-lacquer/40" onClick={() => setProgress(1)} data-testid="skip-replay">
            Skip
          </button>
        ) : (
          <button className="rounded-full px-3 py-1 text-[13px] font-bold ring-1 ring-lacquer/40" onClick={() => setRun((r) => r + 1)}>
            Watch again
          </button>
        )}
      </div>
    </div>
  );
}

export function BattleFacts({ game, record }: { game: Game; record: BattleRecord }) {
  const att = record.attacker === NEUTRAL ? game.sc.core.neutral.name : game.faction(record.attacker).def.name;
  const def = record.target === NEUTRAL ? game.sc.core.neutral.name : game.faction(record.target).def.name;
  const outcome = {
    won: `${att} took ${record.taken} cells.`,
    repulsed: `${def} destroyed the ${att} front.`,
    withdrawn: `${att} withdrew.`,
    stalemate: 'Neither side gained much ground.',
  }[record.outcome];
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[14px]">
      <dt className="text-lacquer-soft">Attacker</dt>
      <dd className="text-right font-medium">{att}</dd>
      <dt className="text-lacquer-soft">Defender</dt>
      <dd className="text-right font-medium">{def}</dd>
      <dt className="text-lacquer-soft">Dates</dt>
      <dd className="num text-right font-medium">
        {longDate(record.startDate)} to {longDate(record.endDate)}
      </dd>
      <dt className="text-lacquer-soft">Troops committed</dt>
      <dd className="num text-right font-medium">{fmt(record.committed)}</dd>
      <dt className="text-lacquer-soft">Losses</dt>
      <dd className="num text-right font-medium">
        {fmt(record.attackerLosses)} attacking, {fmt(record.defenderLosses)} defending
      </dd>
      <dt className="col-span-2 mt-1 font-display text-[16px] font-bold">{outcome}</dt>
    </dl>
  );
}
