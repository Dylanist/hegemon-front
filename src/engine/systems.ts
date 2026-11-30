import type { Game } from './game';
import { History } from './history';

/** Attaches the optional rule systems a scenario uses to a new game. */
export function createSystems(game: Game): Game {
  if (game.sc.history.leaders.length) game.history = new History(game);
  return game;
}
