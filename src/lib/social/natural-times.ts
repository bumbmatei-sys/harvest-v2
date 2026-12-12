// Natural posting times (Harvest Mobile M18). When a schedule has them on, a post placed in a queue slot goes out a few minutes after the slot's
// wall-clock time instead of exactly on it. The offset is deterministic (the same schedule and slot always give the same minute), stays inside
// the slot (before the next slot that day and before local midnight) and only ever moves later, so it can never land before "now".

/** The widest offset after a slot time, in minutes. */
export const naturalWindowMinutes = 15;

type WeeklySlot = { day: number; time: string };
const minutesOf = (time: string) => { const [hour, minute] = time.split(":").map(Number); return hour * 60 + minute; };

/**
 * How many minutes after this slot a natural time may use: up to the window, but always at least one minute before the next slot on the same
 * weekday and before local midnight. 0 means the slot has no room (another slot follows within a minute).
 */
export function naturalRoom(slots: readonly WeeklySlot[], slot: WeeklySlot): number {
  const start = minutesOf(slot.time);
  const next = slots.filter((other) => other.day === slot.day && minutesOf(other.time) > start).reduce((lowest, other) => Math.min(lowest, minutesOf(other.time)), 24 * 60);
  return Math.max(0, Math.min(naturalWindowMinutes, next - start - 1));
}

/** FNV-1a, 32 bit: small, stable across runtimes, and enough to spread minutes. Not a security hash. */
function fnv1a(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) { hash ^= text.charCodeAt(index); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return hash >>> 0;
}

/** The offset in minutes (1 to room) for one slot occurrence; 0 when there is no room. `seed` is the schedule id, `slotInstant` the slot's exact time. */
export function naturalOffsetMinutes(seed: string, slotInstant: number, room: number): number {
  if (room < 1) return 0;
  return 1 + (fnv1a(`${seed}:${slotInstant}`) % room);
}
