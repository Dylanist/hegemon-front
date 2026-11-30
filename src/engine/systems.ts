import type { Game } from './game';
import { History } from './history';
import { Politics } from './politics';

/** Attaches the optional rule systems a scenario uses to a new game. */
export function createSystems(game: Game): Game {
  if (game.sc.history.leaders.length) game.history = new History(game);
  game.politics = new Politics(game);
  return game;
}
