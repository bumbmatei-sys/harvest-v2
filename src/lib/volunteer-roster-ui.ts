/** Pure helpers for the Volunteers screen (roles, the rota by day or week, requests and availability). No data fetching; the roster API decides who may do what. */
import { fromLocalInput, toLocalInput } from "./event-view";
import { initials as nameInitials } from "./initials";

export type RosterRole = { id: string; name: string; description: string; department: string | null; archived: boolean; campaignId?: string | null };
export type RosterSlot = { id: string; roleId: string; eventId: string | null; /** A service's shift: its name, team and time belong to the service. */ serviceId?: string | null; title: string; serviceDate: string; startsAt: string; endsAt: string; needed: number; open: boolean; filled: number; /** Set once a leader calls the shift off; the people on it keep seeing it. */ cancelledAt?: string | null; cancelMessage?: string | null };
export type RosterAssignment = { /** Set once the person said they will be there. */ confirmedAt?: string | null; id: string; slotId: string; roleId: string; userId: string | null; volunteerId: string | null };
export type RosterRequest = { id: string; slotId: string; userId: string; replacementUserId: string | null; kind: "swap" | "decline"; state: "pending" | "approved" | "rejected" | "cancelled" | "declined"; replacementAcceptedAt: string | null; createdAt: string };
export type RosterAvailability = { userId: string; unavailableDate: string };
export type RosterVolunteer = { id: string; roleId: string; userId: string | null; contactId: string | null; startDate: string; endDate: string | null; note: string | null; invited?: boolean; displayName?: string | null };
/** GET /api/workspaces/{tenantId}/volunteers. `volunteers` (the role directory) is only sent to staff. */
export type Roster = { roles: RosterRole[]; slots: RosterSlot[]; assignments: RosterAssignment[]; requests: RosterRequest[]; availability: RosterAvailability[]; volunteers?: RosterVolunteer[]; /** Requests nobody has answered yet, in any week. */ pending?: number };
export type RosterRange = { from: string; to: string };
/** The roster as the screens read it, times as text as the API sends them: a page that passes the server's own dates on would break every sort by time. */
export const plainRoster = (roster: unknown): Roster => JSON.parse(JSON.stringify(roster)) as Roster;
/** Display names the page may show: members by user id, CRM people by contact id. Missing entries show initials and "Volunteer". */
export type RosterNames = { users: Record<string, string>; contacts: Record<string, string> };

export const rosterTabs = ["rota", "teams", "requests", "availability"] as const;
export type RosterTab = (typeof rosterTabs)[number];
/** The tabs a viewer sees: Requests is for staff (volunteers:manage) only. */
export const visibleTabs = (manage: boolean): RosterTab[] => rosterTabs.filter((tab) => tab !== "requests" || manage);

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (value: unknown): value is string => typeof value === "string" && dayPattern.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const toDay = (date: Date) => date.toISOString().slice(0, 10);
/** A calendar day moved by whole days (dates only, no time zone). */
export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return toDay(date);
}
/** Today on the ministry's wall clock (`YYYY-MM-DD`), the zone the server files a shift's day under. */
export function zonedToday(timeZone: string, now = Date.now()): string {
  return new Intl.DateTimeFormat("fr-CA", { dateStyle: "short", timeZone }).format(new Date(now));
}
/** The Monday-to-Sunday week that holds `day`. */
export function weekOf(day: string): RosterRange {
  const weekday = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  const from = addDays(day, -weekday);
  return { from, to: addDays(from, 6) };
}
/** The first to the last day of the month that holds `day`. */
export function monthOf(day: string): RosterRange {
  const first = `${day.slice(0, 7)}-01`;
  const next = new Date(`${first}T00:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  return { from: first, to: addDays(toDay(next), -1) };
}
export function addMonths(day: string, months: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}
/** What the Requests tab loads: from a month back to three months ahead. Its count and its Pending list both mean shifts still to come in it. */
export const requestsRange = (today: string): RosterRange => ({ from: weekOf(addMonths(today, -1)).from, to: addMonths(today, 3) });
export const rangeQuery = (range: RosterRange) => `?${new URLSearchParams({ from: range.from, to: range.to })}`;
/** A `YYYY-MM-DD` day as a local Date at midnight (for date formatting and the calendars, which read local dates). */
export const dayDate = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));

/** Shifts grouped by their service day, days in order, shifts by start time within a day. */
export function slotsByDay(slots: readonly RosterSlot[]): { day: string; slots: RosterSlot[] }[] {
  const days = new Map<string, RosterSlot[]>();
  for (const slot of [...slots].sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id))) days.set(slot.serviceDate, [...(days.get(slot.serviceDate) ?? []), slot]);
  return [...days.keys()].sort().map((day) => ({ day, slots: days.get(day)! }));
}

/** Who an assignment names, as far as the viewer may know: a member's name, a CRM person's name, or nothing (shown as "Volunteer"). */
export function assigneeName(assignment: RosterAssignment, names: RosterNames, directory: readonly RosterVolunteer[] = []): string | null {
  if (assignment.userId) return names.users[assignment.userId] || null;
  const volunteer = directory.find((item) => item.id === assignment.volunteerId);
  if (volunteer?.userId) return names.users[volunteer.userId] || null;
  if (volunteer?.contactId) return names.contacts[volunteer.contactId] || null;
  return null;
}
export function volunteerName(volunteer: RosterVolunteer, names: RosterNames): string | null {
  return (volunteer.userId ? names.users[volunteer.userId] : volunteer.contactId ? names.contacts[volunteer.contactId] : null) || null;
}
/** Up to two initials for an avatar; "?" when the name is not known. */
export function initials(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  return nameInitials(parts.join(" "), 2, "?");
}

/** The volunteers of one role who are still serving on `today` (no end date, or one not yet passed). */
export const activeVolunteers = (directory: readonly RosterVolunteer[], roleId: string, today: string) =>
  directory.filter((volunteer) => volunteer.roleId === roleId && (!volunteer.endDate || (volunteer.endDate >= today && volunteer.endDate >= volunteer.startDate)));
/** A team's people now: each person once, however many records they have. */
export function teamPeople(directory: readonly RosterVolunteer[], roleId: string, today: string): RosterVolunteer[] {
  return [...new Map(activeVolunteers(directory, roleId, today).map((volunteer) => [volunteer.userId ?? volunteer.contactId ?? volunteer.id, volunteer])).values()];
}
/** The last day served when staff stop someone today: yesterday, so they leave the team at once (before a later start, the day before it). */
export const stopDate = (startDate: string, today: string) => addDays(startDate > today ? startDate : today, -1);

/** The viewer's own place on a shift and a pending request of theirs on it. */
export function myShift(roster: Roster, slotId: string, me: string) {
  const assignment = roster.assignments.find((item) => item.slotId === slotId && item.userId === me) ?? null;
  const request = roster.requests.find((item) => item.slotId === slotId && item.userId === me && item.state === "pending") ?? null;
  return { assignment, request };
}
/** What a person can do about their own place: say they can't serve (nothing pending), or withdraw that request. Only a leader assigns. */
export function memberActions(roster: Roster, slot: RosterSlot, me: string) {
  const { assignment, request } = myShift(roster, slot.id, me);
  if (slot.cancelledAt) return { decline: false, withdraw: null };
  return { decline: Boolean(assignment) && !request, withdraw: request };
}

export type ShiftDraft = { id?: string; title: string; roleId: string; startsAt: string; endsAt: string; needed: string; open: boolean };
export type ShiftIssue = "title" | "role" | "start" | "end" | "order" | "needed";
export const blankShift = (roleId: string, day: string): ShiftDraft => ({ title: "", roleId, startsAt: `${day}T09:00`, endsAt: `${day}T11:00`, needed: "1", open: false });
export const shiftDraft = (slot: RosterSlot, timeZone: string): ShiftDraft => ({ id: slot.id, title: slot.title, roleId: slot.roleId, startsAt: toLocalInput(slot.startsAt, timeZone), endsAt: toLocalInput(slot.endsAt, timeZone), needed: String(slot.needed), open: slot.open });
/** When a reminder sent now counts from: the next full hour, or just before a shift that starts sooner. One per person per such time. */
export function reminderDueAt(startsAt: string, now = Date.now()): string {
  return new Date(Math.min((Math.floor(now / 3_600_000) + 1) * 3_600_000, Date.parse(startsAt) - 1000)).toISOString();
}
/** Problems with a shift before it is sent (the server's own limits: a title of 1 to 120 characters, an end after the start, 1 to 500 people). */
export function shiftIssues(draft: ShiftDraft, timeZone: string): ShiftIssue[] {
  const issues: ShiftIssue[] = [];
  if (!draft.title.trim() || draft.title.trim().length > 120) issues.push("title");
  if (!draft.roleId) issues.push("role");
  const start = fromLocalInput(draft.startsAt, timeZone), end = fromLocalInput(draft.endsAt, timeZone);
  if (!start) issues.push("start");
  if (!end) issues.push("end");
  if (start && end && end <= start) issues.push("order");
  const needed = Number(draft.needed);
  if (!Number.isInteger(needed) || needed < 1 || needed > 500) issues.push("needed");
  return issues;
}
/** The `slot` action body (ISO instants), or null while the draft has issues. */
export function shiftBody(draft: ShiftDraft, timeZone: string) {
  if (shiftIssues(draft, timeZone).length) return null;
  return { action: "slot" as const, ...(draft.id ? { id: draft.id } : {}), roleId: draft.roleId, title: draft.title.trim(), startsAt: fromLocalInput(draft.startsAt, timeZone)!, endsAt: fromLocalInput(draft.endsAt, timeZone)!, needed: Number(draft.needed), open: draft.open, eventId: null };
}

const minute = (at: string | Date) => new Date(at).toISOString().slice(0, 16);
/** A shift as two saves are compared: to the minute, and its start and end as one field, so a merge never makes a shift that ends before it starts. */
export const shiftShape = (row: Partial<{ roleId: string; title: string; startsAt: string | Date; endsAt: string | Date; needed: number; open: boolean }>) => ({
  ...(row.roleId === undefined ? {} : { roleId: row.roleId }), ...(row.title === undefined ? {} : { title: row.title }), ...(row.needed === undefined ? {} : { needed: row.needed }),
  ...(row.open === undefined ? {} : { open: row.open }), ...(row.startsAt === undefined || row.endsAt === undefined ? {} : { when: `${minute(row.startsAt)}/${minute(row.endsAt)}` }),
});

/** Conflict codes the roster API sends with a 409, mapped to the screen's messages; anything else is the generic one. */
export const conflictCodes = ["full", "awaiting_replacement", "conflict"] as const;
export const conflictKey = (code: unknown) => (conflictCodes as readonly unknown[]).includes(code) ? code as (typeof conflictCodes)[number] : "conflict";
export type RosterWarning = "unavailable" | "double_booked";
