import { describe, expect, it } from 'vitest';
import { replayFrame } from '../../src/engine/battles';
import { Game } from '../../src/engine/game';
import { createSystems } from '../../src/engine/systems';
import { Rng } from '../../src/engine/rng';
import { loadScenario } from '../../src/scenarios';

const scenario = loadScenario('sengoku-1560');

function newGame(seed: number) {
  return createSystems(new Game({ scenario, player: null, seed }));
}

describe('seeded randomness', () => {
  it('repeats exactly for the same seed', () => {
    const a = new Rng('okehazama');
    const b = new Rng('okehazama');
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it('stays within [0, 1)', () => {
    const r = new Rng(42);
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('simulation', () => {
  it('is deterministic for a given seed', () => {
    const a = newGame(11);
    const b = newGame(11);
    for (let i = 0; i < 900; i++) {
      a.step();
      b.step();
    }
    expect(Buffer.from(a.owner).equals(Buffer.from(b.owner))).toBe(true);
    expect(a.factions.map((f) => Math.round(f.troops))).toEqual(b.factions.map((f) => Math.round(f.troops)));
  });

  it('diverges for different seeds', () => {
    const a = newGame(1);
    const b = newGame(2);
    for (let i = 0; i < 900; i++) {
      a.step();
      b.step();
    }
    expect(Buffer.from(a.owner).equals(Buffer.from(b.owner))).toBe(false);
  });
});

describe('battle replays', () => {
  it('rebuild the battlefield exactly from the stored record', () => {
    const game = newGame(5);
    let checked = 0;
    let seen = 0;
    for (let i = 0; i < 3000 && checked < 3; i++) {
      game.step();
      while (seen < game.battles.length) {
        const record = game.battles[seen++];
        const [x0, y0, rw, rh] = record.rect;
        const last = replayFrame(record, 1);
        for (let y = 0; y < rh; y++)
          for (let x = 0; x < rw; x++) expect(last[y * rw + x]).toBe(game.owner[(y0 + y) * game.w + x0 + x]);
        // The opening frame is the map as it stood when the front opened.
        const first = replayFrame(record, 0);
        expect(first.length).toBe(rw * rh);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('produce the same frames every time', () => {
    const game = newGame(6);
    for (let i = 0; i < 2500 && game.battles.length === 0; i++) game.step();
    const record = game.battles[0];
    expect(record).toBeDefined();
    for (const p of [0, 0.25, 0.5, 0.9]) expect(Buffer.from(replayFrame(record, p)).equals(Buffer.from(replayFrame(record, p)))).toBe(true);
  });
});
