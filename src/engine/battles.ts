import type { Attack } from './combat';
import type { Game } from './game';

// A battle record keeps the ownership of a small window of the map at the
// moment a front opened, plus every ownership change inside that window until
// it closed. Replaying is just re-applying those changes in order, so the
// replay is exact and needs nothing from the running game.

export type BattleOutcome = 'won' | 'repulsed' | 'withdrawn' | 'stalemate';

export interface BattleRecord {
  id: number;
  name: string;
  attacker: number;
  target: number;
  startTick: number;
  endTick: number;
  startDate: string;
  endDate: string;
  province: string;
  committed: number;
  attackerLosses: number;
  defenderLosses: number;
  taken: number;
  outcome: BattleOutcome;
  /** x, y, width, height of the replay window in map cells. */
  rect: [number, number, number, number];
  initial: Uint8Array;
  /** Flattened [tickOffset, localCell, newOwner] triples. */
  changes: Int32Array;
  historical?: string;
}

const PAD = 6;
const MIN_CELLS = 30;
const MIN_LOSSES = 1500;

export function isMajor(a: Attack): boolean {
  return a.taken >= MIN_CELLS || a.attackerLosses + a.defenderLosses >= MIN_LOSSES;
}

export function outcomeOf(a: Attack, reason: string): BattleOutcome {
  if (a.routed) return 'repulsed';
  if (reason === 'withdrawn') return 'withdrawn';
  if (reason === 'collapsed') return 'repulsed';
  return a.taken >= MIN_CELLS / 2 ? 'won' : 'stalemate';
}

export function recordBattle(game: Game, a: Attack, reason: string): BattleRecord | null {
  if (!isMajor(a) || a.bbox[2] < 0) return null;
  const x0 = Math.max(0, a.bbox[0] - PAD);
  const y0 = Math.max(0, a.bbox[1] - PAD);
  const x1 = Math.min(game.w - 1, a.bbox[2] + PAD);
  const y1 = Math.min(game.h - 1, a.bbox[3] + PAD);
  const rw = x1 - x0 + 1;
  const rh = y1 - y0 + 1;

  const initial = new Uint8Array(rw * rh);
  for (let y = 0; y < rh; y++)
    for (let x = 0; x < rw; x++) initial[y * rw + x] = game.owner[(y0 + y) * game.w + x0 + x];

  // Walk the change log backwards to the moment the front opened.
  const size = game.logTick.length;
  const oldest = Math.max(0, game.logCount - size);
  const changes: number[] = [];
  let k = game.logCount - 1;
  for (; k >= oldest; k--) {
    const slot = k % size;
    const t = game.logTick[slot];
    if (t < a.startTick) break;
    const cell = game.logCell[slot];
    const x = cell % game.w;
    const y = (cell / game.w) | 0;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const local = (y - y0) * rw + (x - x0);
    initial[local] = game.logPrev[slot];
    changes.push(t - a.startTick, local, game.logNext[slot]);
  }
  if (k < oldest && oldest > 0) return null;

  // Collected newest first; flip to chronological order.
  const ordered = new Int32Array(changes.length);
  for (let i = 0, j = changes.length - 3; j >= 0; i += 3, j -= 3) {
    ordered[i] = changes[j];
    ordered[i + 1] = changes[j + 1];
    ordered[i + 2] = changes[j + 2];
  }

  const province = game.provinceAt(a.focus) ?? game.provinceAt(a.fresh[0] ?? a.focus);
  const placeName = province?.name ?? 'the frontier';
  return {
    id: a.id,
    name: `Battle for ${placeName}`,
    attacker: a.attacker,
    target: a.target,
    startTick: a.startTick,
    endTick: game.tick,
    startDate: game.calendar.isoAt(a.startTick),
    endDate: game.date,
    province: province?.id ?? '',
    committed: Math.round(a.committed),
    attackerLosses: Math.round(a.attackerLosses),
    defenderLosses: Math.round(a.defenderLosses),
    taken: a.taken,
    outcome: outcomeOf(a, reason),
    rect: [x0, y0, rw, rh],
    initial,
    changes: ordered,
  };
}

/**
 * Ownership of the replay window after `progress` (0..1) of the battle.
 * Pure function of the record: the same record always yields the same frames.
 */
export function replayFrame(record: BattleRecord, progress: number): Uint8Array {
  const state = record.initial.slice();
  const span = Math.max(1, record.endTick - record.startTick);
  const limit = progress * span;
  const c = record.changes;
  for (let i = 0; i < c.length; i += 3) {
    if (c[i] > limit) break;
    state[c[i + 1]] = c[i + 2];
  }
  return state;
}
