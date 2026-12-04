// Scenario data model. A scenario is a folder of JSON files; the engine knows
// nothing about any particular era beyond what these types describe.

export interface Source {
  title: string;
  url?: string;
  note?: string;
}

/** A number the game uses, with an honest statement of where it comes from. */
export interface Estimate {
  value: number;
  basis: 'source' | 'game';
  note: string;
  sources?: string[];
}

export interface Place {
  name: string;
  kanji?: string;
  lat: number;
  lon: number;
}

export interface FactionDef {
  id: string;
  name: string;
  kanji: string;
  color: string;
  provinces: string[];
  capital: Place;
  troops: Estimate;
  gold: number;
  leaders: string[];
  playable: boolean;
  blurb: string;
  /** Marks a start that is much harder than the rest, shown on the title screen. */
  hardStart?: string;
}

export interface Bonuses {
  attack: number;
  defence: number;
  mountainAttack: number;
  plainsSpeed: number;
  growth: number;
  gold: number;
  spy: number;
  naval: number;
  siege: number;
}

export type DeathRule =
  | { kind: 'date' }
  | { kind: 'loseProvince'; province: string }
  | { kind: 'frontDestroyedBy'; by: string; before: string };

export interface LeaderDef {
  id: string;
  faction: string;
  name: string;
  /** What the person was called at the scenario start, if different. */
  nameAtStart?: string;
  born: string;
  died?: string;
  death: DeathRule;
  deathNote: string;
  strengths: string[];
  weakness: string;
  story: string;
  strategy: string;
  strategyNote: string;
  bonuses?: Partial<Bonuses>;
  succession?: { troopLoss?: number; unrestMonths?: number; note: string };
  sources: string[];
}

export type EffectKey =
  | 'troopGrowth'
  | 'attack'
  | 'defence'
  | 'plainsSpeed'
  | 'overextend'
  | 'fortDefence'
  | 'retreatLoss'
  | 'siege'
  | 'bombs'
  | 'bombDamage'
  | 'bombCooldown';

export type UpgradeTab = 'military' | 'fronts' | 'technology';

export interface UpgradeDef {
  id: string;
  tab: UpgradeTab;
  name: string;
  desc: string;
  history?: string;
  costs: number[];
  effects: Partial<Record<EffectKey, number>>;
}

export interface NeutralDef {
  name: string;
  density: number;
  provinces: Record<string, { holder?: string; density?: number }>;
}

export interface TradeGoodDef {
  id: string;
  name: string;
  kanji?: string;
  note: string;
  /** Produced per coastal cell per second. */
  production: number;
  /** Consumed per 1,000 troops per second. */
  consumption: number;
}

export interface CounterDef {
  id: string;
  name: string;
  against: string[];
  trigger: 'counterOverextended' | 'defendFortifiedWithFirearms' | 'siegeBlockaded' | 'outlastOffensive' | 'embargo';
  bonus: number;
  /** Upgrade the countering side must own for the counter to apply. */
  requiresUpgrade?: string;
  explanation: string;
  history: string;
  sources: string[];
}

export interface BattleDef {
  id: string;
  name: string;
  kanji?: string;
  date: string;
  window: [string, string];
  attackers: string[];
  defenders: string[];
  provinces: string[];
  realOutcome: string;
  strengths: string;
  debate: string;
  why: string;
  /** Faction id of the real winner, or 'inconclusive'. */
  realWinner: string;
  sources: string[];
}

export type EventEffect =
  | { type: 'alliance'; a: string; b: string }
  | { type: 'breakAlliance'; a: string; b: string; betrayer?: string }
  | { type: 'embargo'; by: string[]; target: string };

export interface EventDef {
  id: string;
  date: string;
  title: string;
  text: string;
  disputed?: string;
  effects?: EventEffect[];
  sources: string[];
}

export interface RelationDef {
  a: string;
  b: string;
  kind: 'alliance' | 'vassal';
  note: string;
  sources: string[];
}

/** The era's long-range weapon: a siege battery in 1560, a missile silo in a modern scenario. */
export interface StrikeDef {
  weapon: 'bombardment' | 'missile';
  /** Name of the building that fires it. */
  building: string;
  /** Verb on the strike button, such as "Bombard" or "Launch". */
  verb: string;
  desc: string;
  buildCost: number;
  /** Gold per strike. */
  cost: number;
  /** Cells from the building that a strike can reach. */
  range: number;
  radius: number;
  /** Troops killed per enemy cell hit, as a multiple of the enemy's troop density. */
  power: number;
  cooldownMonths: number;
}

export interface ScenarioCore {
  id: string;
  /** The house the one-button start plays; it should be forgiving for a first game. */
  defaultFaction: string;
  title: string;
  subtitle: string;
  region: string;
  start: string;
  end: string;
  /** Real seconds per in-game month at normal speed. */
  monthSeconds: number;
  calendarNote: string;
  estimatesNote: string;
  victoryShare: number;
  /** Fronts already moving when the scenario opens. */
  openingFronts?: { attacker: string; target: string; share: number; via?: string[]; note: string }[];
  tradeGood: TradeGoodDef;
  strike: StrikeDef;
  buildingNames?: Partial<Record<'city' | 'factory' | 'port', string>>;
  factions: FactionDef[];
  neutral: NeutralDef;
  upgrades: UpgradeDef[];
  sources: Record<string, Source>;
}

export interface ScenarioHistory {
  leaders: LeaderDef[];
  counters: CounterDef[];
  battles: BattleDef[];
  events: EventDef[];
  sources: Record<string, Source>;
}

export interface TradeRouteDef {
  seller: string;
  buyer: string;
  note: string;
  sources: string[];
}

export interface ScenarioPolitics {
  relations: RelationDef[];
  tradeRoutes?: TradeRouteDef[];
  sources: Record<string, Source>;
}

export interface MapFile {
  width: number;
  height: number;
  projection: { type: 'mercator'; scale: number; translate: [number, number] };
  terrain: string;
  elevation: string;
  province: string;
  provinces: { id: string; name: string; kanji?: string; cells: number; label: [number, number] }[];
}

export interface GameMap {
  width: number;
  height: number;
  terrain: Uint8Array;
  elevation: Uint8Array;
  /** Province index + 1 per cell; 0 for sea and off-map land. */
  province: Uint8Array;
  provinces: MapFile['provinces'];
  project(lon: number, lat: number): [number, number];
}

export interface Scenario {
  core: ScenarioCore;
  history: ScenarioHistory;
  politics: ScenarioPolitics;
  map: GameMap;
  sources: Record<string, Source>;
}

function decodeBase64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function decodeMap(file: MapFile): GameMap {
  const { scale, translate } = file.projection;
  return {
    width: file.width,
    height: file.height,
    terrain: decodeBase64(file.terrain),
    elevation: decodeBase64(file.elevation),
    province: decodeBase64(file.province),
    provinces: file.provinces,
    project(lon, lat) {
      const lambda = (lon * Math.PI) / 180;
      const phi = (lat * Math.PI) / 180;
      const x = scale * lambda + translate[0];
      const y = translate[1] - scale * Math.log(Math.tan(Math.PI / 4 + phi / 2));
      return [x, y];
    },
  };
}

const EMPTY_HISTORY: ScenarioHistory = { leaders: [], counters: [], battles: [], events: [], sources: {} };
const EMPTY_POLITICS: ScenarioPolitics = { relations: [], sources: {} };

export function buildScenario(
  core: ScenarioCore,
  mapFile: MapFile,
  history: ScenarioHistory = EMPTY_HISTORY,
  politics: ScenarioPolitics = EMPTY_POLITICS,
): Scenario {
  const map = decodeMap(mapFile);
  const provinceIds = new Set(map.provinces.map((p) => p.id));
  const factionIds = new Set(core.factions.map((f) => f.id));
  const sources = { ...core.sources, ...history.sources, ...politics.sources };

  const problems: string[] = [];
  const checkSources = (where: string, ids: string[] = []) => {
    for (const id of ids) if (!sources[id]) problems.push(`${where}: unknown source "${id}"`);
  };
  for (const f of core.factions) {
    for (const p of f.provinces) if (!provinceIds.has(p)) problems.push(`faction ${f.id}: unknown province ${p}`);
    checkSources(`faction ${f.id}`, f.troops.sources);
  }
  for (const id of Object.keys(core.neutral.provinces))
    if (!provinceIds.has(id)) problems.push(`neutral: unknown province ${id}`);
  for (const l of history.leaders) {
    if (!factionIds.has(l.faction)) problems.push(`leader ${l.id}: unknown faction ${l.faction}`);
    checkSources(`leader ${l.id}`, l.sources);
  }
  for (const b of history.battles) {
    for (const p of b.provinces) if (!provinceIds.has(p)) problems.push(`battle ${b.id}: unknown province ${p}`);
    checkSources(`battle ${b.id}`, b.sources);
  }
  for (const c of history.counters) checkSources(`counter ${c.id}`, c.sources);
  for (const e of history.events) checkSources(`event ${e.id}`, e.sources);
  for (const r of politics.relations) checkSources(`relation ${r.a}-${r.b}`, r.sources);
  for (const t of politics.tradeRoutes ?? []) checkSources(`trade ${t.seller}-${t.buyer}`, t.sources);
  if (problems.length) throw new Error(`Scenario ${core.id} is invalid:\n${problems.join('\n')}`);

  return { core, history, politics, map, sources };
}
