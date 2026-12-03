import { describe, expect, it } from "vitest";
import { ageInDays, bestPosts, exposureOf, nextRow, rowsToSlots, slotRows, weekOrder } from "../../src/lib/social/phone-publish";
import type { PostRow, Reading } from "../../src/lib/social/analytics-view";
import { postMetricKeys } from "../../src/lib/social/analytics-view";

const none: Reading = { value: null, availability: "unavailable" };
const post = (ref: string, values: Partial<Record<(typeof postMetricKeys)[number], number>>): PostRow => ({
  ref, plannerPostId: null, publishedAt: "2026-11-01T10:00:00Z", connectionId: "c1", platform: "instagram",
  metrics: Object.fromEntries(postMetricKeys.map((key) => [key, values[key] === undefined ? none : { value: values[key]!, availability: "available" }])) as PostRow["metrics"],
});

describe("phone slot rows", () => {
  it("groups slots by time with Monday-first days", () => {
    expect(slotRows([{ day: 0, time: "18:30" }, { day: 1, time: "09:00" }, { day: 3, time: "09:00" }, { day: 1, time: "18:30" }]))
      .toEqual([{ time: "09:00", days: [1, 3] }, { time: "18:30", days: [1, 0] }]);
  });
  it("round-trips to the API slots and drops duplicates and empty rows", () => {
    const slots = rowsToSlots([{ time: "09:00", days: [1, 2] }, { time: "09:00", days: [2] }, { time: "10:00", days: [] }, { time: "", days: [1] }]);
    expect(slots).toEqual([{ day: 1, time: "09:00" }, { day: 2, time: "09:00" }]);
    expect(slotRows(slots)).toEqual([{ time: "09:00", days: [1, 2] }]);
  });
  it("adds the first free hour from nine, every day", () => {
    expect(nextRow([])).toEqual({ time: "09:00", days: [...weekOrder] });
    expect(nextRow([{ time: "09:00", days: [1] }, { time: "10:00", days: [1] }]).time).toBe("11:00");
  });
});

describe("phone best posts", () => {
  it("uses the first reported exposure and never invents one", () => {
    expect(exposureOf(post("a", { impressions: 40, views: 90 }))).toEqual({ metric: "impressions", value: 40 });
    expect(exposureOf(post("b", { likes: 3 }))).toBeNull();
  });
  it("picks the most viewed and most liked; null when nobody reported", () => {
    const rows = [post("a", { reach: 10, likes: 9 }), post("b", { reach: 30, likes: 1 }), post("c", {})];
    const found = bestPosts(rows);
    expect(found.viewed?.ref).toBe("b");
    expect(found.liked?.ref).toBe("a");
    expect(bestPosts([post("c", {})])).toEqual({ viewed: null, liked: null });
  });
  it("counts whole days since publishing", () => {
    expect(ageInDays("2026-11-01T10:00:00Z", new Date("2026-11-03T09:00:00Z"))).toBe(1);
    expect(ageInDays("2026-11-05T10:00:00Z", new Date("2026-11-03T09:00:00Z"))).toBe(0);
  });
});
