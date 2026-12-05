import { describe, expect, it } from "vitest";
import { buildCalendar, challengePercent, challengePhase, challengeStanding, filterChallenges, heatLevel, heatYears, leaderShare, levelLadder, levelProgress, type ChallengeRow } from "../../src/lib/community-points-view";

const row = (over: Partial<ChallengeRow>): ChallengeRow => ({ id: "c", title: "Write a post", startsAt: "2026-12-01T00:00:00Z", endsAt: "2026-12-10T00:00:00Z", goal: "post", target: 4, joinedAt: null, completedAt: null, progress: 0, ...over });
const now = Date.parse("2026-12-05T12:00:00Z");

describe("activity heat map calendar", () => {
  it("offers this year and the two before it, and no year before the first activity", () => {
    expect(heatYears([], "2026-12-05")).toEqual([2026]);
    expect(heatYears([{ date: "2025-03-01", count: 1 }], "2026-12-05")).toEqual([2026, 2025]);
    expect(heatYears([{ date: "2019-03-01", count: 1 }], "2026-12-05")).toEqual([2026, 2025, 2024]);
  });
  it("scales the five steps to the busiest day", () => {
    expect(heatLevel(0, 8)).toBe(0);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((count) => heatLevel(count, 8))).toEqual([1, 1, 2, 2, 3, 3, 4, 4]);
    expect(heatLevel(5, 0)).toBe(0);
  });
  it("counts days, totals, the busiest day and streaks from real counts only, up to today", () => {
    const days = [{ date: "2026-12-01", count: 2 }, { date: "2026-12-02", count: 5 }, { date: "2026-12-04", count: 1 }, { date: "2026-12-05", count: 3 }, { date: "2025-12-31", count: 9 }];
    const calendar = buildCalendar(days, 2026, "2026-12-05");
    expect(calendar.days).toHaveLength(339);
    expect(calendar.total).toBe(11);
    expect(calendar.activeDays).toBe(4);
    expect(calendar.best?.iso).toBe("2026-12-02");
    expect(calendar.longest).toBe(2);
    expect(calendar.current).toBe(2);
    expect(calendar.max).toBe(5);
    expect(calendar.weeks.every((week) => week.length === 7)).toBe(true);
    // 1 Jan 2026 is a Thursday, so the first week starts with four empty cells.
    expect(calendar.weeks[0].slice(0, 4)).toEqual([null, null, null, null]);
    expect(calendar.weeks[0][4]?.iso).toBe("2026-01-01");
  });
  it("is honest about a year with no activity and does not invent days after today", () => {
    const calendar = buildCalendar([], 2026, "2026-03-02");
    expect(calendar.total).toBe(0);
    expect(calendar.best).toBeNull();
    expect(calendar.days.at(-1)?.iso).toBe("2026-03-02");
    expect(buildCalendar([{ date: "2026-03-05", count: 4 }], 2026, "2026-03-02").total).toBe(0);
  });
});

describe("challenges", () => {
  it("reads the phase from the dates", () => {
    expect(challengePhase(row({}), now)).toBe("active");
    expect(challengePhase(row({ startsAt: "2026-12-06T00:00:00Z" }), now)).toBe("upcoming");
    expect(challengePhase(row({ endsAt: "2026-12-05T12:00:00Z" }), now)).toBe("ended");
  });
  it("reads the standing and the percentage without going past 100", () => {
    expect(challengeStanding(row({}))).toBe("open");
    expect(challengeStanding(row({ joinedAt: "2026-12-02T00:00:00Z" }))).toBe("joined");
    expect(challengeStanding(row({ joinedAt: "2026-12-02T00:00:00Z", completedAt: "2026-12-03T00:00:00Z" }))).toBe("completed");
    expect(challengePercent(row({ progress: 1 }))).toBe(25);
    expect(challengePercent(row({ progress: 9 }))).toBe(100);
    expect(challengePercent(row({ progress: 1, completedAt: "2026-12-03T00:00:00Z" }))).toBe(100);
  });
  it("filters by phase, joined and title", () => {
    const rows = [row({ id: "a", title: "Morning prayer" }), row({ id: "b", title: "Study notes", startsAt: "2026-12-08T00:00:00Z", endsAt: "2026-12-12T00:00:00Z" }),
      row({ id: "c", title: "Old", endsAt: "2026-12-02T00:00:00Z", joinedAt: "2026-12-01T00:00:00Z" })];
    const ids = (filter: Parameters<typeof filterChallenges>[1], query = "") => filterChallenges(rows, filter, query, now).map((r) => r.id);
    expect(ids("all")).toEqual(["a", "b", "c"]);
    expect(ids("active")).toEqual(["a"]);
    expect(ids("upcoming")).toEqual(["b"]);
    expect(ids("ended")).toEqual(["c"]);
    expect(ids("joined")).toEqual(["c"]);
    expect(ids("all", "  STUDY ")).toEqual(["b"]);
  });
});

describe("level progress", () => {
  it("measures the way through the current level and ends at the top", () => {
    expect(levelProgress({ points: 12, level: 2, previousAt: 10, nextAt: 20 })).toEqual({ percent: 20, remaining: 8 });
    expect(levelProgress({ points: 0, level: 1, previousAt: 0, nextAt: 25 })).toEqual({ percent: 0, remaining: 25 });
    expect(levelProgress({ points: 300, level: 4, previousAt: 250, nextAt: null })).toBeNull();
  });
});

describe("level ladder and leaderboard bars", () => {
  it("follows the server rule: level 1 at 0, level n + 1 at the n-th threshold; the first unreached step is next", () => {
    expect(levelLadder(12, [10, 20, 50])).toEqual([
      { level: 1, at: 0, state: "reached" }, { level: 2, at: 10, state: "reached" },
      { level: 3, at: 20, state: "next" }, { level: 4, at: 50, state: "locked" },
    ]);
    expect(levelLadder(20, [10, 20])).toEqual([{ level: 1, at: 0, state: "reached" }, { level: 2, at: 10, state: "reached" }, { level: 3, at: 20, state: "reached" }]);
    expect(levelLadder(0, [])).toEqual([{ level: 1, at: 0, state: "reached" }]);
  });

  it("matches the summary's level for every points value", () => {
    const thresholds = [5, 15, 40];
    for (const points of [0, 4, 5, 14, 15, 39, 40, 1000]) {
      const level = 1 + thresholds.filter((at) => at <= points).length;
      expect(levelLadder(points, thresholds).filter((step) => step.state === "reached").length).toBe(level);
    }
  });

  it("scales a bar to the leader's points, clamped, and is empty without points", () => {
    expect(leaderShare(50, 200)).toBe(25);
    expect(leaderShare(200, 200)).toBe(100);
    expect(leaderShare(300, 200)).toBe(100);
    expect(leaderShare(5, 0)).toBe(0);
    expect(leaderShare(1, 3)).toBe(33);
  });
});
