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
