import { describe, expect, it } from "vitest";
import { freeSlots, type SlotMember } from "../../src/server/booking/slots";

const kind = { id: "k", minutes: 30, breakMinutes: 0, noticeHours: 0, maxPerDay: 20 };
const every = (from: string, to: string) => [0, 1, 2, 3, 4, 5, 6].map(() => [{ from, to }]);
const member = (timeZone: string, hours = every("09:00", "10:00")): SlotMember => ({ timeZone, hours, daysOff: [], busy: [] });
const before = Date.parse("2027-01-01T00:00:00Z");

describe("free times", () => {
  it("keeps the member's local hours across the change to summer time", () => {
    const amsterdam = member("Europe/Amsterdam");
    // The clocks go forward on 28 March 2027: nine in the morning is 08:00Z before and 07:00Z from then on.
    expect(freeSlots(amsterdam, kind, "2027-03-27", 2, "Europe/Amsterdam", before)).toEqual(["2027-03-27T08:00:00.000Z", "2027-03-27T08:30:00.000Z", "2027-03-28T07:00:00.000Z", "2027-03-28T07:30:00.000Z"]);
    expect(freeSlots(amsterdam, kind, "2027-10-31", 1, "Europe/Amsterdam", before)).toEqual(["2027-10-31T08:00:00.000Z", "2027-10-31T08:30:00.000Z"]);
  });
  it("shows each time on the visitor's own day, between two zones that change on different dates", () => {
    const newYork = member("America/New_York", every("20:00", "21:00"));
    // 14 March 2027: New York is already on summer time, Amsterdam not yet. Eight in the evening there is one in the night here.
    expect(freeSlots(newYork, kind, "2027-03-16", 1, "Europe/Amsterdam", before)).toEqual(["2027-03-16T00:00:00.000Z", "2027-03-16T00:30:00.000Z"]);
  });
  it("offers a skipped or repeated hour once", () => {
    const night = member("Europe/Amsterdam", every("02:00", "03:30"));
    for (const day of ["2027-03-28", "2027-10-31"]) { const slots = freeSlots(night, kind, day, 1, "Europe/Amsterdam", before); expect(new Set(slots).size).toBe(slots.length); }
  });
  it("leaves out breaks, notice, days off, the day's limit and what is taken", () => {
    const busy = { from: "2027-01-04T09:30:00Z", to: "2027-01-04T10:00:00Z", id: "b", kind: "k", here: true };
    const day = member("UTC", every("09:00", "11:00"));
    const at = (over: Partial<SlotMember> = {}, k = kind, now = before, moving: string | null = null) => freeSlots({ ...day, ...over }, k, "2027-01-04", 1, "UTC", now, moving).map((s) => s.slice(11, 16));
    expect(at({ busy: [busy] })).toEqual(["09:00", "10:00", "10:30"]);
    expect(at({ busy: [busy] }, { ...kind, breakMinutes: 15 })).toEqual(["10:00", "10:30"]);
    expect(at({ busy: [busy] }, { ...kind, maxPerDay: 1 })).toEqual([]);
    expect(at({ busy: [busy] }, { ...kind, maxPerDay: 1 }, before, "b")).toEqual(["09:00", "09:30", "10:00", "10:30"]);
    expect(at({ daysOff: [{ from: "2027-01-04", to: "2027-01-05" }] })).toEqual([]);
    expect(at({}, { ...kind, noticeHours: 2 }, Date.parse("2027-01-04T08:00:00Z"))).toEqual(["10:00", "10:30"]);
  });
  it("offers a time only when the whole meeting fits into the free hours; the break may run past them", () => {
    const quarter = member("UTC", every("09:00", "09:15"));
    const at = (minutes: number, breakMinutes = 0) => freeSlots(quarter, { ...kind, minutes, breakMinutes }, "2027-01-04", 1, "UTC", before).length;
    expect([at(15), at(30), at(45), at(60), at(15, 5)]).toEqual([1, 0, 0, 0, 1]);
  });
});
