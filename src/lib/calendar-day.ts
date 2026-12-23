/**
 * A plain day (YYYY-MM-DD) has no time zone. Pickers hold it as local midnight; the app's formatter prints in UTC, where that moment can be the day
 * before. `printableDay` is the same day at noon UTC, for printing only (from a stored day or a picker's Date); `localDayKey` is a picker Date's
 * YYYY-MM-DD, read where it was made (never `toISOString`). scripts/source-guards.ts refuses printing a local midnight without this.
 */
export const printableDay = (day: Date | string) => {
  if (typeof day !== "string") return new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 12));
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, date!, 12));
};
export const localDayKey = (day: Date) => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
