import { describe, expect, it } from "vitest";
import { duplicateFields, emptyFields, followSeries, type EventFields } from "@/lib/event-form";
import type { EventItem } from "@/lib/event-view";

const event = { id: "e", title: "Sunday", description: "", timeZone: "UTC", startsAt: "2027-03-07T10:00:00Z", endsAt: "2027-03-07T11:00:00Z", updatedAt: "2027-01-01T00:00:00Z",
  status: "published", version: 3, capacity: null, available: null, rsvp: null, rsvpVersion: 0, canClaimSeat: false, reminderMinutes: null,
  series: { id: "s", frequency: "weekly", until: "2027-06-30", changed: false, root: "s", dates: 5 } } as EventItem;

describe("a repeating event in the editor", () => {
  it("keeps what was typed while a change to several dates was saving, taking over only the repeat", () => {
    const sent: EventFields = { ...emptyFields("UTC", new Date(0)), title: "Sent", repeat: "", until: "" };
    const typed = { ...sent, title: "Typed while saving" };
    expect(followSeries(sent, event).fields(typed)).toEqual({ ...typed, repeat: "weekly", until: "2027-06-30" });
    // What counts as saved is what was sent, so the new text is still unsaved.
    expect(followSeries(sent, event).saved).toEqual({ ...sent, repeat: "weekly", until: "2027-06-30" });
  });

  it("starts a copy of one date without a repeat", () => {
    const copy = duplicateFields(event, "", new Date("2027-04-01T00:00:00Z"));
    expect(copy).toMatchObject({ title: "Sunday", repeat: "", until: "" });
    expect(copy.startsAt.startsWith("2027-04-01")).toBe(true);
  });
});

describe("the plain list of a ministry's events", () => {
  it("shows a repeating event once, at its first date in the list", async () => {
    const { onePerSeries } = await import("@/lib/event-view");
    const series = { ...event.series!, root: "r", dates: 3 };
    const rows = [{ id: "1", series }, { id: "2", series: null }, { id: "3", series: { ...series, id: "other half" } }];
    expect(onePerSeries(rows).map((row) => row.id)).toEqual(["1", "2"]);
  });
});
