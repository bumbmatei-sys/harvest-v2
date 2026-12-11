// Pure helpers for the points, challenge and activity heat map screens (C19). No React, no I/O: the server reads decide what a viewer may see.
import type { PointsSummary } from "@/server/community-points";

export type ActivityDay = { date: string; count: number };
export type CalendarDay = { date: Date; iso: string; index: number; count: number; level: number };
export type Calendar = {
  days: CalendarDay[]; weeks: (CalendarDay | null)[][]; months: { month: number; week: number }[];
  total: number; activeDays: number; longest: number; current: number; best: CalendarDay | null; max: number;
};

const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** The years a heat map can show, newest first: this year and the two before it (the server window), minus years before the first activity. */
export function heatYears(days: readonly ActivityDay[], today: string): number[] {
  const current = Number(today.slice(0, 4)), first = days.length ? Math.max(current - 2, Number(days[0].date.slice(0, 4))) : current;
  return Array.from({ length: current - first + 1 }, (_, index) => current - index);
}

/** Five steps, scaled to the busiest day shown: 0 is no activity, 4 is at least 75% of the busiest day. */
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}

/** One calendar year (UTC days, Sunday first) up to `today`, filled with the counts the server returned. */
export function buildCalendar(days: readonly ActivityDay[], year: number, today: string): Calendar {
  const counts = new Map(days.map((day) => [day.date, day.count]));
  const start = Date.UTC(year, 0, 1), end = Math.min(Date.UTC(year, 11, 31), Date.parse(today));
  const max = Math.max(0, ...days.filter((day) => day.date.startsWith(`${year}-`) && day.date <= today).map((day) => day.count));
  const list: CalendarDay[] = [];
  for (let time = start, index = 0; time <= end; time += DAY, index++) {
    const key = iso(time), count = counts.get(key) ?? 0;
    list.push({ date: new Date(time), iso: key, index, count, level: heatLevel(count, max) });
  }
  const cells: (CalendarDay | null)[] = [...Array(new Date(start).getUTCDay()).fill(null), ...list];
  while (cells.length % 7) cells.push(null);
  const weeks: (CalendarDay | null)[][] = [];
  for (let at = 0; at < cells.length; at += 7) weeks.push(cells.slice(at, at + 7));
  // A month label sits over the first week that holds that month's first Sunday-start week (or the first week of the year).
  const months: { month: number; week: number }[] = [];
  weeks.forEach((week, w) => {
    const first = week.find((day) => day && day.date.getUTCDate() <= 7 && day.date.getUTCDay() === 0) ?? (w === 0 ? week.find(Boolean) : undefined);
    if (first && months[months.length - 1]?.month !== first.date.getUTCMonth()) months.push({ month: first.date.getUTCMonth(), week: w });
  });
  let longest = 0, run = 0;
  for (const day of list) { run = day.count ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0;
  for (let at = list.length - 1; at >= 0 && list[at].count; at--) current++;
  const best = list.reduce<CalendarDay | null>((top, day) => (day.count > (top?.count ?? 0) ? day : top), null);
  return { days: list, weeks, months, total: list.reduce((sum, day) => sum + day.count, 0), activeDays: list.filter((day) => day.count).length, longest, current, best, max };
}

export type ChallengeRow = { id: string; title: string; startsAt: string; endsAt: string; goal: "post" | "reply" | "lesson" | "event";
  target: number; joinedAt: string | null; completedAt: string | null; progress: number };
export type ChallengePhase = "upcoming" | "active" | "ended";
export type ChallengeFilter = "all" | "active" | "upcoming" | "joined" | "ended";
export const challengeFilters: ChallengeFilter[] = ["all", "active", "upcoming", "joined", "ended"];

export function challengePhase(challenge: Pick<ChallengeRow, "startsAt" | "endsAt">, now: number): ChallengePhase {
  return Date.parse(challenge.endsAt) <= now ? "ended" : Date.parse(challenge.startsAt) > now ? "upcoming" : "active";
}

/** Your standing in a challenge: done, in progress, or not joined. A challenge that ended unfinished stays "joined". */
export function challengeStanding(challenge: ChallengeRow): "completed" | "joined" | "open" {
  return challenge.completedAt ? "completed" : challenge.joinedAt ? "joined" : "open";
}

export function filterChallenges(rows: readonly ChallengeRow[], filter: ChallengeFilter, query: string, now: number): ChallengeRow[] {
  const needle = query.trim().toLocaleLowerCase();
  return rows.filter((row) => {
    if (needle && !row.title.toLocaleLowerCase().includes(needle)) return false;
    if (filter === "joined") return row.joinedAt !== null;
    return filter === "all" || challengePhase(row, now) === filter;
  });
}

/** Progress as a whole percentage, never over 100, never when the target is zero. */
export function challengePercent(challenge: Pick<ChallengeRow, "progress" | "target" | "completedAt">): number {
  if (challenge.completedAt) return 100;
  return challenge.target > 0 ? Math.min(100, Math.floor((challenge.progress / challenge.target) * 100)) : 0;
}

/** How far through the current level the member is: points since the level began over the points the level needs. `null` at the top level. */
export function levelProgress(summary: PointsSummary): { percent: number; remaining: number } | null {
  if (summary.nextAt === null) return null;
  const span = summary.nextAt - summary.previousAt;
  return { percent: span > 0 ? Math.min(100, Math.max(0, Math.floor(((summary.points - summary.previousAt) / span) * 100))) : 0, remaining: summary.nextAt - summary.points };
}

export type LevelStep = { level: number; at: number; state: "reached" | "next" | "locked" };

/**
 * The level ladder for the level card: level 1 starts at 0 points and level n + 1 at the n-th threshold, the same rule the server uses for the
 * summary (level = 1 + thresholds at or below the member's lifetime points). The first level not reached is "next"; the rest are "locked".
 */
export function levelLadder(points: number, thresholds: readonly number[]): LevelStep[] {
  const steps = [0, ...thresholds].map((at, index) => ({ level: index + 1, at }));
  const nextIndex = steps.findIndex((step) => step.at > points);
  return steps.map((step, index) => ({ ...step, state: step.at <= points ? "reached" : index === nextIndex ? "next" : "locked" }));
}

/** A leaderboard row's bar: its points as a whole percentage of the leader's (the first row), so the bar never implies a total the server did not send. */
export function leaderShare(points: number, top: number): number {
  return top > 0 ? Math.min(100, Math.max(0, Math.round((points / top) * 100))) : 0;
}

/** The leaderboard periods the server reads (7 days, 30 days, all time). Here, not in the client leaderboard, so server pages can read the value. */
export const leaderboardPeriods = ["7", "30", "all"] as const;
export type LeaderboardPeriod = (typeof leaderboardPeriods)[number];
