import { describe, expect, it } from 'vitest';
import { type Attack, cellCost, isOverextended, launchAttack } from '../../src/engine/combat';
import type { Game } from '../../src/engine/game';
import { History } from '../../src/engine/history';
import type { LeaderDef, ScenarioHistory } from '../../src/engine/scenario';
import { cell, testGame } from './fixtures';

const WEST = 1;
const EAST = 2;

function leader(p: Partial<LeaderDef> & Pick<LeaderDef, 'id' | 'faction'>): LeaderDef {
  return {
    name: p.id,
    born: '1520',
    death: { kind: 'date' },
    deathNote: '',
    strengths: [],
    weakness: '',
    story: '',
    strategy: 'balanced',
    strategyNote: '',
    sources: ['s1'],
    ...p,
  };
}

function historyData(): ScenarioHistory {
  return {
    leaders: [
      leader({ id: 'west-a', faction: 'west', died: '1561-01-01', strategy: 'decisive_strike', succession: { troopLoss: 0.5, unrestMonths: 6, note: '' } }),
      leader({ id: 'west-b', faction: 'west', strategy: 'cautious' }),
      leader({ id: 'east-a', faction: 'east', strategy: 'grand_march', death: { kind: 'frontDestroyedBy', by: 'west', before: '1599-01-01' } }),
    ],
    counters: [
      {
        id: 'resting-column',
        name: 'Strike the resting column',
        against: ['grand_march'],
        trigger: 'counterOverextended',
        bonus: 0.35,
        explanation: '',
        history: '',
        sources: ['s1'],
      },
    ],
    battles: [
      {
        id: 'test-battle',
        name: 'Battle of the West',
        date: '1560-07-01',
        window: ['1560-06-01', '1562-01-01'],
        attackers: ['east'],
        defenders: ['west'],
        provinces: ['west'],
        realWinner: 'west',
        realOutcome: '',
        strengths: '',
        debate: '',
        why: '',
        sources: ['s1'],
      },
    ],
    events: [],
    sources: {},
  };
}

function gameWithHistory(opts: { player?: string | null; history?: ScenarioHistory } = {}) {
  const game = testGame({ player: opts.player, history: opts.history ?? historyData() });
  game.history = new History(game);
  return game;
}

const run = (game: Game, ticks: number) => {
  for (let i = 0; i < ticks; i++) game.step();
};

function untilDate(game: Game, date: string) {
  const target = game.calendar.tickOf(date) + 20;
  while (game.tick < target) game.step();
}

function stretchedMarch(game: Game): Attack {
  game.faction(WEST).troops = 1500;
  const march = game.attack(EAST, cell(9, 2), 6000) as Attack;
  let guard = 400;
  while (!isOverextended(game, march) && guard-- > 0) game.step();
  return march;
}

describe('succession', () => {
  it('replaces a leader on their real date and the heir plays differently', () => {
    const game = gameWithHistory({ player: null });
    const west = game.faction(WEST);
    const h = game.history as History;
    expect(h.leaderOf(west)?.id).toBe('west-a');
    expect(h.strategyOf(west)).toBe('decisive_strike');
    untilDate(game, '1561-01-01');
    expect(h.leaderOf(west)?.id).toBe('west-b');
    expect(h.strategyOf(west)).toBe('cautious');
    expect(h.fates[0]).toMatchObject({ leader: 'west-a', cause: 'date', alternate: false });
  });

  it('does not end the game when the player’s leader dies, and caps the loss', () => {
    const game = gameWithHistory({ player: 'west' });
    const west = game.faction(WEST);
    untilDate(game, '1560-12-25');
    const before = west.troops;
    const events: string[] = [];
    while (game.tick < game.calendar.tickOf('1561-01-01') + 20) {
      game.step();
      for (const e of game.drainEvents()) events.push(e.type);
    }
    expect(events).toContain('succession');
    expect(game.over).toBeNull();
    expect(west.alive).toBe(true);
    // The data asks for a 50% loss; a player never loses more than 10%.
    expect(west.troops).toBeGreaterThan(before * 0.88);
  });

  it('slows growth for a while after a succession', () => {
    const game = gameWithHistory({ player: null });
    untilDate(game, '1561-01-01');
    expect(game.modifier(game.faction(WEST), 'growth')).toBeLessThan(0);
  });

  it('kills a leader whose rule is tied to holding a province', () => {
    const history = historyData();
    history.leaders[2] = leader({ id: 'east-a', faction: 'east', death: { kind: 'loseProvince', province: 'east' } });
    const game = gameWithHistory({ player: null, history });
    // Leave the East one cell outside its home province so the faction survives.
    game.setOwner(cell(10, 0), EAST, -1);
    for (let i = 0; i < game.n; i++) if (game.owner[i] === EAST && i !== cell(10, 0)) game.setOwner(i, WEST, -1);
    run(game, 60);
    expect((game.history as History).fates.some((f) => f.leader === 'east-a' && f.cause === 'lost-province')).toBe(true);
  });

  it('kills the grand-march leader when his march is routed by the named rival', () => {
    const game = gameWithHistory({ player: null });
    const march = stretchedMarch(game);
    game.faction(WEST).troops += 3000;
    game.attack(WEST, march.fresh[march.fresh.length - 1], 2500);
    run(game, 300);
    expect(march.routed).toBe(true);
    expect((game.history as History).fates.some((f) => f.leader === 'east-a' && f.cause === 'battle')).toBe(true);
  });
});

describe('counter-strategies', () => {
  it('make striking an overextended grand march cheaper, and say so', () => {
    const withHistory = gameWithHistory({ player: null });
    const plain = testGame({ player: null });
    const marches = [stretchedMarch(withHistory), stretchedMarch(plain)];
    const strikeCost = (g: Game, march: Attack) => {
      const fresh = march.fresh[march.fresh.length - 1];
      const counter = launchAttack(g, WEST, EAST, 500, fresh) as Attack;
      return cellCost(g, counter, fresh).troops;
    };
    expect(strikeCost(withHistory, marches[0])).toBeLessThan(strikeCost(plain, marches[1]) * 0.7);
    expect(withHistory.drainEvents().some((e) => e.type === 'counterStrategy' && e.counter === 'resting-column')).toBe(true);
  });
});

describe('historical battles', () => {
  it('are recognised and renamed when a matching battle is fought', () => {
    const game = gameWithHistory({ player: null });
    const front = game.attack(EAST, cell(9, 2), 5000) as Attack;
    run(game, 120);
    if (front.endTick < 0) game.withdraw(EAST, front.id);
    run(game, 60);
    const record = game.battles.find((b) => b.attacker === EAST);
    expect(record?.historical).toBe('test-battle');
    expect(record?.name).toBe('Battle of the West');
  });
});
