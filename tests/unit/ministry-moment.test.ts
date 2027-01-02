import { describe, expect, it } from "vitest";
import { ministryMoment, ministryZoneName } from "../../src/lib/time-zone";

describe("a moment on the ministry's clock", () => {
  const at = "2027-01-02T09:32:00.000Z", now = Date.parse("2027-03-01T00:00:00Z"), away = "America/Los_Angeles";
  it("names the zone to a reader whose device is in another one", () => {
    expect(ministryMoment(at, "Europe/Bucharest", "en-US", away, { now })).toBe("Jan 2, 11:32 AM GMT+2");
  });
  it("leaves the zone out when the device is in the ministry's", () => {
    expect(ministryMoment(at, "Europe/Bucharest", "en-US", "Europe/Bucharest", { now })).toBe("Jan 2, 11:32 AM");
    expect(ministryZoneName(at, "Europe/Bucharest", "en-US", "Europe/Bucharest")).toBe("");
  });
  it("says the year only when it is not this year, on the ministry's calendar", () => {
    expect(ministryMoment("2026-06-01T09:00:00Z", "Europe/Bucharest", "en-US", "Europe/Bucharest", { now })).toBe("Jun 1, 2026, 12:00 PM");
    // Already 2027 in Bucharest.
    expect(ministryMoment("2026-12-31T23:00:00Z", "Europe/Bucharest", "en-US", "Europe/Bucharest", { now })).toBe("Jan 1, 1:00 AM");
  });
  it("can leave the zone to a column title, and names it for a row", () => {
    expect(ministryMoment(at, "Europe/Bucharest", "en-US", away, { now, zoneName: false })).toBe("Jan 2, 11:32 AM");
    expect(ministryZoneName(at, "Europe/Bucharest", "en-US", away)).toBe("GMT+2");
    expect(ministryZoneName("2027-07-02T09:32:00Z", "Europe/Bucharest", "en-US", away)).toBe("GMT+3");
  });
});
