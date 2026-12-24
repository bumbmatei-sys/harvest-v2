import { afterEach, describe, expect, it } from "vitest";
import { expiryDay, expiryOf } from "../../src/lib/link-expiry";

const zone = process.env.TZ;
afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });

describe("a link's end day", () => {
  it("reads as the chosen day west of UTC, where the stored instant is already tomorrow in UTC", () => {
    process.env.TZ = "America/Los_Angeles";
    const stored = expiryOf("2027-03-10", null);
    expect(stored).toBe("2027-03-11T07:59:00.000Z");
    expect(expiryDay(stored).toISOString().slice(0, 10)).toBe("2027-03-10");
    // Choosing the same day again keeps the stored time.
    expect(expiryOf("2027-03-10", "2027-03-10T18:30:00.000Z")).toBe("2027-03-10T18:30:00.000Z");
  });
  it("reads as the chosen day east of UTC too", () => {
    process.env.TZ = "Pacific/Auckland";
    expect(expiryDay(expiryOf("2027-03-10", null)).toISOString().slice(0, 10)).toBe("2027-03-10");
  });
});
