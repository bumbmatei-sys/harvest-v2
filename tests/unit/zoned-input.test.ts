import { expect, it } from "vitest";
import { fromZonedInput, toZonedInput } from "@/lib/zoned-input";

it("reads and writes a datetime field in the ministry's zone, across a clock change", () => {
  for (const [iso, zone, wall] of [["2026-12-27T08:00:00.000Z", "Europe/Bucharest", "2026-12-27T10:00"], ["2027-07-04T14:30:00.000Z", "America/New_York", "2027-07-04T10:30"],
    ["2027-03-28T07:00:00.000Z", "Europe/London", "2027-03-28T08:00"], ["2026-12-31T23:30:00.000Z", "UTC", "2026-12-31T23:30"]] as const) {
    expect(toZonedInput(iso, zone)).toBe(wall);
    expect(fromZonedInput(wall, zone)).toBe(iso);
  }
  expect(fromZonedInput("", "UTC")).toBeNull();
  expect(fromZonedInput("not a date", "UTC")).toBeNull();
});

it("moves a time the clock skips forward, never back, east or west of Greenwich", () => {
  // Chicago skips 02:00 to 03:00 on 14 March 2027; Bucharest skips 03:00 to 04:00 on 28 March 2027.
  for (const [wall, zone, read] of [["2027-03-14T02:30", "America/Chicago", "2027-03-14T03:30"], ["2027-03-28T03:30", "Europe/Bucharest", "2027-03-28T04:30"]] as const)
    expect(toZonedInput(fromZonedInput(wall, zone)!, zone)).toBe(read);
  // A time that comes twice is the first of the two.
  expect(fromZonedInput("2027-11-07T01:30", "America/Chicago")).toBe("2027-11-07T06:30:00.000Z");
});
