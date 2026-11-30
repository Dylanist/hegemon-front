import { describe, expect, it } from 'vitest';
import { Game, NEUTRAL } from '../../src/engine/game';
import { Politics, ROUTE_SALT } from '../../src/engine/politics';
import { buildScenario, type ScenarioPolitics } from '../../src/engine/scenario';
import { cell, H, testCore, testMap, W } from './fixtures';

const WEST = 1;
const EAST = 2;
const SOUTH = 3;

/** The test map with its eastern half split: "east" above row 6, "south" below. */
function threeHouses(seed = 1, politics?: ScenarioPolitics, player: string | null = null) {
  const map = testMap();
  const province = Buffer.from(map.province, 'base64');
  for (let y = 6; y < H; y++) for (let x = 12; x < W; x++) province[y * W + x] = 3;
  map.province = province.toString('base64');
  map.provinces.push({ id: 'south', name: 'South', cells: 72, label: [18, 9] });
  const core = testCore();
  core.factions.push({ ...core.factions[1], id: 'south', name: 'South', provinces: ['south'], capital: { name: 'S', lat: -0.05, lon: 20 }, leaders: [] });
  const scenario = buildScenario(core, map, undefined, politics);
  const game = new Game({ scenario, player, seed });
  game.ais.clear();
  const p = new Politics(game);
  game.politics = p;
  return { game, p };
}

const run = (game: Game, ticks: number) => {
  for (let i = 0; i < ticks; i++) game.step();
};

describe('alliances', () => {
  it('stop allies attacking each other and open their land to each other', () => {
    const { game, p } = threeHouses(1, { relations: [{ a: 'west', b: 'east', kind: 'alliance', note: '', sources: [] }], sources: {} });
    expect(p.isAllied(WEST, EAST)).toBe(true);
    expect(game.attack(WEST, cell(14, 2), 1000)).toMatch(/allied/);
    expect(p.passageFor(WEST, NEUTRAL)).toContain(EAST);
  });

  it('cost trust to break, and then allow war', () => {
    const { game, p } = threeHouses(1, { relations: [{ a: 'west', b: 'east', kind: 'alliance', note: '', sources: [] }], sources: {} });
    const before = p.reputation[WEST - 1];
    p.breakTreaty(WEST, p.treatyBetween(WEST, EAST)!);
    expect(p.reputation[WEST - 1]).toBe(before - 25);
    expect(p.opinionOf(EAST, WEST)).toBeLessThan(0);
    expect(typeof game.attack(WEST, cell(14, 2), 1000)).toBe('object');
  });

  it('bring an ally into a war when it borders the aggressor', () => {
    let joined = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const { game } = threeHouses(seed, { relations: [{ a: 'east', b: 'south', kind: 'alliance', note: '', sources: [] }], sources: {} });
      game.attack(WEST, cell(14, 2), 2000);
      if (game.drainEvents().some((e) => e.type === 'allyJoined' && e.faction === SOUTH)) joined++;
    }
    expect(joined).toBeGreaterThan(0);
  });
});

describe('treaties', () => {
  it('a ceasefire ends a war, blocks attacks, then expires after a year', () => {
    const { game, p } = threeHouses(1, undefined, 'west');
    game.attack(WEST, cell(14, 2), 2000);
    expect(p.atWar(WEST, EAST)).toBe(true);
    // Make peace attractive to the East: it is losing badly.
    game.faction(EAST).troops = 500;
    game.faction(WEST).troops = 20000;
    const result = p.propose(WEST, EAST, 'ceasefire');
    expect(result.accepted).toBe(true);
    expect(p.atWar(WEST, EAST)).toBe(false);
    expect(game.attack(WEST, cell(14, 3), 500)).toMatch(/ceasefire/);
    run(game, 13 * p.month);
    expect(p.treatyBetween(WEST, EAST)).toBeUndefined();
  });

  it('a ceasefire is refused when there is no war', () => {
    const { game, p } = threeHouses();
    expect(p.willingness(game.faction(EAST), game.faction(WEST), 'ceasefire')).toBe(0);
  });

  it('tribute moves gold from the weaker house every second', () => {
    const { game, p } = threeHouses(1, undefined, 'west');
    game.faction(EAST).troops = 1000;
    game.faction(WEST).troops = 30000;
    run(game, 20);
    expect(p.propose(WEST, EAST, 'tribute').accepted).toBe(true);
    const t = p.treatyBetween(WEST, EAST)!;
    expect(t.payer).toBe(EAST);
    expect(p.tradeIncome(game.faction(WEST)).gold).toBeCloseTo(t.amount!, 5);
    expect(p.tradeIncome(game.faction(EAST)).gold).toBeCloseTo(-t.amount!, 5);
  });
});

describe('trade', () => {
  it('moves salt to the buyer and gold to the seller', () => {
    const { game, p } = threeHouses();
    const r = p.openRoute(WEST, EAST);
    expect(typeof r).toBe('object');
    const west = p.tradeIncome(game.faction(WEST));
    const east = p.tradeIncome(game.faction(EAST));
    expect(west.salt).toBeCloseTo(-ROUTE_SALT, 5);
    expect(east.salt).toBeCloseTo(ROUTE_SALT, 5);
    expect(west.gold).toBeGreaterThan(east.gold);
    expect(east.gold).toBeLessThan(1);
  });

  it('is blockaded when the route crosses a house at war with the buyer', () => {
    const { game, p } = threeHouses();
    const r = p.openRoute(SOUTH, EAST);
    if (typeof r === 'string') throw new Error(r);
    // Send the route through a West cell, then put the West at war with the East.
    r.path.push(cell(5, 5));
    game.attack(WEST, cell(14, 2), 2000);
    run(game, 60);
    expect(r.blockedBy).toBe(WEST);
    expect(p.flowing(r)).toBe(false);
    expect(p.isBlockaded(EAST)).toBe(true);
  });

  it('can be raided by a neighbour for gold, at a cost in trust', () => {
    const { game, p } = threeHouses();
    const r = p.openRoute(EAST, SOUTH);
    if (typeof r === 'string') throw new Error(r);
    // Run the road along the border with the West.
    r.path.unshift(cell(13, 4), cell(13, 5), cell(13, 6));
    const gold = game.faction(WEST).gold;
    const trust = p.reputation[WEST - 1];
    expect(p.raid(WEST, r.id)).toBeNull();
    expect(game.faction(WEST).gold).toBeGreaterThan(gold);
    expect(p.reputation[WEST - 1]).toBeLessThan(trust);
    expect(p.flowing(r)).toBe(false);
    expect(p.atWar(WEST, EAST)).toBe(true);
  });

  it('is cut by an embargo', () => {
    const { game, p } = threeHouses();
    p.openRoute(EAST, WEST);
    p.applyEffect({ type: 'embargo', by: ['east'], target: 'west' });
    expect(p.routes).toHaveLength(0);
    expect(p.isEmbargoed(EAST, WEST)).toBe(true);
    expect(typeof p.openRoute(EAST, WEST)).toBe('string');
    expect(game.drainEvents().some((e) => e.type === 'embargo')).toBe(true);
  });
});

describe('spies', () => {
  it('reveal an army when they succeed and cost gold either way', () => {
    const { game, p } = threeHouses(3);
    const west = game.faction(WEST);
    west.gold = 5000;
    let revealed = false;
    for (let i = 0; i < 10 && !revealed; i++) {
      const before = west.gold;
      const r = p.spy(WEST, EAST, 'reveal');
      expect(typeof r).toBe('object');
      expect(west.gold).toBe(before - 150);
      revealed = p.isRevealed(WEST, EAST);
    }
    expect(revealed).toBe(true);
  });

  it('cost trust when caught', () => {
    const { game, p } = threeHouses(4);
    game.faction(WEST).gold = 100000;
    let caught = false;
    for (let i = 0; i < 60 && !caught; i++) {
      const r = p.spy(WEST, EAST, 'unrest');
      if (typeof r === 'object' && r.caught) caught = true;
    }
    expect(caught).toBe(true);
    expect(p.reputation[WEST - 1]).toBeLessThan(60);
  });
});
