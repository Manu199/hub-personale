/** Calendar helpers on "YYYY-MM-DD" strings (no timezones involved). */

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday-based weekday (0 = Monday). */
export function weekday(date: string): number {
  return (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** The first day shown: the Monday of the week 52 weeks before `today`'s week. */
export function heatmapStart(today: string): string {
  return addDays(today, -weekday(today) - 52 * 7);
}
