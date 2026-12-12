import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { naturalOffsetMinutes, naturalRoom, naturalWindowMinutes } from "../../src/lib/social/natural-times";
import { median, timesUsual } from "../../src/lib/social/usual";
import { nextPostingSlot } from "../../src/server/social/posting-schedules";

// Harvest Mobile M18: natural posting times inside queue slots, and "times usual" on top posts.
describe("natural posting times", () => {
  const seed = "6f1d2a4e-0000-4000-8000-000000000001";
  it("gives every slot occurrence a stable offset of 1 to the room, never 0 when there is room", () => {
    const instant = Date.parse("2027-01-04T09:00:00Z");
    expect(naturalOffsetMinutes(seed, instant, 15)).toBe(naturalOffsetMinutes(seed, instant, 15));
    const seen = new Set<number>();
    for (let week = 0; week < 200; week++) {
      const offset = naturalOffsetMinutes(seed, instant + week * 7 * 86_400_000, 15);
      expect(offset).toBeGreaterThanOrEqual(1); expect(offset).toBeLessThanOrEqual(15); seen.add(offset);
    }
    expect(seen.size).toBeGreaterThan(8);
    expect(naturalOffsetMinutes(seed, instant, 0)).toBe(0);
    expect(naturalOffsetMinutes(seed, instant, 1)).toBe(1);
  });
  it("keeps the room inside the slot: before the next slot that day and before local midnight", () => {
    const slots = [{ day: 1, time: "09:00" }, { day: 1, time: "09:06" }, { day: 1, time: "18:30" }, { day: 2, time: "09:01" }, { day: 1, time: "23:55" }];
    expect(naturalRoom(slots, slots[0])).toBe(5);
    expect(naturalRoom(slots, slots[1])).toBe(naturalWindowMinutes);
    expect(naturalRoom(slots, slots[4])).toBe(4);
    expect(naturalRoom([{ day: 1, time: "09:00" }, { day: 1, time: "09:01" }], { day: 1, time: "09:00" })).toBe(0);
  });
  it("places the post a few minutes after the slot in the schedule's time zone, the same way every time", () => {
    const slots = [{ day: 1, time: "09:00" }];
    const after = new Date("2027-01-01T00:00:00Z");
    const exact = nextPostingSlot(slots, "Europe/Berlin", after, new Set())!;
    expect(exact.toISOString()).toBe("2027-01-04T08:00:00.000Z");
    const natural = nextPostingSlot(slots, "Europe/Berlin", after, new Set(), { seed })!;
    const minutes = (natural.getTime() - exact.getTime()) / 60_000;
    expect(minutes).toBeGreaterThanOrEqual(1); expect(minutes).toBeLessThanOrEqual(naturalWindowMinutes);
    expect(Number.isInteger(minutes)).toBe(true);
    expect(nextPostingSlot(slots, "Europe/Berlin", after, new Set(), { seed })?.getTime()).toBe(natural.getTime());
    const local = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(natural);
    expect(local).toBe(`09:${String(minutes).padStart(2, "0")}`);
  });
  it("treats a natural or exact post anywhere in the slot as taking it, and never schedules before now", () => {
    const slots = [{ day: 1, time: "09:00" }];
    const after = new Date("2027-01-01T00:00:00Z");
    const first = nextPostingSlot(slots, "UTC", after, new Set(), { seed })!;
    const second = nextPostingSlot(slots, "UTC", after, new Set([first.getTime()]), { seed })!;
    expect(second.getTime() - first.getTime()).toBeGreaterThan(6 * 86_400_000);
    // A post queued before natural times were switched on (exact slot time) still takes the slot, and vice versa.
    const exact = Date.parse("2027-01-04T09:00:00Z");
    expect(nextPostingSlot(slots, "UTC", after, new Set([exact]), { seed })!.getTime()).toBeGreaterThan(exact + 6 * 86_400_000);
    expect(nextPostingSlot(slots, "UTC", after, new Set([first.getTime()]))!.toISOString()).toBe("2027-01-11T09:00:00.000Z");
    // Just after the slot time has passed, the next week's slot is used, not a natural time in the past slot.
    const justAfter = new Date("2027-01-04T09:00:30Z");
    expect(nextPostingSlot(slots, "UTC", justAfter, new Set(), { seed })!.getTime()).toBeGreaterThan(justAfter.getTime() + 6 * 86_400_000);
  });
  it("caps the room by the real time to the next slot on a spring-forward day", () => {
    // 14 Mar 2027 in New York: 02:00 jumps to 03:00, so 01:55 (06:55Z) and 03:05 (07:05Z) are only 10 minutes apart.
    const slots = [{ day: 0, time: "01:55" }, { day: 0, time: "03:05" }];
    const after = new Date("2027-03-14T00:00:00Z"), first = Date.parse("2027-03-14T06:55:00Z"), second = Date.parse("2027-03-14T07:05:00Z");
    expect(naturalRoom(slots, slots[0])).toBe(naturalWindowMinutes);
    for (let index = 0; index < 50; index++) {
      const at = nextPostingSlot(slots, "America/New_York", after, new Set(), { seed: `seed-${index}` })!.getTime();
      expect(at).toBeGreaterThan(first); expect(at).toBeLessThanOrEqual(first + 9 * 60_000); expect(at).toBeLessThan(second);
      // The 01:55 slot's natural time takes only that slot: the next free one is 03:05 the same morning.
      const next = nextPostingSlot(slots, "America/New_York", after, new Set([at]), { seed: `seed-${index}` })!.getTime();
      expect(next).toBeGreaterThan(second); expect(next).toBeLessThanOrEqual(second + naturalWindowMinutes * 60_000);
    }
    // A post exactly at 03:05 does not take the 01:55 slot.
    expect(nextPostingSlot(slots, "America/New_York", after, new Set([second]))?.getTime()).toBe(first);
  });
  it("keeps the exact slot time when natural times are off", () => {
    expect(nextPostingSlot([{ day: 1, time: "09:00" }], "UTC", new Date("2027-01-01T00:00:00Z"), new Set())?.toISOString()).toBe("2027-01-04T09:00:00.000Z");
  });
});

describe("times usual", () => {
  it("takes the median of the account's posts", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });
  it("labels a post clearly above its account's usual, rounded to one decimal", () => {
    expect(timesUsual(7, [7, 2, 3, 2])).toBe(2.8);
    expect(timesUsual(300, [300, 100, 100])).toBe(3);
    expect(timesUsual(14, [14, 10, 10])).toBeNull();
  });
  it("shows nothing with too few posts or no positive usual", () => {
    expect(timesUsual(9, [9, 1])).toBeNull();
    expect(timesUsual(9, [9, 0, 0])).toBeNull();
    expect(timesUsual(Number.NaN, [1, 1, 1])).toBeNull();
  });
});
