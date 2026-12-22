import { describe, expect, it } from "vitest";
import { toPhoneEvents } from "@/lib/phone-events";
import type { EventItem } from "@/lib/event-view";

const line = (startsAt: string, now: string, timeZone = "Europe/Bucharest") => toPhoneEvents([{ id: "e", title: "Gathering", description: "", status: "published", timeZone,
  startsAt, endsAt: startsAt, capacity: null, available: null, rsvp: null, rsvpVersion: 0, canClaimSeat: false } as unknown as EventItem], Date.parse(now), "en-GB", "en-GB")[0].when;

describe("the event's list line", () => {
  // Sunday 27 December 2026, 18:00 in Bucharest.
  const sunday = "2026-12-27T16:00:00Z";
  it("does not call the Sunday a week away just Sunday", () => {
    expect(line("2027-01-03T09:00:00Z", sunday)).toBe("3 January 2027 · 11:00");
  });
  it("uses the weekday for today and up to six days ahead", () => {
    expect(line("2026-12-27T17:00:00Z", sunday)).toBe("Sunday · 19:00");
    expect(line("2027-01-02T09:00:00Z", sunday)).toBe("Saturday · 11:00");
  });
  it("counts days where the event happens, and leaves past events dated", () => {
    // 23:30 in London on Saturday is already Sunday in Bucharest.
    expect(line("2027-01-03T09:00:00Z", "2026-12-27T23:30:00Z", "Europe/London")).toBe("3 January 2027 · 09:00");
    expect(line("2026-12-20T09:00:00Z", sunday)).toBe("20 December · 11:00");
  });
});
