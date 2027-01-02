import { describe, expect, it } from "vitest";
import { ministryMoment } from "../../src/lib/time-zone";

describe("a moment on the ministry's clock", () => {
  const at = "2027-01-02T09:32:00.000Z";
  it("names the zone to a reader whose device is in another one", () => {
    expect(ministryMoment(at, "Europe/Bucharest", "en-US", "America/Los_Angeles")).toBe("Jan 2, 2027, 11:32 AM GMT+2");
  });
  it("leaves the zone out when the device is in the ministry's", () => {
    expect(ministryMoment(at, "Europe/Bucharest", "en-US", "Europe/Bucharest")).toBe("Jan 2, 2027, 11:32 AM");
  });
});
