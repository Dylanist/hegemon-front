import { buildScenario, type MapFile, type Scenario, type ScenarioCore, type ScenarioHistory, type ScenarioPolitics } from '../engine/scenario';
import sengokuHistory from './sengoku-1560/history.json';
import sengokuPolitics from './sengoku-1560/politics.json';
import sengokuCore from './sengoku-1560/scenario.json';
import sengokuMap from './sengoku-1560/map.json';

// To add an era, create a folder with scenario.json, history.json,
// politics.json and a map.json from scripts/build-map.ts, then list it here.
const builders: Record<string, () => Scenario> = {
  'sengoku-1560': () => buildScenario(
      sengokuCore as unknown as ScenarioCore,
      sengokuMap as unknown as MapFile,
      sengokuHistory as unknown as ScenarioHistory,
      sengokuPolitics as unknown as ScenarioPolitics,
    ),
};

const cache = new Map<string, Scenario>();

export function loadScenario(id: string): Scenario {
  if (!cache.has(id)) {
    const build = builders[id];
    if (!build) throw new Error(`Unknown scenario ${id}`);
    cache.set(id, build());
  }
  return cache.get(id)!;
}

export const scenarioIds = Object.keys(builders);
