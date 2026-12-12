import { describe, expect, it } from "vitest";
import { latestNotices, parseActivityKind, personalActivity, personalHomeRows, personalQuickActions } from "@/lib/personal-home";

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
  it("builds Activity from notes, course progress and memberships, filtered by category (FA-8)", () => {
    const notes = [{ lessonId: "l1", updatedAt: "2026-12-09T09:00:00.000Z", lesson: "Prayer", course: { slug: "walk", title: "Walking with God" } },
      { lessonId: "l2", updatedAt: "2026-12-11T09:00:00.000Z", lesson: null, course: null }];
    const courses = [{ slug: "walk", title: "Walking with God", completed: 1, lastActivity: "2026-12-10T09:00:00.000Z", nextLesson: "l9" },
      { slug: "new", title: "Not started", completed: 0, lastActivity: "2026-12-12T09:00:00.000Z", nextLesson: null }];
    const communities = [{ slug: "youth", name: "Youth Group" }];
    const all = personalActivity({ notes, courses, communities }, "all");
    expect(all.map((row) => row.key)).toEqual(["note-l2", "course-walk", "note-l1", "community-youth"]);
    expect(all.map((row) => "href" in row ? row.href : null)).toEqual([null, "/courses/walk/learn?lesson=l9", "/courses/walk/learn?lesson=l1", "/communities/youth/forum"]);
    expect(personalActivity({ notes, courses, communities }, "learning").map((row) => row.kind)).toEqual(["course"]);
    expect(personalActivity({ notes, courses, communities }, "community").map((row) => row.kind)).toEqual(["community"]);
    expect(personalActivity({ notes, courses, communities }, "notes").map((row) => row.key)).toEqual(["note-l2", "note-l1"]);
    expect([parseActivityKind("notes"), parseActivityKind("all"), parseActivityKind("x"), parseActivityKind(undefined)]).toEqual(["notes", "all", "all", "all"]);
  });
});
