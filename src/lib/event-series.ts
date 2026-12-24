/** How a repeating event repeats. Monthly is either the same day of the month or the same weekday of it ("second Sunday"). */
export const seriesFrequencies = ["weekly", "biweekly", "monthly_date", "monthly_weekday"] as const;
export type SeriesFrequency = (typeof seriesFrequencies)[number];

export const SERIES_MAX_YEARS = 10;
/** What the monthly choices are called for a start day (`YYYY-MM-DD`): its day of the month, and which weekday of the month it is. */
export function monthlyParts(day: string, locale: string) {
  const at = new Date(`${day}T00:00:00Z`), date = at.getUTCDate(), nth = Math.floor((date - 1) / 7) + 1;
  return { day: date, short: date > 28 ? "yes" : "no", ordinal: nth > 4 ? "last" : String(nth), weekday: new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(at) };
}
/** The latest end date a series starting on `day` may have. */
export function latestUntil(day: string) {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCFullYear(at.getUTCFullYear() + SERIES_MAX_YEARS);
  return at.toISOString().slice(0, 10);
}

/** The days of a series from its first one to `until`, by the rule the database uses (0328), so they can be shown before they are made. */
export function seriesDays(frequency: SeriesFrequency, first: string, until: string, limit = 2000): string[] {
  const start = new Date(`${first}T00:00:00Z`), date = start.getUTCDate(), weekday = start.getUTCDay(), days = [first];
  for (let n = 1; days.length < limit; n++) {
    let next: Date;
    if (frequency === "weekly" || frequency === "biweekly") next = new Date(start.getTime() + (frequency === "weekly" ? 7 : 14) * n * 86_400_000);
    else {
      const month = Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n, 1), from = new Date(month).getUTCDay();
      const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + n + 1, 0)), nth = Math.floor((date - 1) / 7);
      const day = frequency === "monthly_date" ? Math.min(date, last.getUTCDate())
        : nth < 4 ? 1 + ((weekday - from + 7) % 7) + 7 * nth : last.getUTCDate() - ((last.getUTCDay() - weekday + 7) % 7);
      next = new Date(month + (day - 1) * 86_400_000);
    }
    const iso = next.toISOString().slice(0, 10);
    if (iso > until) break;
    days.push(iso);
  }
  return days;
}
