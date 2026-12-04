import { describe, expect, it } from 'vitest';
import { Game } from '../../src/engine/game';
import { buildScenario } from '../../src/engine/scenario';
import { Terrain } from '../../src/engine/terrain';
import { cell, H, testCore, testMap, testGame, W } from './fixtures';

const WEST = 1;
const EAST = 2;

/** The test map with a strait of sea down columns 11 and 12. */
function strait() {
  const map = testMap();
  const terrain = Buffer.from(map.terrain, 'base64');
  const province = Buffer.from(map.province, 'base64');
  for (let y = 0; y < H; y++)
    for (const x of [11, 12]) {
      terrain[y * W + x] = Terrain.Sea;
      province[y * W + x] = 0;
    }
  for (let y = 0; y < H; y++) terrain[y * W + 10] = Terrain.Coast;
  map.terrain = terrain.toString('base64');
  map.province = province.toString('base64');
  const game = new Game({ scenario: buildScenario(testCore(), map), player: 'west', seed: 1 });
  game.ais.clear();
  return game;
}

describe('ports', () => {
  it('are needed to attack across the sea', () => {
    const game = strait();
    expect(game.attack(WEST, cell(14, 3), 2000)).toBe('Build a port to cross the sea.');
    game.placeBuilding('port', cell(10, 3), WEST);
    expect(typeof game.attack(WEST, cell(14, 3), 2000)).toBe('object');
  });

  it('can only be built on the coast', () => {
    const game = strait();
    game.faction(WEST).gold = 5000;
    expect(game.canBuild(WEST, 'port', cell(4, 4))).toBe('Ports must be built on the coast.');
    expect(game.canBuild(WEST, 'port', cell(10, 4))).toBeNull();
  });
});

describe('strikes', () => {
  function armed() {
    const game = testGame();
    game.faction(WEST).gold = 10000;
    game.placeBuilding('battery', cell(9, 5), WEST);
    return game;
  }

  it('need the weapon building', () => {
    const game = testGame();
    game.faction(WEST).gold = 10000;
    expect(game.canStrike(WEST, cell(14, 5))).toBe('Build a battery first.');
  });

  it('reach only enemy land within range of the building', () => {
    const game = armed();
    expect(game.canStrike(WEST, cell(14, 5))).toBeNull();
    expect(game.canStrike(WEST, cell(4, 5))).toMatch(/enemy land only/);
    game.sc.core.strike.range = 3;
    expect(game.canStrike(WEST, cell(20, 5))).toMatch(/Out of range/);
  });

  it('kill troops, then reload', () => {
    const game = armed();
    const east = game.faction(EAST);
    const before = east.troops;
    expect(game.strike(WEST, cell(14, 2))).toBeNull();
    expect(east.troops).toBeLessThan(before);
    expect(game.canStrike(WEST, cell(14, 2))).toMatch(/reloading/);
  });

  it('breach the defences of castle towns', () => {
    const game = armed();
    game.placeBuilding('city', cell(15, 2), EAST);
    expect(game.fortificationAt(cell(14, 2), EAST)).toBeGreaterThan(1);
    game.strike(WEST, cell(14, 2));
    expect(game.fortificationAt(cell(14, 2), EAST)).toBe(1);
  });

  it('hit harder with technology', () => {
    const kills = (level: number) => {
      const game = armed();
      game.upgradeById.set('heavy', { id: 'heavy', tab: 'technology', name: '', desc: '', costs: [1, 1], effects: { bombDamage: 0.4 } });
      game.faction(WEST).upgrades.heavy = level;
      const before = game.faction(EAST).troops;
      game.strike(WEST, cell(14, 2));
      return before - game.faction(EAST).troops;
    };
    expect(kills(2)).toBeGreaterThan(kills(0) * 1.5);
  });
});
