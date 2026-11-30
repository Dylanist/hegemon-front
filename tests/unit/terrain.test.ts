import { describe, expect, it } from 'vitest';
import { TERRAIN, Terrain, isPassable } from '../../src/engine/terrain';
import { loadScenario } from '../../src/scenarios';

describe('terrain table', () => {
  it('ranks defence: mountains > rivers > forest > plains > coast', () => {
    const d = (t: Terrain) => TERRAIN[t].defence;
    expect(d(Terrain.Mountain)).toBeGreaterThan(d(Terrain.River));
    expect(d(Terrain.River)).toBeGreaterThan(d(Terrain.Forest));
    expect(d(Terrain.Forest)).toBeGreaterThan(d(Terrain.Plains));
    expect(d(Terrain.Plains)).toBeGreaterThan(d(Terrain.Coast));
  });

  it('ranks speed the opposite way', () => {
    const s = (t: Terrain) => TERRAIN[t].speed;
    expect(s(Terrain.Plains)).toBeGreaterThan(s(Terrain.Forest));
    expect(s(Terrain.Forest)).toBeGreaterThan(s(Terrain.River));
    expect(s(Terrain.River)).toBeGreaterThan(s(Terrain.Mountain));
  });

  it('treats sea, lakes and off-map land as impassable', () => {
    expect(isPassable(Terrain.Sea)).toBe(false);
    expect(isPassable(Terrain.Lake)).toBe(false);
    expect(isPassable(Terrain.OffMap)).toBe(false);
    for (const t of [Terrain.Plains, Terrain.Forest, Terrain.Mountain, Terrain.River, Terrain.Coast]) expect(isPassable(t)).toBe(true);
  });
});

describe('Sengoku map', () => {
  const { map } = loadScenario('sengoku-1560');

  const terrainAt = (lon: number, lat: number) => {
    const [x, y] = map.project(lon, lat);
    return map.terrain[Math.floor(y) * map.width + Math.floor(x)];
  };

  it('puts the Japanese Alps in the mountains', () => {
    // Around Mount Hotaka in the Hida range.
    expect(terrainAt(137.65, 36.29)).toBe(Terrain.Mountain);
  });

  it('puts the Nōbi plain around Kiyosu in the lowlands', () => {
    expect([Terrain.Plains, Terrain.River]).toContain(terrainAt(136.84, 35.22));
  });

  it('marks Lake Biwa as water', () => {
    expect(terrainAt(136.08, 35.25)).toBe(Terrain.Lake);
  });

  it('assigns every playable land cell to a province', () => {
    let orphans = 0;
    for (let i = 0; i < map.terrain.length; i++) if (isPassable(map.terrain[i]) && !map.province[i]) orphans++;
    expect(orphans).toBe(0);
  });
});
