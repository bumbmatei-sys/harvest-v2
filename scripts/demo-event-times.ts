const minute = 60_000;
/**
 * The demo's "later today" event, 23:30 to 23:59 UTC. Publishing refuses an event that has already ended (by the real clock), so in the last minutes
 * of a day it moves to the next one instead of failing the seed.
 */
export function laterToday(now: Date, wall: number = Date.now()) {
  const base = Math.max(now.getTime(), wall);
  const on = (hours: number, minutes: number) => new Date(new Date(base).setUTCHours(hours, minutes, 0, 0));
  const shift = on(23, 59).getTime() > base + 5 * minute ? 0 : 1440 * minute;
  return { startsAt: new Date(on(23, 30).getTime() + shift).toISOString(), endsAt: new Date(on(23, 59).getTime() + shift).toISOString() };
}
