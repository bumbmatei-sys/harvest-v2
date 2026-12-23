import { describe, expect, it } from "vitest";
import { laterToday } from "../../scripts/demo-event-times";

const at = (iso: string) => Date.parse(iso);
describe("the demo seed's event later today", () => {
  it("is today while there is still time to publish it", () => {
    for (const time of ["2026-12-22T00:00:05Z", "2026-12-22T12:00:00Z", "2026-12-22T23:53:00Z"])
      expect(laterToday(new Date(time), at(time))).toEqual({ startsAt: "2026-12-22T23:30:00.000Z", endsAt: "2026-12-22T23:59:00.000Z" });
  });
  it("never ends before the real clock: the last minutes of a day take the next one, also across a month and a year", () => {
    for (const [time, end] of [["2026-12-22T23:54:30Z", "2026-12-23T23:59:00.000Z"], ["2026-11-30T23:59:30Z", "2026-12-01T23:59:00.000Z"], ["2026-12-31T23:59:59Z", "2027-01-01T23:59:00.000Z"]])
      expect(laterToday(new Date(time), at(time)).endsAt).toBe(end);
  });
  it("follows the real clock when the seed's own time is behind it", () => {
    expect(laterToday(new Date("2026-12-22T00:30:00Z"), at("2026-12-22T23:59:30Z")).endsAt).toBe("2026-12-23T23:59:00.000Z");
    expect(laterToday(new Date("2026-12-22T23:59:50Z"), at("2026-12-23T00:00:10Z")).endsAt).toBe("2026-12-23T23:59:00.000Z");
  });
});
