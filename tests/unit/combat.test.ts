import { describe, expect, it } from 'vitest';
import { type Attack, cellCost, holdLimit, isOverextended, launchAttack, WITHDRAW_TICKS } from '../../src/engine/combat';
import { cell, testGame } from './fixtures';

function run(game: ReturnType<typeof testGame>, ticks: number) {
  for (let i = 0; i < ticks; i++) game.step();
}

const WEST = 1;
const EAST = 2;

describe('fronts', () => {
  it('spend troops to take enemy cells', () => {
    const game = testGame();
    const west = game.faction(WEST);
    const east = game.faction(EAST);
    const before = west.troops;
    const a = game.attack(WEST, cell(14, 2), 3000) as Attack;
    expect(typeof a).toBe('object');
    expect(west.troops).toBeCloseTo(before - 3000, 0);
    run(game, 80);
    expect(west.cells).toBeGreaterThan(144);
    expect(east.cells).toBeLessThan(144);
    expect(a.attackerLosses).toBeGreaterThan(0);
  });

  it('push further with more troops at the border', () => {
    const taken = (troops: number) => {
      const game = testGame();
      game.attack(WEST, cell(14, 2), troops);
      run(game, 60);
      return game.faction(WEST).cells - 144;
    };
    expect(taken(4000)).toBeGreaterThan(taken(800));
  });

  it('refuse to open with almost no troops', () => {
    const game = testGame();
    expect(game.attack(WEST, cell(14, 2), 10)).toBe('Not enough troops to open a front.');
  });

  it('reinforce an existing front instead of opening a second one', () => {
    const game = testGame();
    const a = game.attack(WEST, cell(14, 2), 1000) as Attack;
    const b = game.attack(WEST, cell(14, 3), 500) as Attack;
    expect(b.id).toBe(a.id);
    expect(a.committed).toBe(1500);
  });
});

describe('terrain and defences', () => {
  it('make mountains cost more and move slower than plains', () => {
    const game = testGame();
    const a = launchAttack(game, WEST, EAST, 2000, cell(12, 2)) as Attack;
    const plains = cellCost(game, a, cell(12, 2));
    const mountain = cellCost(game, a, cell(12, 8));
    expect(mountain.troops).toBeGreaterThan(plains.troops * 1.5);
    expect(mountain.progress).toBeGreaterThan(plains.progress * 2);
  });

  it('make castle towns raise the price of nearby ground', () => {
    const game = testGame();
    const a = launchAttack(game, WEST, EAST, 2000, cell(12, 2)) as Attack;
    const open = cellCost(game, a, cell(12, 2)).troops;
    game.placeBuilding('city', cell(14, 2), EAST);
    expect(cellCost(game, a, cell(12, 2)).troops).toBeGreaterThan(open * 1.3);
  });
});

describe('withdrawal', () => {
  it('brings most troops home and gives back unsettled ground', () => {
    const game = testGame();
    const west = game.faction(WEST);
    const a = game.attack(WEST, cell(14, 2), 3000) as Attack;
    run(game, 40);
    const inField = a.troops;
    const homeBefore = west.troops;
    expect(west.cells).toBeGreaterThan(144);
    expect(game.withdraw(WEST, a.id)).toBeNull();
    expect(west.cells).toBe(144);
    run(game, WITHDRAW_TICKS + 1);
    const returned = west.troops - homeBefore;
    expect(returned).toBeGreaterThan(inField * 0.8);
    expect(returned).toBeLessThan(inField);
  });

  it('keeps ground that has already settled', () => {
    const game = testGame();
    const west = game.faction(WEST);
    const a = game.attack(WEST, cell(14, 2), 5000) as Attack;
    run(game, 260);
    if (a.endTick < 0) game.withdraw(WEST, a.id);
    run(game, WITHDRAW_TICKS + 1);
    expect(west.cells).toBeGreaterThan(144);
  });

  it('loses less with a rearguard', () => {
    const lost = (rearguard: boolean) => {
      const game = testGame();
      if (rearguard) game.faction(WEST).upgrades.rearguard = 1;
      const a = game.attack(WEST, cell(14, 2), 3000) as Attack;
      run(game, 20);
      const before = a.attackerLosses;
      game.withdraw(WEST, a.id);
      return a.attackerLosses - before;
    };
    expect(lost(true)).toBeLessThan(lost(false));
  });
});

describe('overextension and counter-attacks', () => {
  function stretched() {
    const game = testGame();
    const east = game.faction(EAST);
    east.troops = 1500;
    const a = game.attack(WEST, cell(14, 2), 6000) as Attack;
    let guard = 400;
    while (!isOverextended(game, a) && guard-- > 0) game.step();
    return { game, a };
  }

  it('flags a front holding too much unsettled ground', () => {
    const { game, a } = stretched();
    expect(isOverextended(game, a)).toBe(true);
  });

  it('makes the overextended front’s fresh ground cheap to retake', () => {
    const { game, a } = stretched();
    const fresh = a.fresh[a.fresh.length - 1];
    const counter = launchAttack(game, EAST, WEST, 1000, fresh) as Attack;
    const settledWestCell = cell(2, 2);
    expect(cellCost(game, counter, fresh).troops).toBeLessThan(cellCost(game, counter, settledWestCell).troops * 0.5);
  });

  it('routs a front that keeps losing its fresh ground', () => {
    const { game, a } = stretched();
    const east = game.faction(EAST);
    east.troops += 3000;
    game.attack(EAST, a.fresh[a.fresh.length - 1], 2500);
    let routed = false;
    for (let i = 0; i < 300 && !routed; i++) {
      game.step();
      routed = game.drainEvents().some((e) => e.type === 'routed' && e.attack === a.id);
    }
    expect(routed).toBe(true);
    expect(a.routed).toBe(true);
  });

  it('supply trains let a front hold more ground', () => {
    const { game, a } = stretched();
    const base = holdLimit(game, a);
    game.faction(WEST).upgrades.supply = 2;
    expect(holdLimit(game, a)).toBeCloseTo(base * 1.2, 5);
  });
});
