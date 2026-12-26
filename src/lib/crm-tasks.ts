import { z } from "zod";

/**
 * CRM-05 shared model: tasks, notes and timeline paging. Pure and client-safe so the
 * UI and the server validate with the same rules.
 */
/** Stored `open` is To do; "open" in filters and counts means not done (open or in_progress). */
export const taskStatuses = ["open", "in_progress", "done"] as const;
export type TaskStatus = typeof taskStatuses[number];
/** Board columns in order: To do, In progress, Done. */
export const boardColumns = taskStatuses;
export const taskRepeats = ["none", "daily", "weekly", "monthly"] as const;
export type TaskRepeat = typeof taskRepeats[number];
/** Accent support token keys (theme registry), never hex, so every palette colours projects. */
export const taskProjectColors = ["accent-support-1", "accent-support-2", "accent-support-3"] as const;
export type TaskProjectColor = typeof taskProjectColors[number];
export const TASK_SUBTASK_MAX = 50;
export const TASK_PROJECT_MAX = 100;
export const TASK_PROJECT_NAME_MAX = 80;
/** Cards per open board column, and Done cards per "Show more" page (most recently completed first). */
export const BOARD_COLUMN_LIMIT = 200;
export const BOARD_DONE_PAGE = 50;
export const CALENDAR_MAX_DAYS = 62;
export const CALENDAR_LIMIT = 1000;
export const taskPriorities = ["none", "low", "medium", "high"] as const;
export type TaskPriority = typeof taskPriorities[number];
export const TASK_PAGE_SIZE = 20;
export const NOTE_MAX = 10_000;
export const TASK_BODY_MAX = 5_000;
export const TIMELINE_PAGE_SIZE = 50;
export const RELATED_TASKS_LIMIT = 20;

/** Offset (minutes) of a time zone at an instant, e.g. +60 for Berlin in winter. */
function zoneOffset(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(instant).filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  return (Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - instant.getTime()) / 60_000;
}
/** A wall-clock time in `timeZone`, the ministry's own ("2026-11-06T17:00"), as an instant. */
export function zonedToInstant(local: string, timeZone: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let instant = new Date(guess - zoneOffset(new Date(guess), timeZone) * 60_000);
  // Re-check once across a DST edge.
  instant = new Date(guess - zoneOffset(instant, timeZone) * 60_000);
  const back = instantToZoned(instant, timeZone);
  return back === local ? instant : null;
}
/** An instant as a wall-clock string in `timeZone`, for datetime-local inputs. */
export function instantToZoned(instant: Date, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(instant).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
/** Calendar day of an instant in `timeZone` (YYYY-MM-DD). */
export function zonedDay(instant: Date, timeZone: string) { return instantToZoned(instant, timeZone).slice(0, 10); }

/** Not done (To do or In progress) and due in the past. Done tasks are never overdue. */
export function isOverdue(status: TaskStatus, dueAt: Date | string | null, now = new Date()) {
  return status !== "done" && dueAt !== null && new Date(dueAt).getTime() < now.getTime();
}

// ---------------------------------------------------------------------------
// Repeat: the next occurrence's due time (spec section 5). Calendar arithmetic runs on the wall clock of the task time zone, so the time of day is
// kept across daylight-saving changes. Monthly clamps to the month's last day (31 Jan -> 28/29 Feb). The step repeats until the date is on or after
// today (in the zone), computed directly rather than by looping.
const dayNumber = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
const dayText = (n: number) => { const d = new Date(n * 86_400_000), y = d.getUTCFullYear(); return `${String(y).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`; };
function addMonths(date: string, months: number) {
  const total = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + months, y = Math.floor(total / 12), m = total % 12 + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = Math.min(Number(date.slice(8, 10)), last);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
/** The calendar day of the next occurrence (YYYY-MM-DD), at least one step after `date` and not before `today`. */
export function nextRepeatDay(date: string, repeat: Exclude<TaskRepeat, "none">, today: string) {
  const behind = dayNumber(today) - dayNumber(date);
  if (repeat === "daily") return dayText(dayNumber(date) + Math.max(1, behind));
  if (repeat === "weekly") return dayText(dayNumber(date) + 7 * Math.max(1, Math.ceil(behind / 7)));
  let months = (Number(today.slice(0, 4)) - Number(date.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(date.slice(5, 7));
  if (addMonths(date, months) < today) months += 1;
  return addMonths(date, Math.max(1, months));
}
/** The next occurrence's due instant: same wall-clock time on the next repeat day. A time that does not exist that day (spring forward) moves later. */
export function nextDueAt(dueAt: Date, repeat: Exclude<TaskRepeat, "none">, now: Date, timeZone: string) {
  const local = instantToZoned(dueAt, timeZone), seconds = ((dueAt.getTime() % 60_000) + 60_000) % 60_000;
  const day = nextRepeatDay(local.slice(0, 10), repeat, zonedDay(now, timeZone));
  const [hour, minute] = local.slice(11).split(":").map(Number);
  for (let shift = 0; shift <= 180; shift += 15) {
    const total = hour * 60 + minute + shift;
    if (total >= 24 * 60) break;
    const instant = zonedToInstant(`${day}T${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`, timeZone);
    if (instant) return new Date(instant.getTime() + seconds);
  }
  // Unreachable for real zones (gaps are at most a few hours, never at the end of a day); fall back to noon UTC that day.
  return new Date(`${day}T12:00:00.000Z`);
}
export type DueBucket = "overdue" | "today" | "upcoming" | "none";
export function dueBucket(status: TaskStatus, dueAt: Date | string | null, now: Date, timeZone: string): DueBucket {
  if (dueAt === null) return "none";
  if (isOverdue(status, dueAt, now)) return "overdue";
  return zonedDay(new Date(dueAt), timeZone) === zonedDay(now, timeZone) ? "today" : "upcoming";
}

// Storage-compatible: PostgreSQL text rejects NUL and would replace an unpaired surrogate.
const title = z.string().trim().min(1).max(200).refine((value) => value.isWellFormed() && !value.includes("\0"));
const body = z.string().max(TASK_BODY_MAX).transform((value) => value.replace(/\s+$/u, ""));
/** Due input: a wall-clock datetime-local value in the ministry's zone, an ISO instant, or "" to clear. */
const due = (timeZone: string) => z.union([z.literal(""), z.null(), z.string().max(40)]).transform((value, context) => {
  if (!value) return null;
  const instant = /Z|[+-]\d{2}:\d{2}$/.test(value) ? new Date(value) : zonedToInstant(value, timeZone);
  // Years 1 to 9999 round-trip through ISO text and PostgreSQL timestamptz; year 0 and expanded years do not.
  if (!instant || Number.isNaN(instant.getTime()) || instant.getUTCFullYear() < 1 || instant.getUTCFullYear() > 9999) {
    context.addIssue({ code: "custom", message: "DUE" }); return z.NEVER;
  }
  return instant;
});
const optionalId = z.union([z.uuid(), z.literal(""), z.null()]).transform((value) => (value ? value : null));
const optionalUser = z.union([z.string().min(1).max(200), z.literal(""), z.null()]).transform((value) => value || null);
const subtaskTitle = z.string().trim().min(1).max(200).refine((value) => value.isWellFormed() && !value.includes("\0"));
/** A new task starts in To do or In progress; it is completed by moving it (so a repeating task rolls forward). */
export const taskInputIn = (timeZone: string) => z.object({
  title, body: body.default(""), priority: z.enum(taskPriorities).default("none"), dueAt: due(timeZone).optional(),
  assigneeUserId: optionalUser.optional(), contactId: optionalId.optional(), companyId: optionalId.optional(), opportunityId: optionalId.optional(),
  projectId: optionalId.optional(), status: z.enum(["open", "in_progress"]).default("open"), repeat: z.enum(taskRepeats).default("none"),
  subtasks: z.array(subtaskTitle).max(TASK_SUBTASK_MAX).optional(),
}).strict();
/** The input's shape, for callers that send instants or only check fields; a wall-clock due time is read with `taskInputIn(the ministry's zone)`. */
export const taskInput = taskInputIn("UTC");
/** Subtasks are sent as the full list: `id` for kept rows, none for new ones. The list replaces the old one in one transaction. */
export const subtaskList = z.array(z.object({ id: z.uuid().optional(), title: subtaskTitle, done: z.boolean().default(false) }).strict()).max(TASK_SUBTASK_MAX)
  .refine((list) => new Set(list.flatMap((item) => (item.id ? [item.id] : []))).size === list.filter((item) => item.id).length);
export const taskPatchIn = (timeZone: string) => z.object({
  title: title.optional(), body: body.optional(), priority: z.enum(taskPriorities).optional(), dueAt: due(timeZone).optional(),
  assigneeUserId: optionalUser.optional(), status: z.enum(taskStatuses).optional(),
  contactId: optionalId.optional(), companyId: optionalId.optional(), opportunityId: optionalId.optional(),
  projectId: optionalId.optional(), repeat: z.enum(taskRepeats).optional(), subtasks: subtaskList.optional(),
  archived: z.boolean().optional(), version: z.number().int().min(1),
}).strict();
export const taskPatch = taskPatchIn("UTC");
/** Board drag and keyboard move: the target column and, for a project task, the index inside it (the end when omitted). */
export const taskMove = z.object({ status: z.enum(taskStatuses), index: z.number().int().min(0).max(100_000).optional(), version: z.number().int().min(1) }).strict();
export type TaskMove = z.input<typeof taskMove>;
/** Undo of a completion: the completed task's version, the status it had, and the next occurrence the completion made (repeating tasks). */
export const taskUndoCompletion = z.object({ status: z.enum(["open", "in_progress"]), version: z.number().int().min(1), nextTaskId: z.uuid().optional() }).strict();
export type TaskUndoCompletion = z.input<typeof taskUndoCompletion>;

const projectName = z.string().trim().min(1).max(TASK_PROJECT_NAME_MAX).refine((value) => value.isWellFormed() && !value.includes("\0"));
export const taskProjectInput = z.object({ name: projectName, color: z.enum(taskProjectColors).default(taskProjectColors[0]) }).strict();
export const taskProjectPatch = z.object({
  name: projectName.optional(), color: z.enum(taskProjectColors).optional(), position: z.number().int().min(0).max(TASK_PROJECT_MAX).optional(),
  archived: z.boolean().optional(), version: z.number().int().min(1),
}).strict();
export type TaskProjectInput = z.input<typeof taskProjectInput>;
export type TaskProjectPatch = z.input<typeof taskProjectPatch>;
export type TaskInput = z.input<typeof taskInput>;
export type TaskPatch = z.input<typeof taskPatch>;

export const noteTargets = ["person", "company", "deal"] as const;
export type NoteTarget = typeof noteTargets[number];
const noteBody = z.string().max(NOTE_MAX).refine((value) => value.trim().length > 0).transform((value) => value.replace(/\s+$/u, ""));
export const noteInput = z.object({ target: z.enum(noteTargets), targetId: z.uuid(), body: noteBody }).strict();
export const notePatch = z.object({ body: noteBody.optional(), archived: z.boolean().optional(), version: z.number().int().min(1) }).strict();
export type NoteInput = z.input<typeof noteInput>;
export type NotePatch = z.input<typeof notePatch>;

// ---------------------------------------------------------------------------
// Task list state (URL-backed). The list opens on everyone's tasks the person may read ("any"); "me" is the Mine chip.
export const taskSorts = ["due", "created", "updated", "priority", "title"] as const;
const one = (value: unknown) => (Array.isArray(value) ? value[0] : value);
/** `project`: all, none (no project) or a project id. `status`: open = not done, todo = stored open, in_progress, done, all. `due` by_today = overdue + today. */
const projectFilter = z.union([z.enum(["all", "none"]), z.uuid()]).default("all");
export const taskQuery = z.object({
  assignee: z.string().max(200).default("any"),
  status: z.enum(["open", "todo", "in_progress", "done", "all"]).default("open"),
  due: z.enum(["", "overdue", "today", "by_today", "upcoming", "none"]).default(""),
  related: z.enum(["", "person", "company", "deal", "none"]).default(""),
  project: projectFilter, campaign: z.uuid().optional(),
  q: z.string().trim().max(100).default(""),
  sort: z.string().regex(new RegExp(`^-?(${taskSorts.join("|")})$`)).default("due"),
  page: z.coerce.number().int().min(1).max(100000).default(1),
}).strict();
export type TaskQuery = z.output<typeof taskQuery>;
export const taskQueryKeys = ["assignee", "status", "due", "related", "project", "campaign", "q", "sort", "page"] as const;
const pick = (raw: Record<string, unknown>, keys: readonly string[]) => Object.fromEntries(keys.flatMap((key) => (raw[key] === undefined ? [] : [[key, one(raw[key])]])));
export function parseTaskQuery(raw: Record<string, unknown>) {
  return taskQuery.safeParse(pick(raw, taskQueryKeys));
}
/** The board: the list filters without status, sort and page (columns are statuses); `donePage` pages the Done column. */
export const taskBoardQuery = taskQuery.omit({ status: true, sort: true, page: true }).extend({ donePage: z.coerce.number().int().min(1).max(1000).default(1) }).strict();
export type TaskBoardQuery = z.output<typeof taskBoardQuery>;
export const taskBoardQueryKeys = ["assignee", "due", "related", "project", "campaign", "q", "donePage"] as const;
export function parseTaskBoardQuery(raw: Record<string, unknown>) { return taskBoardQuery.safeParse(pick(raw, taskBoardQueryKeys)); }
/** The calendar: due tasks in [from, to] (calendar days in the task time zone, at most 62), `scope` mine (default) or all. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().startsWith(value));
export const taskCalendarQuery = z.object({ from: day, to: day, project: projectFilter, campaign: z.uuid().optional(), scope: z.enum(["mine", "all"]).default("mine") }).strict()
  .refine((value) => value.from <= value.to && dayNumber(value.to) - dayNumber(value.from) + 1 <= CALENDAR_MAX_DAYS);
export type TaskCalendarQuery = z.output<typeof taskCalendarQuery>;
export function parseTaskCalendarQuery(raw: Record<string, unknown>) { return taskCalendarQuery.safeParse(pick(raw, ["from", "to", "project", "campaign", "scope"])); }
export function taskQueryParams(query: TaskQuery) {
  const params = new URLSearchParams(), defaults = taskQuery.parse({});
  for (const key of taskQueryKeys) if (query[key] !== defaults[key]) params.set(key, String(query[key]));
  return params;
}

// ---------------------------------------------------------------------------
// Timeline paging: a cursor is the (time, id) of the last item shown. The time is the
// database's own microsecond-precision UTC text, so no two rows collapse into one.
export function encodeCursor(at: string, id: string) { return `${at}_${id}`; }
export function decodeCursor(cursor: string | null | undefined) {
  if (!cursor) return null;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z)_([0-9a-f-]{36})$/.exec(cursor);
  return match ? { at: match[1], id: match[2] } : undefined;
}
