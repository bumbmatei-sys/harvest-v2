/**
 * The dates `event-series.test.ts` uses, worked out from today. A series makes its dates up to 12 months ahead and none that are already
 * over, so no fixed month works on every day of the year.
 */
export const seriesZone = "America/New_York";
const dayMs = 86_400_000;

const iso = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
/** The last day of a month; a month past December runs into the next year. */
const monthEnd = (year: number, month: number) => iso(year, month + 1, 0);
const parts = (day: string) => day.split("-").map(Number) as [number, number, number];
/** Twelve months on, as the database counts: 29 February becomes 28 February. */
export function horizonOf(today: string) {
  const [year, month, day] = parts(today);
  return iso(year + 1, month, Math.min(day, Number(monthEnd(year + 1, month).slice(8))));
}
// Built once: a formatter is slow to make, and the unit test asks for some hundred thousand days.
const offsetNames = new Intl.DateTimeFormat("en-US", { timeZone: seriesZone, timeZoneName: "longOffset" });
/** "-05:00" or "-04:00": what the zone's clocks are set to at noon UTC on that day. */
export function offsetOn(day: string) {
  const name = offsetNames
    .formatToParts(new Date(`${day}T12:00:00Z`)).find((part) => part.type === "timeZoneName")!.value;
  return name.replace("GMT", "");
}
export const todayIn = (now: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: seriesZone }).format(now);

export function seriesCalendar(today: string) {
  const [year, month] = parts(today), horizon = horizonOf(today);

  // A month of 31 days without a clock change, after this one: the ordinary dates live in it.
  const base = [year, year + 1].flatMap((y) => [1, 5, 7, 8, 10, 12].map((m) => [y, m] as const)).find(([y, m]) => y > year || m > month)!;
  const date = (day: number) => iso(base[0], base[1], day);
  const firstSunday = 1 + ((7 - new Date(`${date(1)}T00:00:00Z`).getUTCDay()) % 7);

  // The nights the clocks change that fit with a week before and two weeks after: at least one, at times both.
  const clockChanges: string[] = [];
  for (let day = addDays(today, 8); addDays(day, 14) <= horizon; day = addDays(day, 1))
    if (offsetOn(day) !== offsetOn(addDays(day, -1))) clockChanges.push(day);

  // Monthly on the 31st, across February. The first date may be past (it is the event itself); the later ones are not over.
  // On one day, 28 February before a leap year, the next February ends just past the 12 months: nothing to make, and the list is empty.
  const february = monthEnd(year, 2) > today ? year : year + 1;
  const reached = [1, 2, 3, 4, 5].map((m) => monthEnd(february, m)).filter((day) => day <= horizon);
  const februaryDates = reached.length > 1 ? reached : [];
  // And across a month of 30 days: from the next 31st that one follows.
  const long = [year, year + 1].flatMap((y) => [3, 5, 8, 10].map((m) => [y, m] as const)).find(([y, m]) => monthEnd(y, m) > today)!;
  const thirtyDates = [0, 1, 2].map((add) => monthEnd(long[0], long[1] + add)).filter((day) => day <= horizon);

  return {
    today, horizon, date, secondSunday: firstSunday + 7, clockChanges, februaryDates, thirtyDates,
    /** The last day of the month that is `months` after the ordinary one. */
    endOfMonth: (months: number) => monthEnd(base[0], base[1] + months),
    /** "YYYY-MM" of the month that is `months` after the ordinary one. */
    month: (months: number) => monthEnd(base[0], base[1] + months).slice(0, 7),
  };
}
