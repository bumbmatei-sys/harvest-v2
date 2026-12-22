import { describe, expect, it } from "vitest";
import { chatStamp } from "../../src/lib/chat-stamp";

// Synthetic instants: New York is UTC-5 in December, so 9 PM there is 02:00 the next day in UTC.
describe("chat row time", () => {
  const zone = "America/New_York";
  it("reads today and yesterday in the viewer's zone, not in UTC, close to midnight", () => {
    const sent = "2026-12-22T02:00:00.000Z"; // 21 Dec, 9 PM in New York
    expect(chatStamp(sent, new Date("2026-12-22T04:30:00.000Z"), zone)).toBe("time"); // 21 Dec, 11:30 PM
    expect(chatStamp(sent, new Date("2026-12-22T05:30:00.000Z"), zone)).toBe("yesterday"); // 22 Dec, 00:30
    expect(chatStamp(sent, new Date("2026-12-23T05:30:00.000Z"), zone)).toBe("date");
  });
});
