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
