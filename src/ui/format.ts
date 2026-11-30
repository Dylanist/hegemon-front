const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** Rough figure for numbers the player should not know exactly. */
export function approx(n: number): string {
  if (n < 1000) return `about ${Math.max(0, Math.round(n / 100) * 100)}`;
  const k = n >= 20000 ? Math.round(n / 5000) * 5 : Math.round(n / 1000);
  return `about ${k},000`;
}

export function longDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`;
}

export function monthYear(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;
