export enum Terrain {
  Sea = 0,
  Lake = 1,
  Plains = 2,
  Forest = 3,
  Mountain = 4,
  River = 5,
  Coast = 6,
  OffMap = 7,
}

export interface TerrainInfo {
  name: string;
  /** Multiplies what an attacker pays in troops to take one cell. */
  defence: number;
  /** Multiplies how many cells a front can take per tick. */
  speed: number;
  hint: string;
}

// Values are tuned for play, but the ordering follows how armies of the period
// actually moved: open rice plains were fastest, wooded hills slowed columns,
// river lines were the classic defensive line, and mountain passes were slowest.
export const TERRAIN: Record<number, TerrainInfo> = {
  [Terrain.Plains]: { name: 'Plains', defence: 1.0, speed: 1.0, hint: 'Open ground. Fast to cross, nothing to hide behind.' },
  [Terrain.Coast]: { name: 'Coast', defence: 0.9, speed: 1.0, hint: 'Open shore. Produces salt; easy to land on.' },
  [Terrain.Forest]: { name: 'Wooded hills', defence: 1.35, speed: 0.7, hint: 'Slows attackers and favours the defender.' },
  [Terrain.River]: { name: 'River', defence: 1.6, speed: 0.55, hint: 'A river line is costly to force.' },
  [Terrain.Mountain]: { name: 'Mountains', defence: 1.9, speed: 0.4, hint: 'Passes and ridges. Very slow, very costly.' },
};

export const isPassable = (t: number) => t >= Terrain.Plains && t <= Terrain.Coast;
