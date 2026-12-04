import { isOverextended, type Attack } from '../engine/combat';
import { type Game, NEUTRAL, NONE } from '../engine/game';
import type { Politics } from '../engine/politics';
import { Terrain } from '../engine/terrain';

export type RGB = [number, number, number];

export function hexToRgb(hex: string): RGB {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export const TERRAIN_RGB: Record<number, RGB> = {
  [Terrain.Plains]: [222, 200, 138],
  [Terrain.Coast]: [228, 208, 150],
  [Terrain.Forest]: [176, 178, 116],
  [Terrain.Mountain]: [142, 142, 104],
  [Terrain.River]: [104, 140, 170],
  [Terrain.OffMap]: [176, 166, 136],
};

const OWNER_ALPHA = 0.74;
const FLASH_TICKS = 8;

export interface View {
  scale: number;
  ox: number;
  oy: number;
}

export interface Marker {
  x: number;
  y: number;
  r: number;
  attack: number;
}

export interface Effect {
  cell: number;
  from: number;
  start: number;
  weapon: 'bombardment' | 'missile';
  radius: number;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  start: number;
}

export class MapRenderer {
  readonly ctx: CanvasRenderingContext2D;
  private readonly off: HTMLCanvasElement;
  private readonly offCtx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly base: Uint8ClampedArray;
  private readonly factionRgb: RGB[];
  private readonly playerIdx: number;
  private seaOffset = '';
  private dpr = 1;
  private cssW = 0;
  private cssH = 0;
  private flashing: number[] = [];
  private labelCache: { idx: number; x: number; y: number; cells: number }[] = [];
  private labelFrame = 0;
  private provinceEdges = new Map<number, number[]>();
  view: View = { scale: 2, ox: 0, oy: 0 };
  selected = -1;
  hover = -1;
  markers: Marker[] = [];
  effects: Effect[] = [];
  private floaters: Floater[] = [];
  /** While true, the land you can attack pulses: the first-time attack hint. */
  showAttackable = false;
  private attackRing: number[] = [];
  private ringFrame = 0;
  insets = { top: 80, bottom: 110, left: 12, right: 12 };

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly game: Game,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.off = document.createElement('canvas');
    this.off.width = game.w;
    this.off.height = game.h;
    this.offCtx = this.off.getContext('2d')!;
    this.image = this.offCtx.createImageData(game.w, game.h);
    this.factionRgb = game.factions.map((f) => hexToRgb(f.def.color));
    this.playerIdx = game.player?.idx ?? -1;
    this.base = this.computeBase();
    this.makeSeaPattern();
    this.paintAll();
  }

  get width() {
    return this.cssW;
  }

  get height() {
    return this.cssH;
  }

  private computeBase(): Uint8ClampedArray {
    const { w, h, terrain } = this.game;
    const elev = this.game.sc.map.elevation;
    const out = new Uint8ClampedArray(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const rgb = TERRAIN_RGB[terrain[i]];
        if (!rgb) continue;
        // Light from the north-west, as on most printed relief maps.
        const a = elev[Math.max(0, y - 1) * w + Math.max(0, x - 1)];
        const b = elev[Math.min(h - 1, y + 1) * w + Math.min(w - 1, x + 1)];
        const shade = Math.max(0.72, Math.min(1.22, 1 + (a - b) * 0.035));
        out[i * 3] = rgb[0] * shade;
        out[i * 3 + 1] = rgb[1] * shade;
        out[i * 3 + 2] = rgb[2] * shade;
      }
    }
    return out;
  }

  private makeSeaPattern() {
    const tile = document.createElement('canvas');
    tile.width = 48;
    tile.height = 24;
    const c = tile.getContext('2d')!;
    c.fillStyle = '#2f4e78';
    c.fillRect(0, 0, 48, 24);
    c.strokeStyle = 'rgba(201, 164, 78, 0.22)';
    c.lineWidth = 1.2;
    for (const [ox, oy] of [
      [0, 6],
      [24, 18],
    ]) {
      c.beginPath();
      c.arc(ox + 12, oy + 6, 9, Math.PI * 1.15, Math.PI * 1.85);
      c.stroke();
      c.beginPath();
      c.arc(ox + 12, oy + 6, 5, Math.PI * 1.2, Math.PI * 1.8);
      c.stroke();
    }
    // The sea is the canvas's CSS background: the browser composites it, so the
    // canvas only redraws land and overlays each frame.
    this.canvas.style.backgroundColor = '#2f4e78';
    this.canvas.style.backgroundImage = `url(${tile.toDataURL()})`;
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    // Pixel art gains little past 1.5x density, and a 2x canvas costs nearly twice the fill.
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.cssW = rect.width;
    this.cssH = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
  }

  fitTo(cells?: [number, number, number, number]) {
    const { w, h } = this.game;
    const [x0, y0, x1, y1] = cells ?? [0, 0, w, h];
    const availW = this.cssW - this.insets.left - this.insets.right;
    const availH = this.cssH - this.insets.top - this.insets.bottom;
    const scale = Math.max(0.5, Math.min(availW / (x1 - x0), availH / (y1 - y0)));
    this.view.scale = scale;
    this.view.ox = this.insets.left + (availW - (x1 - x0) * scale) / 2 - x0 * scale;
    this.view.oy = this.insets.top + (availH - (y1 - y0) * scale) / 2 - y0 * scale;
  }

  /** Centres the view on a cell at a comfortable zoom. */
  focusCell(cell: number, scale = Math.max(this.view.scale, 3)) {
    const x = cell % this.game.w;
    const y = (cell / this.game.w) | 0;
    this.view.scale = scale;
    const cy = this.insets.top + (this.cssH - this.insets.top - this.insets.bottom) / 2;
    this.view.ox = this.cssW / 2 - (x + 0.5) * scale;
    this.view.oy = cy - (y + 0.5) * scale;
  }

  screenToCell(sx: number, sy: number): number {
    const x = Math.floor((sx - this.view.ox) / this.view.scale);
    const y = Math.floor((sy - this.view.oy) / this.view.scale);
    if (x < 0 || y < 0 || x >= this.game.w || y >= this.game.h) return -1;
    return y * this.game.w + x;
  }

  cellToScreen(cell: number): [number, number] {
    const x = (cell % this.game.w) + 0.5;
    const y = ((cell / this.game.w) | 0) + 0.5;
    return [x * this.view.scale + this.view.ox, y * this.view.scale + this.view.oy];
  }

  pan(dx: number, dy: number) {
    this.view.ox += dx;
    this.view.oy += dy;
    this.clampView();
  }

  zoomAt(sx: number, sy: number, factor: number) {
    const next = Math.max(0.6, Math.min(28, this.view.scale * factor));
    const k = next / this.view.scale;
    this.view.ox = sx - (sx - this.view.ox) * k;
    this.view.oy = sy - (sy - this.view.oy) * k;
    this.view.scale = next;
    this.clampView();
  }

  private clampView() {
    const { w, h } = this.game;
    const s = this.view.scale;
    const margin = 120;
    this.view.ox = Math.min(this.cssW - margin, Math.max(margin - w * s, this.view.ox));
    this.view.oy = Math.min(this.cssH - margin, Math.max(margin - h * s, this.view.oy));
  }

  // --- pixel layer -----------------------------------------------------------

  paintAll() {
    for (let i = 0; i < this.game.n; i++) this.paintCell(i);
    this.offCtx.putImageData(this.image, 0, 0);
  }

  private paintCell(i: number) {
    const g = this.game;
    const d = this.image.data;
    const o = i * 4;
    const t = g.terrain[i];
    if (t === Terrain.Sea || t === Terrain.Lake) {
      d[o + 3] = 0;
      return;
    }
    const w = g.w;
    const x = i % w;
    const y = (i / w) | 0;
    let r = this.base[i * 3];
    let gg = this.base[i * 3 + 1];
    let b = this.base[i * 3 + 2];
    const owner = g.owner[i];

    if (t === Terrain.OffMap) {
      const hatch = (x + y) % 4 === 0 ? 0.88 : 1;
      d[o] = r * hatch;
      d[o + 1] = gg * hatch;
      d[o + 2] = b * hatch;
      d[o + 3] = 255;
      return;
    }

    const left = x > 0 ? i - 1 : -1;
    const right = x < w - 1 ? i + 1 : -1;
    const up = i - w;
    const down = i + w < g.n ? i + w : -1;
    let ownerEdge = false;
    let provinceEdge = false;
    let coast = false;
    for (const nb of [left, right, up, down]) {
      if (nb < 0) continue;
      if (g.terrain[nb] === Terrain.Sea) coast = true;
      const no = g.owner[nb];
      if (no !== owner && no !== NONE) ownerEdge = true;
      if (g.province[nb] && g.province[nb] !== g.province[i]) provinceEdge = true;
    }

    if (owner !== NEUTRAL && owner !== NONE) {
      const [fr, fg, fb] = this.factionRgb[owner - 1];
      r = r * (1 - OWNER_ALPHA) + fr * OWNER_ALPHA;
      gg = gg * (1 - OWNER_ALPHA) + fg * OWNER_ALPHA;
      b = b * (1 - OWNER_ALPHA) + fb * OWNER_ALPHA;
      if (ownerEdge && owner === this.playerIdx) {
        r = 250;
        gg = 244;
        b = 226;
      } else if (ownerEdge) {
        r = fr * 0.45;
        gg = fg * 0.45;
        b = fb * 0.45;
      } else if (provinceEdge) {
        r *= 0.88;
        gg *= 0.88;
        b *= 0.88;
      }
      // Unsettled ground is drawn as a stipple so overextension is visible.
      if (g.capturedBy[i] >= 0 && !ownerEdge && (x + y) % 2 === 0) {
        r = Math.min(255, r * 1.25 + 20);
        gg = Math.min(255, gg * 1.25 + 20);
        b = Math.min(255, b * 1.25 + 20);
      }
      const age = g.tick - g.capturedAt[i];
      if (age >= 0 && age < FLASH_TICKS) {
        const k = 1 - age / FLASH_TICKS;
        r += (250 - r) * k * 0.7;
        gg += (240 - gg) * k * 0.7;
        b += (215 - b) * k * 0.7;
        this.flashing.push(i);
      }
    } else {
      const grey = (r + gg + b) / 3;
      r = r * 0.55 + grey * 0.45;
      gg = gg * 0.55 + grey * 0.45;
      b = b * 0.55 + grey * 0.45;
      if (provinceEdge) {
        r *= 0.82;
        gg *= 0.8;
        b *= 0.76;
      }
    }
    if (coast && !ownerEdge) {
      r *= 0.8;
      gg *= 0.78;
      b *= 0.74;
    }
    d[o] = r;
    d[o + 1] = gg;
    d[o + 2] = b;
    d[o + 3] = 255;
  }

  private updatePixels() {
    const g = this.game;
    const dirty = g.drainDirty();
    const flashes = this.flashing;
    this.flashing = [];
    if (dirty.length === 0 && flashes.length === 0) return;
    const w = g.w;
    const touched = new Set<number>(flashes);
    for (const c of dirty) {
      touched.add(c);
      if (c % w > 0) touched.add(c - 1);
      if (c % w < w - 1) touched.add(c + 1);
      if (c >= w) touched.add(c - w);
      if (c + w < g.n) touched.add(c + w);
    }
    for (const c of touched) this.paintCell(c);
    this.offCtx.putImageData(this.image, 0, 0);
  }

  // --- frame -------------------------------------------------------------------

  render(now: number) {
    this.updatePixels();
    const { ctx, dpr, view } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const offset = `${Math.round(view.ox)}px ${Math.round(view.oy)}px`;
    if (offset !== this.seaOffset) {
      this.seaOffset = offset;
      this.canvas.style.backgroundPosition = offset;
    }

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.off, view.ox, view.oy, this.game.w * view.scale, this.game.h * view.scale);

    if (this.hover >= 0 && this.game.province[this.hover] !== this.game.province[this.selected])
      this.drawProvinceOutline(this.hover, 'rgba(43,30,23,0.35)');
    if (this.selected >= 0) this.drawProvinceOutline(this.selected, 'rgba(43,30,23,0.9)');
    this.drawRoutes(now);
    this.drawFrontLines(now);
    if (this.showAttackable) this.drawAttackable(now);
    this.drawFactionLabels();
    if (view.scale >= 3.2) this.drawProvinceLabels();
    this.drawBuildings();
    this.drawFronts(now);
    this.drawEffects(now);
    this.drawFloaters(now);
    if (this.selected >= 0) this.drawReticle(this.selected);
  }

  private edgesOf(province: number): number[] {
    let edges = this.provinceEdges.get(province);
    if (!edges) {
      edges = [];
      const g = this.game;
      for (let i = 0; i < g.n; i++) {
        if (g.province[i] !== province) continue;
        const x = i % g.w;
        if (
          (x > 0 && g.province[i - 1] !== province) ||
          (x < g.w - 1 && g.province[i + 1] !== province) ||
          (i >= g.w && g.province[i - g.w] !== province) ||
          (i + g.w < g.n && g.province[i + g.w] !== province)
        )
          edges.push(i);
      }
      this.provinceEdges.set(province, edges);
    }
    return edges;
  }

  private drawProvinceOutline(cell: number, color: string) {
    const p = this.game.province[cell];
    if (!p) return;
    const { ctx, view } = this;
    const s = view.scale;
    ctx.fillStyle = color;
    const dot = Math.max(1, s * 0.45);
    for (const c of this.edgesOf(p)) {
      const x = (c % this.game.w) * s + view.ox + (s - dot) / 2;
      const y = ((c / this.game.w) | 0) * s + view.oy + (s - dot) / 2;
      ctx.fillRect(x, y, dot, dot);
    }
  }

  private drawReticle(cell: number) {
    const [x, y] = this.cellToScreen(cell);
    const { ctx } = this;
    const r = Math.max(7, this.view.scale * 1.6);
    ctx.strokeStyle = '#2b1e17';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#f3eedf';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r + 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawFactionLabels() {
    const g = this.game;
    if (this.labelFrame-- <= 0) {
      this.labelFrame = 30;
      const sums = g.factions.map((f) => ({ idx: f.idx, x: 0, y: 0, cells: 0 }));
      for (let i = 0; i < g.n; i += 2) {
        const o = g.owner[i];
        if (o === NEUTRAL || o === NONE) continue;
        const s = sums[o - 1];
        s.x += i % g.w;
        s.y += (i / g.w) | 0;
        s.cells++;
      }
      this.labelCache = sums.filter((s) => s.cells > 12).map((s) => ({ ...s, x: s.x / s.cells, y: s.y / s.cells }));
    }
    const { ctx, view } = this;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = view.scale > 7 ? Math.max(0.25, 1 - (view.scale - 7) / 8) : 1;
    for (const l of this.labelCache) {
      const f = g.faction(l.idx);
      const size = Math.max(10, Math.min(26, Math.sqrt(l.cells) * view.scale * 0.2));
      const x = (l.x + 0.5) * view.scale + view.ox;
      const y = (l.y + 0.5) * view.scale + view.oy;
      ctx.font = `700 ${size}px "Shippori Mincho B1", serif`;
      ctx.lineWidth = Math.max(3, size / 5);
      ctx.strokeStyle = 'rgba(243, 238, 223, 0.85)';
      ctx.strokeText(f.def.name, x, y);
      ctx.fillStyle = '#2b1e17';
      ctx.fillText(f.def.name, x, y);
    }
    ctx.globalAlpha = 1;
  }

  private drawProvinceLabels() {
    const { ctx, view } = this;
    const g = this.game;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = Math.min(15, 6 + view.scale * 0.9);
    ctx.font = `500 ${size}px "Shippori Mincho B1", serif`;
    ctx.lineWidth = 3;
    for (const p of g.sc.map.provinces) {
      const x = (p.label[0] + 0.5) * view.scale + view.ox;
      const y = (p.label[1] + 0.5) * view.scale + view.oy + size * 1.6;
      if (x < -50 || y < -50 || x > this.cssW + 50 || y > this.cssH + 50) continue;
      ctx.strokeStyle = 'rgba(243, 238, 223, 0.7)';
      ctx.strokeText(p.name, x, y);
      ctx.fillStyle = 'rgba(43, 30, 23, 0.8)';
      ctx.fillText(p.name, x, y);
    }
  }

/** Trade routes: gold dashes when flowing, cinnabar when blockaded or raided. */
  private drawRoutes(now: number) {
    const politics = this.game.politics as Politics | null;
    if (!politics) return;
    const { ctx } = this;
    const me = this.game.player?.idx ?? -1;
    for (const r of politics.routes) {
      const mine = r.seller === me || r.buyer === me;
      const ok = politics.flowing(r);
      const pts: [number, number][] = [];
      for (let i = 0; i < r.path.length; i += 3) pts.push(this.cellToScreen(r.path[i]));
      pts.push(this.cellToScreen(r.path[r.path.length - 1]));
      ctx.lineWidth = mine ? 2.5 : 1.5;
      ctx.lineCap = 'round';
      ctx.strokeStyle = ok ? (mine ? 'rgba(122, 84, 18, 0.95)' : 'rgba(122, 84, 18, 0.55)') : 'rgba(179, 54, 31, 0.85)';
      ctx.setLineDash(ok ? [6, 5] : [2, 5]);
      ctx.lineDashOffset = ok ? -((now / 60) % 11) : 0;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }
  }

  private drawBuildings() {
    const { ctx, view } = this;
    const g = this.game;
    const size = Math.max(5, Math.min(22, view.scale * 2.6));
    for (const b of g.buildings) {
      const [x, y] = this.cellToScreen(b.cell);
      if (x < -30 || y < -30 || x > this.cssW + 30 || y > this.cssH + 30) continue;
      drawBuildingGlyph(ctx, b.kind, x, y, size, g.faction(b.owner).def.color);
    }
  }

  frontAnchor(a: Attack): number {
    const g = this.game;
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (let k = a.fresh.length - 1; k >= a.freshHead && n < 40; k--) {
      const c = a.fresh[k];
      if (g.owner[c] !== a.attacker) continue;
      sx += c % g.w;
      sy += (c / g.w) | 0;
      n++;
    }
    if (n === 0) {
      for (const c of a.frontier) {
        sx += c % g.w;
        sy += (c / g.w) | 0;
        if (++n >= 40) break;
      }
    }
    if (n === 0) return a.focus;
    return Math.round(sy / n) * g.w + Math.round(sx / n);
  }

  private drawFronts(now: number) {
    const g = this.game;
    const { ctx } = this;
    this.markers = [];
    const playerIdx = g.player?.idx ?? -1;
    const involves = (a: Attack) => a.attacker === playerIdx || a.target === playerIdx;
    // Fronts that matter to the player first, then the largest; a banner that
    // would sit on top of one already drawn is skipped so clusters stay readable.
    const order = g.attacks
      .filter((a) => a.state !== 'withdrawing')
      .sort((p, q) => Number(involves(q)) - Number(involves(p)) || q.troops - p.troops);
    for (const a of order) {
      const involvesPlayer = involves(a);
      if (!involvesPlayer && a.troops < 1500 && this.view.scale < 2.5) continue;
      const [x, y] = this.cellToScreen(this.frontAnchor(a));
      if (x < -40 || y < -40 || x > this.cssW + 40 || y > this.cssH + 40) continue;
      if (this.markers.some((m) => Math.abs(m.x - x) < 26 && Math.abs(m.y + 13 - y) < 30)) continue;
      const over = isOverextended(g, a);
      const h = involvesPlayer ? 26 : 20;
      drawBanner(ctx, x, y, h, g.faction(a.attacker).def.color, over, now, a.state === 'holding');
      const label = formatTroops(a.troops);
      ctx.font = `700 ${involvesPlayer ? 12 : 10}px "Zen Kaku Gothic New", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const tw = ctx.measureText(label).width + 8;
      ctx.fillStyle = over ? '#b3361f' : '#2b1e17';
      roundRect(ctx, x - tw / 2, y + 3, tw, 15, 7);
      ctx.fill();
      ctx.fillStyle = '#f3eedf';
      ctx.fillText(label, x, y + 4.5);
      this.markers.push({ x, y: y - h / 2, r: Math.max(18, h * 0.8), attack: a.id });
    }
  }

  private drawEffects(now: number) {
    const { ctx } = this;
    this.effects = this.effects.filter((e) => now - e.start < 1600);
    for (const e of this.effects) {
      const t = (now - e.start) / 1600;
      const [x, y] = this.cellToScreen(e.cell);
      const radius = e.radius * this.view.scale;
      if (e.weapon === 'missile' && e.from >= 0) {
        // Arc from the silo, then a single large blast.
        const [fx, fy] = this.cellToScreen(e.from);
        const p = Math.min(1, t * 2.2);
        const cx = (fx + x) / 2;
        const cy = Math.min(fy, y) - Math.hypot(x - fx, y - fy) * 0.4;
        ctx.strokeStyle = `rgba(43, 30, 23, ${0.7 * (1 - t)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let k = 0; k <= 20 * p; k++) {
          const u = k / 20;
          const px = (1 - u) * (1 - u) * fx + 2 * (1 - u) * u * cx + u * u * x;
          const py = (1 - u) * (1 - u) * fy + 2 * (1 - u) * u * cy + u * u * y;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        if (p >= 1) this.blast(x, y, radius * 1.2, (t - 0.45) / 0.55);
      } else {
        // A barrage: staggered impacts scattered over the target area.
        for (let k = 0; k < 7; k++) {
          const delay = k * 0.09;
          const local = (t - delay) / 0.5;
          if (local < 0 || local > 1) continue;
          const angle = k * 2.4 + e.cell;
          const dist = radius * 0.6 * ((k * 37) % 10) / 10;
          this.blast(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, radius * 0.45, local);
        }
      }
    }
  }

  private blast(x: number, y: number, r: number, t: number) {
    if (t < 0 || t > 1) return;
    const { ctx } = this;
    ctx.fillStyle = `rgba(255, 196, 92, ${0.85 * (1 - t)})`;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2, r * (0.3 + t * 0.7)), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(179, 54, 31, ${1 - t})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(3, r * (0.5 + t)), 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(43, 30, 23, ${0.3 * (1 - t)})`;
    ctx.beginPath();
    ctx.arc(x, y - t * 16, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Floating numbers that rise and fade where something happened. */
  floatAt(cell: number, text: string, color = '#2b1e17') {
    this.floaters.push({ x: (cell % this.game.w) + 0.5, y: ((cell / this.game.w) | 0) + 0.5, text, color, start: performance.now() });
    if (this.floaters.length > 12) this.floaters.shift();
  }

  floatAtScreen(sx: number, sy: number, text: string, color = '#2b1e17') {
    this.floaters.push({ x: (sx - this.view.ox) / this.view.scale, y: (sy - this.view.oy) / this.view.scale, text, color, start: performance.now() });
  }

  private drawFloaters(now: number) {
    const { ctx, view } = this;
    this.floaters = this.floaters.filter((f) => now - f.start < 1400);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const f of this.floaters) {
      const t = (now - f.start) / 1400;
      const x = f.x * view.scale + view.ox;
      const y = f.y * view.scale + view.oy - 10 - t * 34;
      ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.font = '800 16px "Zen Kaku Gothic New", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(250, 244, 226, 0.95)';
      ctx.strokeText(f.text, x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  /** Fronts the player is part of shimmer along the line of contact. */
  private drawFrontLines(now: number) {
    const g = this.game;
    const { ctx, view } = this;
    const me = this.playerIdx;
    const s = view.scale;
    const size = Math.max(1.5, s * 0.6);
    const pulse = 0.45 + 0.35 * Math.sin(now / 140);
    for (const a of g.attacks) {
      if (a.state !== 'advancing' || (a.attacker !== me && a.target !== me)) continue;
      ctx.fillStyle = a.attacker === me ? `rgba(250, 244, 226, ${pulse})` : `rgba(179, 54, 31, ${pulse})`;
      let k = 0;
      for (const c of a.frontier) {
        if (k++ > 600) break;
        ctx.fillRect((c % g.w) * s + view.ox + (s - size) / 2, ((c / g.w) | 0) * s + view.oy + (s - size) / 2, size, size);
      }
    }
  }

  /** The ring of land the player can attack right now, pulsing gently. */
  private drawAttackable(now: number) {
    const g = this.game;
    const me = this.playerIdx;
    if (me < 0) return;
    if (this.ringFrame-- <= 0) {
      this.ringFrame = 20;
      this.attackRing = [];
      const touches = (i: number, who: number) => {
        const x = i % g.w;
        return (x > 0 && g.owner[i - 1] === who) || (x < g.w - 1 && g.owner[i + 1] === who) || (i >= g.w && g.owner[i - g.w] === who) || (i + g.w < g.n && g.owner[i + g.w] === who);
      };
      // Allies and houses under treaty cannot be attacked, so they do not glow.
      const open = new Map<number, boolean>();
      const attackable = (o: number) => {
        if (o === me || o === NONE) return false;
        let ok = open.get(o);
        if (ok === undefined) open.set(o, (ok = !g.politics?.attackBlocked(me, o)));
        return ok;
      };
      const first = new Set<number>();
      for (let i = 0; i < g.n; i++) if (attackable(g.owner[i]) && touches(i, me)) first.add(i);
      for (const i of first) {
        this.attackRing.push(i);
        for (const j of [i - 1, i + 1, i - g.w, i + g.w]) if (j >= 0 && j < g.n && attackable(g.owner[j]) && !first.has(j)) this.attackRing.push(j);
      }
    }
    const { ctx, view } = this;
    const s = view.scale;
    // A light and dark checker shimmering in opposite phase: it shows on rivals
    // of any colour and on the pale unclaimed land alike.
    const pulse = 0.5 + 0.5 * Math.sin(now / 200);
    const light = `rgba(255, 248, 225, ${0.3 + 0.6 * pulse})`;
    const dark = `rgba(43, 30, 23, ${0.25 + 0.5 * (1 - pulse)})`;
    for (const c of this.attackRing) {
      const x = c % g.w;
      const y = (c / g.w) | 0;
      ctx.fillStyle = (x + y) % 2 ? light : dark;
      ctx.fillRect(x * s + view.ox, y * s + view.oy, s, s);
    }
  }

  markerAt(sx: number, sy: number): number {
    for (const m of this.markers) if ((m.x - sx) ** 2 + (m.y - sy) ** 2 <= m.r * m.r) return m.attack;
    return -1;
  }
}

export function formatTroops(n: number): string {
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.max(0, Math.round(n)));
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A nobori war banner on a pole, the standard marker of an army in the field. */
function drawBanner(ctx: CanvasRenderingContext2D, x: number, y: number, h: number, color: string, over: boolean, now: number, holding: boolean) {
  const sway = holding ? 0 : Math.sin(now / 260 + x) * 1.5;
  const top = y - h;
  ctx.strokeStyle = '#2b1e17';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, top);
  ctx.stroke();
  const fw = h * 0.42;
  ctx.beginPath();
  ctx.moveTo(x, top + 2);
  ctx.lineTo(x + fw + sway, top + 2);
  ctx.lineTo(x + fw + sway * 0.6, top + h * 0.72);
  ctx.lineTo(x, top + h * 0.72);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = over ? 2.5 : 1.2;
  ctx.strokeStyle = over ? '#b3361f' : '#2b1e17';
  if (over) ctx.setLineDash([3, 2]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#2b1e17';
  ctx.fillRect(x - 1, top, fw + 2 + sway, 2.5);
}

export function drawBuildingGlyph(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(1, s / 12);
  ctx.strokeStyle = '#2b1e17';
  if (s < 8) {
    ctx.fillStyle = kind === 'battery' ? '#2b1e17' : color;
    ctx.beginPath();
    ctx.arc(0, 0, s / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }
  const u = s / 10;
  if (kind === 'city') {
    // Castle keep: stone base, two roof tiers.
    ctx.beginPath();
    ctx.moveTo(-4 * u, 5 * u);
    ctx.lineTo(4 * u, 5 * u);
    ctx.lineTo(3.2 * u, 1.5 * u);
    ctx.lineTo(-3.2 * u, 1.5 * u);
    ctx.closePath();
    ctx.fillStyle = '#8a8070';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-5 * u, 1.5 * u);
    ctx.lineTo(5 * u, 1.5 * u);
    ctx.lineTo(2.5 * u, -1.5 * u);
    ctx.lineTo(-2.5 * u, -1.5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-3.5 * u, -1.5 * u);
    ctx.lineTo(3.5 * u, -1.5 * u);
    ctx.lineTo(0, -5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (kind === 'factory') {
    // Koban-style coin with a square hole.
    ctx.fillStyle = '#e6d29a';
    ctx.beginPath();
    ctx.ellipse(0, 0, 4.2 * u, 3.4 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillRect(-1.3 * u, -1.3 * u, 2.6 * u, 2.6 * u);
    ctx.strokeRect(-1.3 * u, -1.3 * u, 2.6 * u, 2.6 * u);
  } else if (kind === 'port') {
    // A moored boat with a sail.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-4.5 * u, 2 * u);
    ctx.lineTo(4.5 * u, 2 * u);
    ctx.lineTo(3 * u, 4.5 * u);
    ctx.lineTo(-3 * u, 4.5 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f3eedf';
    ctx.beginPath();
    ctx.moveTo(-0.2 * u, -5 * u);
    ctx.lineTo(3.2 * u, 1 * u);
    ctx.lineTo(-0.2 * u, 1 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // A gun on a wheeled carriage.
    ctx.fillStyle = '#2b1e17';
    ctx.save();
    ctx.rotate(-0.45);
    ctx.fillRect(-4.5 * u, -1.4 * u, 8 * u, 2.8 * u);
    ctx.restore();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(-0.5 * u, 3 * u, 2.2 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}
