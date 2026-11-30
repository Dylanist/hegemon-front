// Runs AI-only matches headless and reports how each faction fares.
//
//   npm run balance -- --games 200 --years 30
//   npm run balance -- --games 1 --trace      (prints the course of one match)
import { Game } from '../src/engine/game';
import { createSystems } from '../src/engine/systems';
import { loadScenario } from '../src/scenarios';

const args = process.argv.slice(2);
const opt = (name: string, fallback: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : fallback;
};
const games = opt('games', 50);
const years = opt('years', 30);
const seedBase = opt('seed', 1);
const trace = args.includes('--trace');

const scenario = loadScenario('sengoku-1560');
const ids = scenario.core.factions.map((f) => f.id);
const wins: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
const shareSum: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
const alive: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
const reasons: Record<string, number> = {};
let ticks = 0;
const started = performance.now();

for (let g = 0; g < games; g++) {
  const game = new Game({ scenario, player: null, seed: seedBase + g });
  createSystems(game);
  const limit = Math.min(game.endTick, Math.round(years * 12 * scenario.core.monthSeconds * 10));
  while (!game.over && game.tick < limit) {
    game.step();
    if (trace && game.tick % 600 === 0) {
      const row = game.factions
        .filter((f) => f.alive)
        .map((f) => `${f.def.id}:${(100 * game.share(f)).toFixed(0)}%/${Math.round(f.troops / 1000)}k`)
        .join(' ');
      console.log(game.date, row);
    }
    if (trace) for (const e of game.drainEvents()) if (e.type === 'eliminated' || e.type === 'succession' || e.type === 'historyEvent') console.log(game.date, JSON.stringify(e));
    else game.events.length = 0;
  }
  ticks += game.tick;
  const top = game.over ? game.faction(game.over.winner) : game.leader();
  wins[top.def.id]++;
  reasons[game.over?.reason ?? 'limit'] = (reasons[game.over?.reason ?? 'limit'] ?? 0) + 1;
  for (const f of game.factions) {
    shareSum[f.def.id] += game.share(f);
    if (f.alive) alive[f.def.id]++;
  }
}

const secs = (performance.now() - started) / 1000;
console.log(`\n${games} games, ${years} years max, ${secs.toFixed(1)}s (${((ticks / secs) | 0).toLocaleString()} ticks/s)`);
console.log('end reasons', reasons);
console.log('faction      wins   win%   avg share   survived');
for (const id of ids) {
  console.log(
    `${id.padEnd(12)} ${String(wins[id]).padStart(4)}  ${((100 * wins[id]) / games).toFixed(1).padStart(5)}%   ${(
      (100 * shareSum[id]) /
      games
    )
      .toFixed(1)
      .padStart(6)}%   ${((100 * alive[id]) / games).toFixed(0).padStart(5)}%`,
  );
}
