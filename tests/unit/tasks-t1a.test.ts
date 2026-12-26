import { describe, expect, it } from "vitest";
import {
  BOARD_COLUMN_LIMIT, BOARD_DONE_PAGE, CALENDAR_MAX_DAYS, TASK_PROJECT_MAX, TASK_SUBTASK_MAX, boardColumns, isOverdue, nextDueAt, nextRepeatDay, parseTaskBoardQuery,
  parseTaskCalendarQuery, parseTaskQuery, subtaskList, taskInput, taskMove, taskPatch, taskProjectColors, taskProjectInput, taskProjectPatch, taskQueryParams, instantToZoned,
} from "../../src/lib/crm-tasks";
import { crmTaskRepeats, crmTaskStatuses, taskProjectColors as schemaColors } from "../../src/db/schema";
import { BRAND_THEMES, COLOR_MODES, themeRegistry } from "../../src/lib/theme-registry";

// Tasks T1a (spec docs/superpowers/specs/2026-12-04-tasks-in-depth-design.md, sections 4, 5 and 9): pure rules shared by server and screens.
const id = "00000000-0000-4000-8000-000000000001";

describe("repeat: next due date", () => {
  it("advances one day, week or month from a day that is not behind", () => {
    expect(nextRepeatDay("2026-12-04", "daily", "2026-12-04")).toBe("2026-12-05");
    expect(nextRepeatDay("2026-12-04", "weekly", "2026-12-04")).toBe("2026-12-11");
    expect(nextRepeatDay("2026-12-04", "monthly", "2026-12-04")).toBe("2027-01-04");
    // Completed early: still exactly one step on.
    expect(nextRepeatDay("2026-12-20", "daily", "2026-12-04")).toBe("2026-12-21");
    expect(nextRepeatDay("2026-12-20", "monthly", "2026-12-04")).toBe("2027-01-20");
  });
  it("clamps months to the last day: 31 Jan -> 28 Feb, or 29 Feb in a leap year; 31 Mar -> 30 Apr", () => {
    expect(nextRepeatDay("2027-01-31", "monthly", "2027-01-01")).toBe("2027-02-28");
    expect(nextRepeatDay("2028-01-31", "monthly", "2028-01-01")).toBe("2028-02-29");
    expect(nextRepeatDay("2026-03-31", "monthly", "2026-03-01")).toBe("2026-04-30");
    expect(nextRepeatDay("2026-12-31", "monthly", "2026-12-01")).toBe("2027-01-31");
  });
  it("repeats the step until the day is on or after today, without skipping today", () => {
    expect(nextRepeatDay("2026-11-01", "daily", "2026-12-04")).toBe("2026-12-04");
    expect(nextRepeatDay("2026-11-06", "weekly", "2026-12-04")).toBe("2026-12-04");
    expect(nextRepeatDay("2026-11-05", "weekly", "2026-12-04")).toBe("2026-12-10");
    expect(nextRepeatDay("2026-09-04", "monthly", "2026-12-04")).toBe("2026-12-04");
    expect(nextRepeatDay("2026-09-05", "monthly", "2026-12-04")).toBe("2026-12-05");
    expect(nextRepeatDay("2026-09-03", "monthly", "2026-12-04")).toBe("2027-01-03");
    // Month-end clamping while catching up uses the original day each time.
    expect(nextRepeatDay("2026-01-31", "monthly", "2026-04-15")).toBe("2026-04-30");
    expect(nextRepeatDay("2026-01-31", "monthly", "2026-05-01")).toBe("2026-05-31");
    // Very old dates are computed directly, not looped.
    expect(nextRepeatDay("0001-01-01", "daily", "2026-12-04")).toBe("2026-12-04");
  });
  it("keeps the wall-clock time in the task time zone across daylight saving changes", () => {
    const now = new Date("2026-03-01T12:00:00Z");
    // 09:00 Berlin in winter (08:00Z) -> 09:00 Berlin in summer (07:00Z).
    expect(nextDueAt(new Date("2026-03-28T08:00:00Z"), "daily", now, "Europe/Berlin").toISOString()).toBe("2026-03-29T07:00:00.000Z");
    expect(nextDueAt(new Date("2026-10-24T07:00:00Z"), "daily", new Date("2026-10-01T00:00:00Z"), "Europe/Berlin").toISOString()).toBe("2026-10-25T08:00:00.000Z");
    // 02:30 does not exist on 29 Mar 2026 in Berlin: the occurrence moves to the first valid quarter hour after it.
    const next = nextDueAt(new Date("2026-03-28T01:30:00Z"), "daily", now, "Europe/Berlin");
    expect(instantToZoned(next, "Europe/Berlin")).toBe("2026-03-29T03:00");
    // Seconds are kept.
    expect(nextDueAt(new Date("2026-03-10T08:00:45Z"), "weekly", now, "Europe/Berlin").toISOString()).toBe("2026-03-17T08:00:45.000Z");
  });
  it("uses the day in the task time zone, not UTC, to decide what today is", () => {
    // 23:30 UTC on 3 Dec is 00:30 on 4 Dec in Berlin, so a daily task due 1 Dec rolls to 4 Dec.
    const late = new Date("2026-12-03T23:30:00Z");
    expect(instantToZoned(nextDueAt(new Date("2026-12-01T09:00:00Z"), "daily", late, "Europe/Berlin"), "Europe/Berlin")).toBe("2026-12-04T10:00");
    // Another zone gives another day.
    expect(nextDueAt(new Date("2026-12-01T09:00:00Z"), "daily", late, "America/New_York").toISOString()).toBe("2026-12-03T09:00:00.000Z");
  });
});

describe("statuses and filters", () => {
  it("adds In progress as a board column; stored open is To do and not done counts as open", () => {
    expect(boardColumns).toEqual(["open", "in_progress", "done"]);
    expect([...crmTaskStatuses]).toEqual([...boardColumns]);
    const now = new Date("2026-12-04T12:00:00Z");
    expect(isOverdue("in_progress", "2026-12-04T11:00:00Z", now)).toBe(true);
    expect(isOverdue("open", "2026-12-04T11:00:00Z", now)).toBe(true);
    expect(isOverdue("done", "2026-12-04T11:00:00Z", now)).toBe(false);
  });
  it("parses list state: statuses, by_today, project", () => {
    for (const status of ["open", "todo", "in_progress", "done", "all"]) expect(parseTaskQuery({ status }).success, status).toBe(true);
    const parsed = parseTaskQuery({ due: "by_today", project: id });
    expect(parsed.success && parsed.data).toMatchObject({ due: "by_today", project: id, status: "open" });
    expect(parsed.success && taskQueryParams(parsed.data).toString()).toBe(`due=by_today&project=${id}`);
    expect(parseTaskQuery({}).success && parseTaskQuery({}).data?.project).toBe("all");
    for (const raw of [{ project: "nope" }, { status: "cancelled" }]) expect(parseTaskQuery(raw).success).toBe(false);
  });
  it("parses board state without status, sort or page; Done pages by 50", () => {
    expect(BOARD_COLUMN_LIMIT).toBe(200); expect(BOARD_DONE_PAGE).toBe(50);
    expect(parseTaskBoardQuery({ project: "none", donePage: "2" })).toMatchObject({ success: true, data: { project: "none", donePage: 2, assignee: "any" } });
    expect(parseTaskBoardQuery({ status: "done" }).success).toBe(true); // ignored, not an error: board columns are statuses
    expect(parseTaskBoardQuery({ donePage: "0" }).success).toBe(false);
  });
  it("parses calendar ranges of at most 62 days", () => {
    expect(CALENDAR_MAX_DAYS).toBe(62);
    expect(parseTaskCalendarQuery({ from: "2026-12-01", to: "2027-01-31" })).toMatchObject({ success: true, data: { scope: "mine", project: "all" } });
    expect(parseTaskCalendarQuery({ from: "2026-12-01", to: "2027-02-01" }).success).toBe(false);
    expect(parseTaskCalendarQuery({ from: "2026-12-02", to: "2026-12-01" }).success).toBe(false);
    expect(parseTaskCalendarQuery({ from: "2026-02-30", to: "2026-03-01" }).success).toBe(false);
    expect(parseTaskCalendarQuery({ from: "2026-12-01", to: "2026-12-31", scope: "all", project: id }).success).toBe(true);
    expect(parseTaskCalendarQuery({ from: "2026-12-01" }).success).toBe(false);
  });
});

describe("inputs and limits", () => {
  it("creates in To do or In progress, with project, repeat and up to 50 subtask titles", () => {
    expect(taskInput.parse({ title: "Visit", projectId: id, status: "in_progress", repeat: "weekly", dueAt: "2026-12-04T09:00", subtasks: [" Call ", "Bring"] }))
      .toMatchObject({ status: "in_progress", repeat: "weekly", projectId: id, subtasks: ["Call", "Bring"] });
    expect(taskInput.parse({ title: "x" })).toMatchObject({ status: "open", repeat: "none" });
    expect(taskInput.safeParse({ title: "x", status: "done" }).success).toBe(false);
    expect(taskInput.safeParse({ title: "x", repeat: "yearly" }).success).toBe(false);
    expect(TASK_SUBTASK_MAX).toBe(50);
    expect(taskInput.safeParse({ title: "x", subtasks: Array.from({ length: 51 }, (_, i) => `s${i}`) }).success).toBe(false);
    expect(taskInput.safeParse({ title: "x", subtasks: [" "] }).success).toBe(false);
    expect(taskInput.safeParse({ title: "x", subtasks: ["y".repeat(201)] }).success).toBe(false);
  });
  it("patches subtasks as the full list: kept ids unique, new rows without id, at most 50", () => {
    expect(taskPatch.parse({ version: 1, status: "in_progress", subtasks: [{ id, title: "A", done: true }, { title: "B" }] }).subtasks)
      .toEqual([{ id, title: "A", done: true }, { title: "B", done: false }]);
    expect(subtaskList.safeParse([{ id, title: "A" }, { id, title: "B" }]).success).toBe(false);
    expect(subtaskList.safeParse(Array.from({ length: 51 }, () => ({ title: "x" }))).success).toBe(false);
    expect(taskPatch.safeParse({ version: 1, projectId: "" }).success && taskPatch.parse({ version: 1, projectId: "" }).projectId).toBeNull();
  });
  it("moves with a status, an optional index and the version", () => {
    expect(taskMove.parse({ status: "done", version: 3 })).toEqual({ status: "done", version: 3 });
    for (const bad of [{ status: "todo", version: 1 }, { status: "open", index: -1, version: 1 }, { status: "open" }, { status: "open", version: 1, extra: 1 }]) expect(taskMove.safeParse(bad).success).toBe(false);
  });
  it("validates projects: name 1 to 80 characters, colour from the accent support tokens, 100 per ministry", () => {
    expect(TASK_PROJECT_MAX).toBe(100);
    expect(taskProjectInput.parse({ name: " Outreach " })).toEqual({ name: "Outreach", color: "accent-support-1" });
    for (const bad of [{ name: "" }, { name: "x".repeat(81) }, { name: "x", color: "#ff0000" }, { name: "x", color: "chart-1" }]) expect(taskProjectInput.safeParse(bad).success).toBe(false);
    expect(taskProjectPatch.safeParse({ archived: true, version: 1 }).success).toBe(true);
    expect(taskProjectPatch.safeParse({ position: -1, version: 1 }).success).toBe(false);
  });
  it("project colours exist in every theme, light and dark, and match the database check", () => {
    expect([...schemaColors]).toEqual([...taskProjectColors]);
    expect([...crmTaskRepeats]).toEqual(["none", "daily", "weekly", "monthly"]);
    for (const theme of BRAND_THEMES) for (const mode of COLOR_MODES) for (const color of taskProjectColors) {
      expect((themeRegistry[theme][mode] as Record<string, string>)[`--${color}`], `${theme} ${mode} ${color}`).toBeTruthy();
    }
  });
});
