import { describe, expect, it } from "vitest";
import { getAgendaEventsForDay, getAllEventsForDay, getSpanningEventsForDay, isMultiDayEvent } from "../../src/lib/calendar-days";
import type { CalendarEvent } from "../../src/lib/event-view";

const at = (day: number, hour: number, minute = 0) => new Date(2027, 2, day, hour, minute);
const entry = (start: Date, end: Date): CalendarEvent => ({ id: "x", title: "Synthetic", start, end, status: "published", ended: false });

describe("an end at 00:00 does not belong to the next day", () => {
  const evening = entry(at(10, 23), at(11, 0));
  it("is a single day", () => {
    expect(isMultiDayEvent(evening)).toBe(false);
    expect(getAllEventsForDay([evening], at(10, 0))).toHaveLength(1);
    expect(getAllEventsForDay([evening], at(11, 0))).toHaveLength(0);
    expect(getAgendaEventsForDay([evening], at(11, 0))).toHaveLength(0);
    expect(getSpanningEventsForDay([evening], at(11, 0))).toHaveLength(0);
  });
  it("counts both days once it really runs past midnight", () => {
    const night = entry(at(10, 23), at(11, 0, 30));
    expect(getAllEventsForDay([night], at(11, 0))).toHaveLength(1);
  });
  it("ends a several-day event on the day before a midnight end", () => {
    const conference = entry(at(10, 9), at(13, 0));
    expect(getAllEventsForDay([conference], at(12, 0))).toHaveLength(1);
    expect(getAllEventsForDay([conference], at(13, 0))).toHaveLength(0);
  });
});
