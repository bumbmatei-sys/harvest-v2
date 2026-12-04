import type { PostRow, Reading } from "@/lib/social/analytics-view";
import { exposureMetrics } from "@/lib/social/analytics-view";

// Pure helpers for the phone Publish screens (Harvest Mobile M7): queue slot rows, best posts and short post figures. Nothing here invents a number:
// a reading without a value stays absent.

export type Slot = { day: number; time: string };
/** One posting time and the weekdays it runs (0 = Sunday, as the schedule API stores it). */
export type SlotRow = { time: string; days: number[] };

/** Monday first, as the phone day pills are shown (M T W T F S S). */
export const weekOrder = [1, 2, 3, 4, 5, 6, 0] as const;

/** Weekly slots grouped by time, in time order, each with its days in Monday-first order. */
export function slotRows(slots: readonly Slot[]): SlotRow[] {
  const map = new Map<string, Set<number>>();
  for (const slot of slots) map.set(slot.time, (map.get(slot.time) ?? new Set()).add(slot.day));
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([time, days]) => ({ time, days: weekOrder.filter((day) => days.has(day)) }));
}

/** Back to the API's weekly slots: one per time and day, duplicates dropped, rows without a day or time left out. */
export function rowsToSlots(rows: readonly SlotRow[]): Slot[] {
  const seen = new Set<string>(), out: Slot[] = [];
  for (const row of rows) {
    if (!/^\d{2}:\d{2}$/.test(row.time)) continue;
    for (const day of row.days) { const key = `${day}|${row.time}`; if (!seen.has(key)) { seen.add(key); out.push({ day, time: row.time }); } }
  }
  return out;
}

/** A new posting time for the phone editor: the first hour from 09:00 not yet used, every day. */
export function nextRow(rows: readonly SlotRow[]): SlotRow {
  const used = new Set(rows.map((row) => row.time));
  for (let hour = 9; hour < 33; hour++) { const time = `${String(hour % 24).padStart(2, "0")}:00`; if (!used.has(time)) return { time, days: [...weekOrder] }; }
  return { time: "09:00", days: [...weekOrder] };
}

/** The post's first reported exposure (reach, impressions or views), or null when none was reported. */
export function exposureOf(post: PostRow): { metric: typeof exposureMetrics[number]; value: number } | null {
  for (const metric of exposureMetrics) { const value = post.metrics[metric].value; if (value !== null) return { metric, value }; }
  return null;
}

const valueOf = (reading: Reading) => reading.value;
function best(rows: readonly PostRow[], score: (post: PostRow) => number | null): PostRow | null {
  let found: PostRow | null = null, top = -Infinity;
  for (const post of rows) { const value = score(post); if (value !== null && value > top) { top = value; found = post; } }
  return found;
}

/** "Best this period": the most viewed and the most liked of the ranked posts; each is null when no post reported that figure. */
export function bestPosts(rows: readonly PostRow[]) {
  return { viewed: best(rows, (post) => exposureOf(post)?.value ?? null), liked: best(rows, (post) => valueOf(post.metrics.likes)) };
}

/** Whole days between publishing and now (0 for today); never negative. */
export function ageInDays(publishedAt: string, now = new Date()) {
  return Math.max(0, Math.floor((now.getTime() - Date.parse(publishedAt)) / 86_400_000));
}
