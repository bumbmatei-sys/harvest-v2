import { describe, expect, it } from "vitest";
import { addDays, dayOf, localDay, localTime, sortItems, weekOf, windowAround, withinWindow, type CalendarItem } from "../../src/lib/personal-calendar";

describe("personal calendar days", () => {
  it("adds days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("holds a week from Sunday to Saturday", () => {
    expect(weekOf("2026-12-20")).toEqual(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26"]);
    expect(weekOf("2026-12-26")[0]).toBe("2026-12-20");
  });
  it("reads an instant as a local day and time", () => {
    const at = new Date(2026, 11, 24, 9, 5).toISOString();
    expect(localDay(at)).toBe("2026-12-24");
    expect(localTime(at)).toBe("09:05");
    expect(dayOf(new Date(2026, 0, 2))).toBe("2026-01-02");
  });
  it("loads a window the route accepts and reloads before the edge", () => {
    const window = windowAround("2026-12-20");
    expect(Date.parse(window.to) - Date.parse(window.from)).toBeLessThanOrEqual(100 * 86_400_000);
    expect(withinWindow("2026-12-20", window)).toBe(true);
    expect(withinWindow(addDays("2026-12-20", 28), window)).toBe(false);
  });
  it("orders a day by time with untimed items last", () => {
    const item = (title: string, time: string | null): CalendarItem => ({ key: title, kind: "reminder", title, day: "2026-12-24", time, place: null });
    expect(sortItems([item("c", null), item("b", "14:00"), item("a", "09:00")]).map((row) => row.title)).toEqual(["a", "b", "c"]);
  });
});
