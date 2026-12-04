import { Game } from '../../src/engine/game';
import {
  buildScenario,
  type MapFile,
  type ScenarioCore,
  type ScenarioHistory,
  type ScenarioPolitics,
} from '../../src/engine/scenario';
import { Terrain } from '../../src/engine/terrain';

export const W = 24;
export const H = 12;

/**
 * A 24x12 test map: "west" holds x < 12, "east" holds x >= 12. The lower half
 * has a band of mountains at x = 12..14, the upper half is open plains, and
 * the right-most column is coast.
 */
export function testMap(): MapFile {
  const terrain = new Uint8Array(W * H).fill(Terrain.Plains);
  const province = new Uint8Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      province[i] = x < 12 ? 1 : 2;
      if (y >= 6 && x >= 12 && x <= 14) terrain[i] = Terrain.Mountain;
      if (x === W - 1) terrain[i] = Terrain.Coast;
    }
  const b64 = (a: Uint8Array) => Buffer.from(a).toString('base64');
  return {
    width: W,
    height: H,
    // x = longitude in degrees, y = 6 at the equator: lets tests place capitals by cell.
    projection: { type: 'mercator', scale: 180 / Math.PI, translate: [0, 6] },
    terrain: b64(terrain),
    elevation: b64(new Uint8Array(W * H)),
    province: b64(province),
    provinces: [
      { id: 'west', name: 'West', cells: 144, label: [6, 6] },
      { id: 'east', name: 'East', cells: 144, label: [18, 6] },
    ],
  };
}

export function testCore(overrides: Partial<ScenarioCore> = {}): ScenarioCore {
  return {
    id: 'test',
    defaultFaction: 'west',
    title: 'Test',
    subtitle: 'Test',
    region: 'Test',
    start: '1560-06-01',
    end: '1600-01-01',
    monthSeconds: 5,
    calendarNote: '',
    estimatesNote: '',
    victoryShare: 0.99,
    tradeGood: { id: 'salt', name: 'Salt', note: '', production: 0.06, consumption: 0.25 },
    strike: { weapon: 'bombardment', building: 'Battery', verb: 'Bombard', desc: '', buildCost: 800, cost: 250, range: 24, radius: 4, power: 1.6, cooldownMonths: 4 },
    factions: [
      {
        id: 'west',
        name: 'West',
        kanji: '西',
        color: '#aa3322',
        provinces: ['west'],
        capital: { name: 'W', lat: 0, lon: 3 },
        troops: { value: 6000, basis: 'game', note: '' },
        gold: 2000,
        leaders: ['west-a', 'west-b'],
        playable: true,
        blurb: '',
      },
      {
        id: 'east',
        name: 'East',
        kanji: '東',
        color: '#2233aa',
        provinces: ['east'],
        capital: { name: 'E', lat: 0, lon: 20 },
        troops: { value: 6000, basis: 'game', note: '' },
        gold: 2000,
        leaders: ['east-a'],
        playable: true,
        blurb: '',
      },
    ],
    neutral: { name: 'Local lords', density: 5, provinces: {} },
    upgrades: [
      { id: 'supply', tab: 'fronts', name: 'Supply', desc: '', costs: [100, 200], effects: { overextend: 0.1 } },
      { id: 'rearguard', tab: 'fronts', name: 'Rearguard', desc: '', costs: [100], effects: { retreatLoss: 0.33 } },
    ],
    sources: { s1: { title: 'Test source' } },
    ...overrides,
  };
}

export function testGame(
  opts: { player?: string | null; seed?: number; core?: Partial<ScenarioCore>; history?: ScenarioHistory; politics?: ScenarioPolitics } = {},
): Game {
  const scenario = buildScenario(testCore(opts.core), testMap(), opts.history, opts.politics);
  const game = new Game({ scenario, player: opts.player === undefined ? 'west' : opts.player, seed: opts.seed ?? 1 });
  // Tests drive every decision themselves.
  game.ais.clear();
  return game;
}

export const cell = (x: number, y: number) => y * W + x;
