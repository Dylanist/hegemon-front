// Historical dates in the data are written as "YYYY", "YYYY-MM" or "YYYY-MM-DD",
// exactly as precise as the source allows. The game counts days from the
// scenario start; Date.UTC handles years before 1970 fine.

const DAY_MS = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export type Precision = 'year' | 'month' | 'day';

export interface HistDate {
  y: number;
  m: number; // 1-12, 0 when unknown
  d: number; // 1-31, 0 when unknown
  precision: Precision;
}

export function parseDate(s: string): HistDate {
  const [y, m, d] = s.split('-').map(Number);
  if (!Number.isFinite(y)) throw new Error(`bad date ${s}`);
  return { y, m: m || 0, d: d || 0, precision: d ? 'day' : m ? 'month' : 'year' };
}

/** Milliseconds for the earliest day the date could mean. */
export function dateMs(s: string): number {
  const h = parseDate(s);
  const utc = Date.UTC(2000, Math.max(0, h.m - 1), Math.max(1, h.d));
  const date = new Date(utc);
  date.setUTCFullYear(h.y);
  return date.getTime();
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dateMs(to) - dateMs(from)) / DAY_MS);
}

export function formatDate(s: string): string {
  const h = parseDate(s);
  if (h.precision === 'year') return String(h.y);
  if (h.precision === 'month') return `${MONTHS[h.m - 1]} ${h.y}`;
  return `${h.d} ${MONTHS[h.m - 1]} ${h.y}`;
}

export class GameCalendar {
  private readonly startMs: number;

  constructor(
    readonly start: string,
    readonly ticksPerDay: number,
  ) {
    this.startMs = dateMs(start);
  }

  dayOf(tick: number): number {
    return Math.floor(tick / this.ticksPerDay);
  }

  /** ISO "YYYY-MM-DD" for a tick. */
  isoAt(tick: number): string {
    const date = new Date(this.startMs + this.dayOf(tick) * DAY_MS);
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    const d = String(date.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  monthLabel(tick: number): { month: string; year: number } {
    const date = new Date(this.startMs + this.dayOf(tick) * DAY_MS);
    return { month: MONTHS[date.getUTCMonth()], year: date.getUTCFullYear() };
  }

  monthIndex(tick: number): number {
    return new Date(this.startMs + this.dayOf(tick) * DAY_MS).getUTCMonth();
  }

  /** First tick on or after the given historical date. */
  tickOf(date: string): number {
    return Math.max(0, Math.ceil(((dateMs(date) - this.startMs) / DAY_MS) * this.ticksPerDay));
  }
}
