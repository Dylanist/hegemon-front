// Builds the pixel map for a scenario from open geodata.
//
//   npm run map -- src/scenarios/sengoku-1560
//
// Reads <scenario>/geography.json and the raw downloads in .cache/
// (see scripts/fetch-map-data.sh), writes <scenario>/map.json.
import fs from 'node:fs';
import path from 'node:path';
import { geoArea, geoMercator, geoPath } from 'd3-geo';
import type { Feature, Geometry, Polygon, MultiPolygon } from 'geojson';
import { PNG } from 'pngjs';
import { Terrain } from '../src/engine/terrain';

interface ProvinceSeed {
  id: string;
  name: string;
  kanji?: string;
  lat: number;
  lon: number;
  areas: string[];
}

interface Geography {
  bbox: { west: number; east: number; south: number; north: number };
  width: number;
  boundarySource: { file: string; filterKey: string; filterValue: string; nameKey: string };
  lakesFile?: string;
  terrainTiles: { dir: string; zoom: number };
  playableAreas: string[];
  terrainThresholds: { plainsBelow: number; mountainAbove: number; riverCatchmentCells: number };
  provinces: ProvinceSeed[];
}

const scenarioDir = process.argv[2] ?? 'src/scenarios/sengoku-1560';
const cacheDir = '.cache';
const geo: Geography = JSON.parse(fs.readFileSync(path.join(scenarioDir, 'geography.json'), 'utf8'));

const { west, east, south, north } = geo.bbox;
const W = geo.width;
const projection = geoMercator().fitWidth(W, {
  type: 'MultiPoint',
  coordinates: [
    [west, north],
    [east, north],
    [west, south],
    [east, south],
  ],
});
const H = Math.ceil(projection([west, south])![1]);
const N = W * H;
console.log(`grid ${W}x${H} (${N} cells)`);

// d3-geo treats clockwise rings as exteriors; Natural Earth ships the opposite
// orientation for some features, which d3 would read as "the whole globe minus this".
function rewind(geometry: Geometry): Geometry {
  const fixPolygon = (rings: number[][][]) => {
    const area = geoArea({ type: 'Polygon', coordinates: rings } as Polygon);
    return area > 2 * Math.PI ? rings.map((r) => [...r].reverse()) : rings;
  };
  if (geometry.type === 'Polygon') return { ...geometry, coordinates: fixPolygon(geometry.coordinates) };
  if (geometry.type === 'MultiPolygon')
    return { ...geometry, coordinates: geometry.coordinates.map(fixPolygon) } as MultiPolygon;
  return geometry;
}

// geoPath draws into any object with moveTo/lineTo/closePath, so we collect the
// projected rings and fill them ourselves with an even-odd scanline.
function rasterize(feature: Feature, onCell: (i: number) => void) {
  const rings: [number, number][][] = [];
  let current: [number, number][] = [];
  const ctx = {
    moveTo(x: number, y: number) {
      current = [[x, y]];
      rings.push(current);
    },
    lineTo(x: number, y: number) {
      current.push([x, y]);
    },
    closePath() {},
    arc() {},
    rect() {},
  };
  geoPath(projection, ctx as unknown as CanvasRenderingContext2D)(feature);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const r of rings)
    for (const [, y] of r) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  const y0 = Math.max(0, Math.floor(minY));
  const y1 = Math.min(H - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5;
    const xs: number[] = [];
    for (const r of rings) {
      for (let k = 0; k < r.length; k++) {
        const [ax, ay] = r[k];
        const [bx, by] = r[(k + 1) % r.length];
        if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) xs.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.ceil(xs[k] - 0.5));
      const xb = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = xa; x <= xb; x++) onCell(y * W + x);
    }
  }
}

// --- land and administrative areas ---------------------------------------
const admin = JSON.parse(fs.readFileSync(path.join(cacheDir, geo.boundarySource.file), 'utf8'));
const features: Feature[] = admin.features.filter(
  (f: Feature) => f.properties?.[geo.boundarySource.filterKey] === geo.boundarySource.filterValue,
);
const areaNames: string[] = [];
const areaOf = new Int16Array(N).fill(-1);
for (const f of features) {
  const name = f.properties![geo.boundarySource.nameKey] as string;
  const idx = areaNames.push(name) - 1;
  rasterize({ ...f, geometry: rewind(f.geometry) }, (i) => (areaOf[i] = idx));
}
const playable = new Set(geo.playableAreas);
for (const name of playable) if (!areaNames.includes(name)) throw new Error(`unknown area ${name}`);

const lake = new Uint8Array(N);
if (geo.lakesFile) {
  const lakes = JSON.parse(fs.readFileSync(path.join(cacheDir, geo.lakesFile), 'utf8'));
  for (const f of lakes.features as Feature[]) rasterize({ ...f, geometry: rewind(f.geometry) }, (i) => (lake[i] = 1));
}

// --- elevation from terrarium tiles ----------------------------------------
const zoom = geo.terrainTiles.zoom;
const tiles = new Map<string, PNG | null>();
function tile(tx: number, ty: number): PNG | null {
  const key = `${tx}_${ty}`;
  if (!tiles.has(key)) {
    const file = path.join(cacheDir, geo.terrainTiles.dir, `${zoom}_${key}.png`);
    tiles.set(key, fs.existsSync(file) ? PNG.sync.read(fs.readFileSync(file)) : null);
  }
  return tiles.get(key)!;
}
function elevationAt(lon: number, lat: number): number {
  const n = 2 ** zoom * 256;
  const px = ((lon + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const py = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  const t = tile(Math.floor(px / 256), Math.floor(py / 256));
  if (!t) return 0;
  const ix = Math.floor(px) % 256;
  const iy = Math.floor(py) % 256;
  const o = (iy * 256 + ix) * 4;
  return t.data[o] * 256 + t.data[o + 1] + t.data[o + 2] / 256 - 32768;
}

const isLand = (i: number) => areaOf[i] >= 0 && !lake[i];
const elev = new Float32Array(N);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!isLand(i)) continue;
    // Average a 3x3 sub-sample so single noisy pixels do not decide the class.
    let sum = 0;
    for (let sy = 0; sy < 3; sy++)
      for (let sx = 0; sx < 3; sx++) {
        const [lon, lat] = projection.invert!([x + (sx + 0.5) / 3, y + (sy + 0.5) / 3])!;
        sum += elevationAt(lon, lat);
      }
    elev[i] = Math.max(1, sum / 9);
  }
}

// --- rivers: priority-flood then D8 flow accumulation ------------------------
const NB = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
function neighbours(i: number): number[] {
  const x = i % W;
  const out: number[] = [];
  for (const d of NB) {
    const j = i + d;
    if (j < 0 || j >= N) continue;
    if (Math.abs((j % W) - x) > 1) continue;
    out.push(j);
  }
  return out;
}

class MinHeap {
  private k: number[] = [];
  private v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const { k, v } = this;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const { k, v } = this;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

const parent = new Int32Array(N).fill(-1);
const visited = new Uint8Array(N);
const order: number[] = [];
{
  const heap = new MinHeap();
  for (let i = 0; i < N; i++) {
    if (!isLand(i)) continue;
    const x = i % W;
    const y = (i / W) | 0;
    const edge = x === 0 || y === 0 || x === W - 1 || y === H - 1;
    if (edge || neighbours(i).some((j) => !isLand(j))) {
      visited[i] = 1;
      heap.push(elev[i], i);
    }
  }
  const filled = Float32Array.from(elev);
  while (heap.size) {
    const [h, i] = heap.pop();
    order.push(i);
    for (const j of neighbours(i)) {
      if (visited[j] || !isLand(j)) continue;
      visited[j] = 1;
      parent[j] = i;
      filled[j] = Math.max(filled[j], h + 0.01);
      heap.push(filled[j], j);
    }
  }
}
const accumulation = new Float32Array(N);
for (let k = order.length - 1; k >= 0; k--) {
  const i = order[k];
  accumulation[i] += 1;
  if (parent[i] >= 0) accumulation[parent[i]] += accumulation[i];
}

// --- terrain classes ---------------------------------------------------------
const th = geo.terrainThresholds;
const inPlay = (i: number) => isLand(i) && playable.has(areaNames[areaOf[i]]);
const terrain = new Uint8Array(N);
for (let i = 0; i < N; i++) {
  if (lake[i]) terrain[i] = Terrain.Lake;
  else if (areaOf[i] < 0) terrain[i] = Terrain.Sea;
  else if (!inPlay(i)) terrain[i] = Terrain.OffMap;
  else if (accumulation[i] >= th.riverCatchmentCells && elev[i] < th.mountainAbove) terrain[i] = Terrain.River;
  else if (elev[i] > th.mountainAbove) terrain[i] = Terrain.Mountain;
  else if (elev[i] > th.plainsBelow) terrain[i] = Terrain.Forest;
  else terrain[i] = Terrain.Plains;
}
for (let i = 0; i < N; i++) {
  if (terrain[i] !== Terrain.Plains && terrain[i] !== Terrain.Forest) continue;
  if (neighbours(i).some((j) => terrain[j] === Terrain.Sea)) terrain[i] = Terrain.Coast;
}

// --- provinces: constrained, terrain-weighted growth from seeds ---------------
const provinceOf = new Uint8Array(N); // province index + 1, 0 = none
const provinceAreas = geo.provinces.map((p) => new Set(p.areas.map((a) => areaNames.indexOf(a))));
const seedCell = geo.provinces.map((p, pi) => {
  const [sx, sy] = projection([p.lon, p.lat])!;
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < N; i++) {
    if (!inPlay(i) || !provinceAreas[pi].has(areaOf[i])) continue;
    const d = ((i % W) - sx) ** 2 + (((i / W) | 0) - sy) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (best < 0) throw new Error(`no land for province ${p.id}`);
  if (bestD > 36) console.warn(`seed for ${p.id} snapped ${Math.sqrt(bestD).toFixed(1)} cells`);
  return best;
});
{
  const cost = new Float32Array(N).fill(Infinity);
  const heap = new MinHeap();
  seedCell.forEach((c, pi) => {
    cost[c] = 0;
    provinceOf[c] = pi + 1;
    heap.push(0, c);
  });
  while (heap.size) {
    const [d, i] = heap.pop();
    if (d > cost[i]) continue;
    const pi = provinceOf[i] - 1;
    for (const j of neighbours(i)) {
      if (!inPlay(j) || !provinceAreas[pi].has(areaOf[j])) continue;
      const diagonal = Math.abs(j - i) !== 1 && Math.abs(j - i) !== W;
      let step = diagonal ? 1.414 : 1;
      step += Math.max(0, elev[j] - elev[i]) / 120;
      if (terrain[j] === Terrain.Mountain) step += 1.2;
      const nd = d + step;
      if (nd < cost[j]) {
        cost[j] = nd;
        provinceOf[j] = pi + 1;
        heap.push(nd, j);
      }
    }
  }
}
// Islands no seed could reach join the nearest province allowed in their area.
for (let i = 0; i < N; i++) {
  if (!inPlay(i) || provinceOf[i]) continue;
  const x = i % W;
  const y = (i / W) | 0;
  let best = -1;
  let bestD = Infinity;
  geo.provinces.forEach((_, pi) => {
    const c = seedCell[pi];
    const d = ((c % W) - x) ** 2 + (((c / W) | 0) - y) ** 2 + (provinceAreas[pi].has(areaOf[i]) ? 0 : 1e6);
    if (d < bestD) {
      bestD = d;
      best = pi;
    }
  });
  provinceOf[i] = best + 1;
}

const provinces = geo.provinces.map((p, pi) => {
  let count = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < N; i++)
    if (provinceOf[i] === pi + 1) {
      count++;
      sx += i % W;
      sy += (i / W) | 0;
    }
  // Label at the province cell closest to its centroid (centroids can fall in the sea).
  const cx = sx / count;
  const cy = sy / count;
  let label = seedCell[pi];
  let bestD = Infinity;
  for (let i = 0; i < N; i++)
    if (provinceOf[i] === pi + 1) {
      const d = ((i % W) - cx) ** 2 + (((i / W) | 0) - cy) ** 2;
      if (d < bestD) {
        bestD = d;
        label = i;
      }
    }
  return { id: p.id, name: p.name, kanji: p.kanji, cells: count, label: [label % W, (label / W) | 0] };
});

const elevationBytes = Uint8Array.from(elev, (e) => Math.min(255, Math.round(e / 16)));
const b64 = (a: Uint8Array) => Buffer.from(a).toString('base64');
const out = {
  width: W,
  height: H,
  projection: { type: 'mercator', scale: projection.scale(), translate: projection.translate() },
  terrain: b64(terrain),
  elevation: b64(elevationBytes),
  province: b64(provinceOf),
  provinces,
};
fs.writeFileSync(path.join(scenarioDir, 'map.json'), JSON.stringify(out));

const counts: Record<string, number> = {};
for (const t of terrain) counts[Terrain[t]] = (counts[Terrain[t]] ?? 0) + 1;
console.log('terrain', counts);
console.log(
  'smallest provinces',
  [...provinces]
    .sort((a, b) => a.cells - b.cells)
    .slice(0, 6)
    .map((p) => `${p.id}:${p.cells}`)
    .join(' '),
);

// Optional preview image for checking the result by eye.
const previewPath = process.env.MAP_PREVIEW;
if (previewPath) {
  const png = new PNG({ width: W, height: H });
  const colors: Record<number, [number, number, number]> = {
    [Terrain.Sea]: [150, 170, 165],
    [Terrain.Lake]: [130, 160, 170],
    [Terrain.Plains]: [225, 214, 180],
    [Terrain.Forest]: [160, 170, 120],
    [Terrain.Mountain]: [120, 105, 90],
    [Terrain.River]: [70, 110, 150],
    [Terrain.Coast]: [235, 225, 195],
    [Terrain.OffMap]: [200, 195, 185],
  };
  for (let i = 0; i < N; i++) {
    let [r, g, b] = colors[terrain[i]];
    const p = provinceOf[i];
    if (p && neighbours(i).some((j) => provinceOf[j] && provinceOf[j] !== p)) [r, g, b] = [40, 30, 30];
    png.data.set([r, g, b, 255], i * 4);
  }
  fs.writeFileSync(previewPath, PNG.sync.write(png));
}
