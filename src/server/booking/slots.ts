// Free times, worked out from a member's hours in their own zone. Pure: the database's answer goes in, instants come out.
import { fromZonedInput, toZonedInput } from "../../lib/zoned-input";

export type Taken = { from: string; to: string; id: string | null; kind: string | null; /** A booking of this ministry. */ here: boolean };
export type SlotMember = { timeZone: string; hours: { from: string; to: string }[][]; daysOff: { from: string; to: string }[]; busy: Taken[] };
export type SlotKind = { id: string; minutes: number; breakMinutes: number; noticeHours: number; maxPerDay: number };

const DAY = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const dayIn = (instant: number, zone: string) => toZonedInput(new Date(instant).toISOString(), zone).slice(0, 10);
/** Monday is 0, as the weekly hours are kept. */
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

/**
 * The free start times on the visitor's days [from, from + days), as instants. A start is free when the whole meeting fits into the free hours, it and
 * the break after it touch nothing taken (a break is only the space between meetings: it may run past the hours), the
 * notice is kept, the member's day is not off and the day's limit is not reached. `moving` is a booking that may move: it takes no place.
 */
export function freeSlots(member: SlotMember, kind: SlotKind, from: string, days: number, zone: string, now = Date.now(), moving: string | null = null): string[] {
  const busy = member.busy.filter((b) => !moving || b.id !== moving).map((b) => ({ ...b, start: Date.parse(b.from), end: Date.parse(b.to) }));
  const perDay = new Map<string, number>();
  for (const b of busy) if (b.here && b.kind === kind.id) { const day = dayIn(b.start, member.timeZone); perDay.set(day, (perDay.get(day) ?? 0) + 1); }
  const step = Math.min(30, kind.minutes), length = kind.minutes * 60_000, rest = kind.breakMinutes * 60_000, earliest = now + kind.noticeHours * 3_600_000;
  const found = new Set<number>(), last = addDays(from, days - 1);
  // The member's days that can fall on the visitor's: one day either side.
  for (let day = addDays(from, -1); day <= addDays(last, 1); day = addDays(day, 1)) {
    if (member.daysOff.some((off) => off.from <= day && day <= off.to) || (perDay.get(day) ?? 0) >= kind.maxPerDay) continue;
    for (const range of member.hours[weekday(day)] ?? []) {
      const open = fromZonedInput(`${day}T${range.from}`, member.timeZone), close = fromZonedInput(`${day}T${range.to}`, member.timeZone);
      if (!open || !close) continue;
      for (let start = Date.parse(open); start + length <= Date.parse(close); start += step * 60_000) {
        if (start < earliest || start <= now) continue;
        if (busy.some((b) => start < b.end && start + length + rest > b.start)) continue;
        const seen = dayIn(start, zone);
        if (seen >= from && seen <= last) found.add(start);
      }
    }
  }
  return [...found].toSorted((a, b) => a - b).map((start) => new Date(start).toISOString());
}
