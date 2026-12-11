import { describe, expect, it } from "vitest";
import { latestNotices, personalHomeRows, personalQuickActions } from "@/lib/personal-home";

describe("personal Home (M10)", () => {
  it("shows a fixed default set of four quick actions, each opening a page that exists", () => {
    expect(personalQuickActions.map((action) => action.id)).toEqual(["notes", "saved", "learning", "discover"]);
    expect(personalQuickActions.map((action) => action.href)).toEqual(["/account/notes", "/discover?saved=1", "/account/learning", "/discover"]);
  });
  it("merges each community's notifications newest first and keeps the first rows", () => {
    const a = [{ id: "a1", createdAt: "2026-12-10T09:00:00.000Z" }, { id: "a2", createdAt: "2026-12-08T09:00:00.000Z" }];
    const b = [{ id: "b1", createdAt: "2026-12-11T09:00:00+00:00" }, { id: "b2", createdAt: "2026-12-09T09:00:00.000Z" }];
    expect(latestNotices([a, b], personalHomeRows).map((row) => row.id)).toEqual(["b1", "a1", "b2"]);
    expect(latestNotices([], 3)).toEqual([]);
  });
});
