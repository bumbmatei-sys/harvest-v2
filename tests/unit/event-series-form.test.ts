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
    const rows = [{ id: "1", status: "published" as const, series }, { id: "2", status: "published" as const, series: null }, { id: "3", status: "published" as const, series: { ...series, id: "other half" } }];
    expect(onePerSeries(rows).map((row) => row.id)).toEqual(["1", "2"]);
  });
});

describe("a series whose next date is cancelled", () => {
  it("stands on the next date that runs, and on a cancelled one only when none does", async () => {
    const { onePerSeries } = await import("@/lib/event-view");
    const series = { ...event.series!, root: "r" };
    const dates = [{ id: "cancelled", status: "cancelled" as const, series }, { id: "next", status: "published" as const, series }, { id: "later", status: "published" as const, series }];
    expect(onePerSeries(dates).map((row) => row.id)).toEqual(["next"]);
    expect(onePerSeries(dates.slice(0, 1)).map((row) => row.id)).toEqual(["cancelled"]);
  });
});

describe("the dates a repeat makes, shown before they exist", () => {
  it("counts the first date and each repeat up to the end date, as the database does", async () => {
    const { seriesDays } = await import("../../src/lib/event-series");
    expect(seriesDays("weekly", "2026-12-27", "2027-01-24")).toEqual(["2026-12-27", "2027-01-03", "2027-01-10", "2027-01-17", "2027-01-24"]);
    expect(seriesDays("biweekly", "2026-12-27", "2027-01-24")).toEqual(["2026-12-27", "2027-01-10", "2027-01-24"]);
    expect(seriesDays("monthly_date", "2027-01-31", "2027-04-30")).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    // Second Sunday; a fifth weekday means the last one.
    expect(seriesDays("monthly_weekday", "2027-01-10", "2027-03-31")).toEqual(["2027-01-10", "2027-02-14", "2027-03-14"]);
    expect(seriesDays("monthly_weekday", "2027-01-31", "2027-02-28")).toEqual(["2027-01-31", "2027-02-28"]);
    expect(seriesDays("weekly", "2027-01-03", "2027-01-01")).toEqual(["2027-01-03"]);
  });
});
