/** Services of a location as the screens edit them: rows of day (1 Monday to 7 Sunday), the church's own time and a name. */
export type ServiceDraft = { key: string; day: number; time: string; name: string };
export const serviceLimits = { rows: 20, name: 80 } as const;
/** A row is saved once it has a name and a whole time; until then it stays on the screen only. */
export const serviceReady = (row: ServiceDraft) => Boolean(row.name.trim()) && /^([01]\d|2[0-3]):[0-5]\d$/.test(row.time);
/** The week in the person's own order: Sunday first where their region starts the week on Sunday. */
export function weekDays(locale: string | undefined): number[] {
  let first = 1;
  try {
    const found = new Intl.Locale(locale || "en-US") as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    first = (found.getWeekInfo?.() ?? found.weekInfo)?.firstDay ?? 1;
  } catch { /* an unknown locale keeps Monday first */ }
  return Array.from({ length: 7 }, (_, index) => ((first - 1 + index) % 7) + 1);
}
/** By day in that order; rows of one day keep the order they were added in, so typing a time never moves a row. */
export const byWeek = (rows: readonly ServiceDraft[], days: readonly number[]) => [...rows].sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day));
/** The day's name in the person's language (5 January 2026 was a Monday). */
export const dayName = (day: number, locale: string) => new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + day)));
