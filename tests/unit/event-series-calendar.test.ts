import { describe, expect, it } from "vitest";
import { addDays, offsetOn, seriesCalendar } from "../integration/event-series-calendar";

/** What the server will make: dates up to 12 months ahead, and none that are already over. */
function holds(today: string) {
  const cal = seriesCalendar(today);
  const yearOn = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`.replace(/-02-29$/, "-02-28");
  expect(cal.horizon).toBe(yearOn);
  const ahead = (day: string) => { expect(day > today, `${today}: ${day} is over`).toBe(true); expect(day <= yearOn, `${today}: ${day} is too far`).toBe(true); };

  // Ordinary dates: a whole month of 31 days, none of it with a clock change.
  ahead(cal.date(1));
  ahead(cal.date(31));
  expect(cal.date(31).slice(0, 7)).toBe(cal.date(1).slice(0, 7));
  expect(offsetOn(cal.date(31))).toBe(offsetOn(cal.date(1)));
  expect(new Date(`${cal.date(cal.secondSunday)}T00:00:00Z`).getUTCDay()).toBe(0);
  expect(cal.secondSunday).toBeGreaterThanOrEqual(8);
  expect(cal.secondSunday).toBeLessThanOrEqual(14);
  ahead(cal.endOfMonth(6));

  expect(cal.clockChanges.length).toBeGreaterThanOrEqual(1);
  for (const night of cal.clockChanges) {
    ahead(addDays(night, -7));
    ahead(addDays(night, 14));
    expect(offsetOn(night)).not.toBe(offsetOn(addDays(night, -7)));
    expect(offsetOn(addDays(night, 14))).toBe(offsetOn(night));
  }

  // Month ends: a month of 30 days is always there; February too, but on 28 February before a leap year (the 29th is a day too far).
  const leapNext = new Date(Date.UTC(Number(today.slice(0, 4)) + 1, 2, 0)).getUTCDate() === 29;
  expect(cal.februaryDates.some((day) => day.slice(5, 7) === "02")).toBe(!(today.endsWith("-02-28") && leapNext));
  for (const day of cal.februaryDates.slice(1)) ahead(day);
  if (cal.februaryDates.length) expect(cal.februaryDates.length).toBeGreaterThan(1);
  expect(cal.thirtyDates.some((day) => day.endsWith("-30"))).toBe(true);
  for (const day of cal.thirtyDates) ahead(day);
}

describe("the dates the repeating-event tests use", () => {
  it.each(["2027-01-01", "2027-02-15", "2027-02-28", "2027-03-01", "2027-03-15", "2027-03-31", "2027-08-31", "2027-12-31", "2028-02-29"])("work on %s", holds);

  it("work on every day of six years", () => {
    for (let day = "2027-01-01"; day < "2033-01-01"; day = addDays(day, 1)) holds(day);
  }, 120_000);
});
