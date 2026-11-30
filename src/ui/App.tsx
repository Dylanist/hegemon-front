import { getRunner } from '../game/runner';
import { useUi } from '../game/store';
import { GameScreen } from './GameScreen';
import { TitleScreen } from './TitleScreen';

export function App() {
  const screen = useUi((s) => s.screen);
  const runner = getRunner();
  if (screen === 'game' && runner) return <GameScreen key={runner.game.seed.toString()} runner={runner} />;
  return <TitleScreen />;
}
