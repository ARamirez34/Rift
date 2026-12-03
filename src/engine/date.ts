/** Local calendar days as 'YYYY-MM-DD' strings (sortable, timezone-safe). */
export type Day = string;

const pad = (n: number) => String(n).padStart(2, '0');

export const toDay = (d: Date = new Date()): Day => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Noon avoids DST edge cases when adding days. */
export function parseDay(day: Day): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

export function addDays(day: Day, n: number): Day {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
}

/** Whole days from a to b (b − a). */
export const daysBetween = (a: Day, b: Day): number => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 86_400_000);
