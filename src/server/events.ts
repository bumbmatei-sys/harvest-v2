import { sql } from "drizzle-orm";
import { checkCapacity, planEnforcementEnabled } from "./plans";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { eventCalendarFile, type CalendarEvent } from "../lib/event-calendar";
import { message } from "../i18n/messages";
import { withUser } from "./tenancy";
import { AccessError } from "./permissions";
import { checkinScreenEnabled, eventsEnabled } from "./events-mode";
import { communityRoute } from "./community-route";
import { workerSettings } from "./worker-settings";
import { seriesFrequencies, type SeriesFrequency } from "../lib/event-series";
import { copyServingTimes, datesWithServing } from "./event-series-serving";

export { eventsEnabled } from "./events-mode";

const rsvpState = z.enum(["going", "maybe", "not_going", "waitlisted"]);
type State = z.infer<typeof rsvpState>;
type EventRecord = CalendarEvent & { timeZone: string; capacity: number | null; available: number | null; rsvp: State | null; rsvpVersion: number; canClaimSeat: boolean; reminderMinutes: number | null; location: string | null; waitlistEnabled: boolean; joinWindowMinutes?: number | null; coverFileId: string | null };
type RosterEntry = { userId: string; name: string | null; state: State; eligible: boolean };
type ReminderCandidate = { userId: string; eventVersion: number; rsvpVersion: number; dueAt: string };
type Action = "list" | "get" | "save" | "publish" | "cancel" | "rsvp" | "join" | "preview_join" | "roster" | "reminder_candidates" | "link_community" | "unlink_community";
type EventResponse<T> = { outcome: "ok"; data: T } | { outcome: "not_found" | "conflict" | "invalid" | "full" };
const uuid = z.uuid();
const datetime = z.iso.datetime({ offset: true });
const version = z.number().int().min(0).max(2_147_483_646);
const plainText = (value: string) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
export const eventHttpsLink = z.url({ protocol: /^https$/ }).max(2048).refine((value) => {
  const parsed = new URL(value);
  return !parsed.username && !parsed.password && !/[\s\\]/.test(value);
});
export const eventSaveInput = z.object({
  version, title: z.string().trim().min(1).max(120).refine(plainText),
  description: z.string().max(4000).refine(plainText).default(""),
  location: z.string().trim().min(1).max(240).refine((value) => !/[\x00-\x1f\x7f]/.test(value)).nullable().optional(),
  waitlistEnabled: z.boolean().optional(),
  timeZone: z.string().max(100).refine((value) => {
    if (!/^(?:UTC|[A-Za-z][A-Za-z0-9_+.\-]*(?:\/[A-Za-z0-9_+.\-]+)+)$/.test(value)) return false;
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
  }),
  startsAt: datetime, endsAt: datetime, capacity: z.number().int().positive().max(2_147_483_647).nullable().default(null),
  reminderMinutes: z.number().int().min(1).max(10_080).nullable().default(null),
  joinUrl: eventHttpsLink.nullable().default(null),
  joinWindowMinutes: z.number().int().min(0).max(1440).optional(),
}).strict().refine((v) => new Date(v.endsAt) > new Date(v.startsAt));

async function operate<T>(db: Database, user: string, tenantId: string, id: string | null, action: Action, body: object = {}, after?: (tx: Transaction) => Promise<void>): Promise<EventResponse<T>> {
  if (!eventsEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  const tenant = uuid.safeParse(tenantId), eventId = id === null ? null : uuid.safeParse(id);
  if (!tenant.success || (eventId && !eventId.success)) throw new AccessError(404, message("Errors.communityNotFound"));
  return withEventActor(db, user, tenant.data, async (tx) => {
    // Publishing a draft is the capacity event for active events. A cancelled or already published event does not add one.
    if (action === "publish" && eventId && planEnforcementEnabled()) {
      const { rows } = await tx.execute<{ status: string | null }>(sql`select public.ministry_plan_event_status(${tenant.data}::uuid, ${eventId.data}::uuid) as status`);
      if (rows[0]?.status && rows[0].status !== "published") await checkCapacity(tx, tenant.data, "activeEvents", 1);
    }
    const { result } = (await tx.execute<{ result: EventResponse<T> }>(
      sql`select public.events_operate(${tenant.data}::uuid,${eventId?.data ?? null}::uuid,${action},${JSON.stringify(body)}::jsonb) as result`)).rows[0];
    if (result.outcome === "ok") await after?.(tx);
    return result;
  });
}

/** Events also serve community attendees without ministry membership. Resolve feature grants only in a verified ministry membership. */
export function withEventActor<T>(db: Database, user: string, tenant: string, run: (tx: Transaction) => Promise<T>) {
  return withUser(db, user, async (tx) => {
    await tx.execute(sql`
      select set_config('app.tenant_id', coalesce((
        select tenant_id::text from public.workspace_members
        where tenant_id = ${tenant}::uuid and user_id = ${user}
      ), ''), true)
    `);
    return run(tx);
  });
}

function resultData<T>(result: EventResponse<T>): T {
  if (result.outcome === "ok") return result.data;
  if (result.outcome === "not_found") throw new AccessError(404, message("Errors.communityNotFound"));
  throw new AccessError(result.outcome === "invalid" ? 400 : 409, message("Errors.thisRecordChangedReloadAndTryAgain"));
}
/** The list action answers one page of this many at a time. */
const listPage = 100;
/** A window's first page, and every page after it, so that no event is left out. Bounded far above any real ministry. */
async function restOfWindow(tx: Transaction, tenant: string, window: { from: string; to: string }, first: EventRecord[]) {
  const all = [...first];
  for (let page = first, read = 1; page.length === listPage && read < 50; read++) {
    const last = page[page.length - 1]!, input = JSON.stringify({ ...window, after: last.id, afterStartsAt: last.startsAt });
    page = resultData((await tx.execute<{ result: EventResponse<EventRecord[]> }>(sql`select public.events_operate(${tenant}::uuid, null::uuid, 'list', ${input}::jsonb) as result`)).rows[0].result);
    all.push(...page);
  }
  return all;
}
/** Every event of each date window (each at most 99 days), all windows read in one actor's transaction. */
export async function listEventsByWindow(db: Database, user: string, tenantId: string, windows: { from: string; to: string }[]) {
  const tenant = uuid.safeParse(tenantId);
  if (!eventsEnabled() || !tenant.success) throw new AccessError(404, message("Errors.communityNotFound"));
  return readWindows(db, user, tenant.data, windows);
}
async function readWindows(db: Database, user: string, tenant: string, windows: { from: string; to: string }[]) {
  return withEventActor(db, user, tenant, async (tx) => {
    const rows = (await tx.execute<{ result: EventResponse<EventRecord[]> }>(
      sql`select public.events_operate(${tenant}::uuid, null::uuid, 'list', w.value) as result from jsonb_array_elements(${JSON.stringify(windows)}::jsonb) with ordinality as w(value, n) order by w.n`)).rows;
    const found: EventRecord[][] = [];
    for (const [index, row] of rows.entries()) found.push(await restOfWindow(tx, tenant, windows[index]!, resultData(row.result)));
    return found;
  });
}
/** Several date windows together, each event once: one that crosses a window boundary is in both. */
async function listWindows(db: Database, user: string, tenant: string, windows: { from: string; to: string }[]) {
  const events = new Map<string, EventRecord>();
  for (const event of (await readWindows(db, user, tenant, windows)).flat()) events.set(event.id, event);
  return [...events.values()];
}
export async function listEvents(db: Database, user: string, tenantId: string, raw: unknown) {
  const range = z.object({ from: datetime, to: datetime }).strict().parse(raw);
  const first = resultData(await operate<EventRecord[]>(db, user, tenantId, null, "list", range));
  return first.length < listPage ? first : withEventActor(db, user, uuid.parse(tenantId), (tx) => restOfWindow(tx, uuid.parse(tenantId), range, first));
}
/** The first published event still to end within 99 days, or none. Reads a few days first and further only while nothing is there, so that a full calendar is not read to show one. */
export async function nextPublishedEvent(db: Database, user: string, tenantId: string, now: number) {
  for (const days of [3, 21, 99]) {
    // A window holds every event that starts before its end, so its first published one is the first of all 99 days.
    const list = await listEvents(db, user, tenantId, { from: new Date(now).toISOString(), to: new Date(now + days * 86_400_000).toISOString() });
    const found = list.find((event) => event.status === "published");
    if (found) return found;
  }
  return null;
}
/** Events of any date whose title matches, for the global search: only those this person may open, `community` saying where (`events_search`). */
export async function searchEvents(db: Database, user: string, tenantId: string, q: string) {
  if (!eventsEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  return withEventActor(db, user, uuid.parse(tenantId), async (tx) =>
    (await tx.execute<{ result: { id: string; title: string; community: string | null }[] }>(sql`select public.events_search(${tenantId}::uuid, ${q}) as result`)).rows[0].result);
}

/** Every event from `from` for `days`, read in windows of 99 days (the list action's limit), each event once. */
export async function listEventsBetween(db: Database, user: string, tenantId: string, from: Date, days: number) {
  const step = 99 * 86_400_000, at = (n: number) => new Date(from.getTime() + n * step).toISOString();
  return listWindows(db, user, uuid.parse(tenantId), Array.from({ length: Math.ceil(days / 99) }, (_, n) => ({ from: at(n), to: at(n + 1) })));
}

/** Every event from `now` on, for about five years: the list action takes at most 100 days, so consecutive windows are read in one statement. */
export async function listComingEvents(db: Database, user: string, tenantId: string, now: number) {
  const tenant = uuid.safeParse(tenantId);
  if (!eventsEnabled() || !tenant.success) throw new AccessError(404, message("Errors.communityNotFound"));
  const step = 99 * 86_400_000, at = (n: number) => new Date(now + n * step).toISOString();
  return listWindows(db, user, tenant.data, Array.from({ length: 19 }, (_, n) => ({ from: at(n), to: at(n + 1) })));
}
export async function getEvent(db: Database, user: string, tenantId: string, id: string) {
  return resultData(await operate<EventRecord>(db, user, tenantId, id, "get"));
}
export async function saveEvent(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const result = await operate<EventRecord>(db, user, tenantId, id, "save", eventSaveInput.parse(raw));
  return result.outcome === "full" ? { outcome: "full" as const } : { outcome: "ok" as const, event: resultData(result) };
}
/** What the ministry writes to guests when it cancels: shown on the event's pages to the people who answered. Nothing is sent. */
const cancelNote = z.string().trim().max(500).optional();
/** Runs in the cancelling transaction: the event is never left cancelled without the words that were written for it. */
const tellGuests = (tenantId: string, ids: string[], note: string | undefined) => !note || !ids.length ? undefined : async (tx: Transaction) => {
  await tx.execute(sql`select public.event_cancel_message(${tenantId}::uuid, array[${sql.join(ids.map((one) => sql`${one}`), sql`, `)}]::uuid[], ${note})`);
};
export async function transitionEvent(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const { action, message: note, ...input } = z.object({ action: z.enum(["publish", "cancel"]), version: version.min(1), message: cancelNote }).strict().parse(raw);
  const result = await operate<EventRecord>(db, user, tenantId, id, action, input, action === "cancel" ? tellGuests(tenantId, [id], note) : undefined);
  // The database refuses to publish an event that has ended with the same answer as a version conflict: say which one it was.
  if (result.outcome === "conflict" && action === "publish") {
    const now = await operate<EventRecord>(db, user, tenantId, id, "get");
    if (now.outcome === "ok" && now.data.status === "draft" && now.data.version === input.version && new Date(now.data.endsAt).getTime() <= Date.now()) {
      throw new AccessError(400, message("Errors.eventAlreadyEnded"));
    }
  }
  return resultData(result);
}
export async function setEventPlacement(db: Database, user: string, tenantId: string, id: string, communityId: string, linked: boolean) {
  const target = uuid.safeParse(communityId);
  if (!target.success) throw new AccessError(404, message("Errors.communityNotFound"));
  const result = resultData(await operate<{ linked: boolean }>(db, user, tenantId, id,
    linked ? "link_community" : "unlink_community", { communityId: target.data }));
  await shareWithSeries(db, user, tenantId, id, "communities");
  return result;
}
/**
 * The communities an event is shown in. Read by the same people who may change it: like every event call it runs with the ministry named, or a helper's
 * grant cannot be read and they are taken for a stranger.
 */
export async function eventCommunityIds(db: Database, user: string, tenantId: string, eventId: string) {
  const tenant = uuid.parse(tenantId);
  return withEventActor(db, user, tenant, async (tx) => resultData((await tx.execute<{ result: EventResponse<string[]> }>(
    sql`select public.event_community_ids(${tenant}::uuid, ${uuid.parse(eventId)}::uuid) result`)).rows[0].result));
}
// `until` null means the repeat has no end. Left out of a change, the end date stays as it is.
const until = z.iso.date().nullable();
const scope = z.enum(["following", "all"]);
export const eventRepeatInput = z.object({ frequency: z.enum(seriesFrequencies), until: until.default(null), version: version.min(1) }).strict();
export const eventSeriesSaveInput = eventSaveInput.safeExtend({ scope, until: until.optional(), preview: z.boolean().optional() });
const eventSeriesAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), version: version.min(1) }).strict(),
  // "one" only asks who answered that date: a single date is cancelled as any event is.
  z.object({ action: z.literal("cancel"), version: version.min(1), scope: z.enum(["one", "following", "all"]), preview: z.boolean().optional(), message: cancelNote }).strict(),
  z.object({ action: z.literal("extend") }).strict(),
  z.object({ action: z.literal("rsvp"), state: z.enum(["going", "maybe", "not_going"]) }).strict(),
]);

type SeriesAction = "info" | "create" | "extend" | "extend_all" | "update" | "cancel" | "publish" | "share" | "rsvp_all";
export type SeriesInfo = { id: string; frequency: SeriesFrequency; until: string | null;
  dates: { id: string; startsAt: string; timeZone: string; status: "draft" | "published" | "cancelled"; changed: boolean; going: number }[] };
/** What a change to several dates would do, before it is made: ids that change, ids that are cancelled, how many are left alone and how many have answers or people serving. */
export type SeriesImpact = { changes: string[]; cancels: string[]; keeps: number; answered: number; serving: number;
  /** People who answered the dates being cancelled. */
  people?: number;
  /** The dates that move to another day, shown before they are saved. */
  moves: { id: string; from: string; to: string; timeZone: string }[] };
type SeriesChange = { event: EventRecord; created: string[]; changed?: number };

async function operateSeries<T>(db: Database, user: string, tenantId: string, id: string | null, action: SeriesAction, body: object = {},
  after?: (tx: Transaction) => Promise<void>): Promise<EventResponse<T>> {
  if (!eventsEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  const tenant = uuid.safeParse(tenantId), event = id === null ? null : uuid.safeParse(id);
  if (!tenant.success || (event && !event.success)) throw new AccessError(404, message("Errors.communityNotFound"));
  return withEventActor(db, user, tenant.data, async (tx) => {
    // A series is one active event, so only publishing its first date adds one.
    if (action === "publish" && event && planEnforcementEnabled()) {
      const { rows } = await tx.execute<{ status: string | null }>(sql`select public.ministry_plan_event_status(${tenant.data}::uuid, ${event.data}::uuid) as status`);
      if (rows[0]?.status && rows[0].status !== "published") await checkCapacity(tx, tenant.data, "activeEvents", 1);
    }
    const { result } = (await tx.execute<{ result: EventResponse<T> }>(
      sql`select public.events_series_operate(${tenant.data}::uuid,${event?.data ?? null}::uuid,${action},${JSON.stringify(body)}::jsonb) as result`)).rows[0];
    if (result.outcome === "ok") await after?.(tx);
    return result;
  });
}

/** How the event repeats and its dates still to come; `series` is null for a single event. Event managers only. */
export async function eventSeries(db: Database, user: string, tenantId: string, id: string) {
  return { series: resultData(await operateSeries<SeriesInfo | null>(db, user, tenantId, id, "info")) };
}
/** Makes a single event repeat. Its answers, pictures and serving times stay on the first date. */
export async function repeatEvent(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const change = resultData(await operateSeries<SeriesChange>(db, user, tenantId, id, "create", eventRepeatInput.parse(raw)));
  await copyServingTimes(db, user, tenantId, change.created);
  return change;
}
async function preview(db: Database, user: string, tenantId: string, id: string, action: "update" | "cancel", body: object) {
  const impact = resultData(await operateSeries<Omit<SeriesImpact, "serving">>(db, user, tenantId, id, action, { ...body, preview: true }));
  return { outcome: "preview" as const, impact: { ...impact, serving: await datesWithServing(db, user, tenantId, [...impact.changes, ...impact.cancels]) } };
}
/** Carries one date's changes to the following or all dates that have not ended. With `preview` nothing is written. */
export async function saveEventSeries(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const { preview: asking, ...input } = eventSeriesSaveInput.parse(raw);
  if (asking) return preview(db, user, tenantId, id, "update", input);
  const result = await operateSeries<SeriesChange>(db, user, tenantId, id, "update", input);
  if (result.outcome === "full") return { outcome: "full" as const };
  const change = resultData(result);
  await copyServingTimes(db, user, tenantId, change.created);
  return { outcome: "ok" as const, ...change };
}
export async function transitionEventSeries(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const input = eventSeriesAction.parse(raw);
  if (input.action === "cancel" && input.preview) return preview(db, user, tenantId, id, "cancel", { version: input.version, scope: input.scope });
  if (input.action === "rsvp") return resultData(await operateSeries<{ answered: number; full: number }>(db, user, tenantId, id, "rsvp_all", { state: input.state }));
  if (input.action === "extend") {
    const made = resultData(await operateSeries<{ created: string[] }>(db, user, tenantId, id, "extend"));
    await copyServingTimes(db, user, tenantId, made.created);
    return made;
  }
  if (input.action === "cancel") {
    const note = input.message, action = "cancel", body = { version: input.version, scope: input.scope };
    // Which dates go is asked first, so the message lands on exactly those.
    const going = note ? (await preview(db, user, tenantId, id, "cancel", body)).impact.cancels : [];
    return resultData(await operateSeries<SeriesChange>(db, user, tenantId, id, action, body, tellGuests(tenantId, going, note)));
  }
  const { action, ...body } = input;
  return resultData(await operateSeries<SeriesChange>(db, user, tenantId, id, action, body));
}
/** Makes the dates that have come due for every repeating event of the ministry. Run when a manager opens the events list; nothing is scheduled. */
export async function extendAllSeries(db: Database, user: string, tenantId: string) {
  if (!eventsEnabled()) return;
  const made = resultData(await operateSeries<{ created: string[] }>(db, user, tenantId, null, "extend_all"));
  await copyServingTimes(db, user, tenantId, made.created);
}
/** The public page listing and the community placements are set for a series, not for one of its dates. Does nothing for a single event. */
export async function shareWithSeries(db: Database, user: string, tenantId: string, id: string, what: "listing" | "communities") {
  const result = await operateSeries<unknown>(db, user, tenantId, id, "share", { what });
  if (result.outcome !== "not_found") resultData(result);
}

export async function rsvpEvent(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const input = z.object({ state: rsvpState, expectedVersion: version }).strict().parse(raw);
  const result = await operate<EventRecord>(db, user, tenantId, id, "rsvp", input);
  // A cancelled event takes no answers: said as that, not as something that does not exist.
  if (result.outcome === "not_found" && (await getEvent(db, user, tenantId, id).catch(() => null))?.status === "cancelled") {
    throw new AccessError(409, message("Errors.eventCancelled"));
  }
  return result.outcome === "full" ? { outcome: "full" as const } : { outcome: "ok" as const, event: resultData(result) };
}
export async function eventJoinLink(db: Database, user: string, tenantId: string, id: string, preview = false) {
  return resultData(await operate<{ url: string }>(db, user, tenantId, id, preview ? "preview_join" : "join"));
}
export async function eventRoster(db: Database, user: string, tenantId: string, id: string, after: string | null) {
  return resultData(await operate<RosterEntry[]>(db, user, tenantId, id, "roster", { after: z.string().min(1).max(255).nullable().parse(after) }));
}
/** Recipient metadata only. Delivery and deduplication are a separate job. */
export async function eventReminderCandidates(db: Database, user: string, tenantId: string, id: string, after: string | null) {
  const cursor = z.string().min(1).max(255).nullable().parse(after);
  return resultData(await operate<ReminderCandidate[]>(db, user, tenantId, id, "reminder_candidates", { after: cursor }));
}
export async function downloadEvent(db: Database, user: string, tenantId: string, id: string) {
  const event = await getEvent(db, user, tenantId, id);
  if (event.status === "draft") throw new AccessError(404, message("Errors.communityNotFound"));
  return new Response(eventCalendarFile(event, uuid.parse(tenantId)), { headers: {
    "Content-Type": "text/calendar; charset=utf-8",
    "Content-Disposition": `attachment; filename="event-${event.id}.ics"`,
    "Cache-Control": "private, no-store",
  } });
}

export function eventsRoute<P>(run: Parameters<typeof communityRoute<P>>[0], options: { write: boolean; maxJsonBytes?: number }) {
  const route = communityRoute(run, options);
  return (request: Request, context: { params: Promise<P> }) =>
    eventsEnabled() ? route(request, context) : Promise.resolve(new Response(null, { status: 404 }));
}

export type CheckInRecord = {
  userId: string;
  name: string;
  rsvp: State;
  checkedIn: boolean;
  checkedInAt: string | null;
  method: "tap" | "qr" | null;
  version: number;
};

type CheckInPage = { items: CheckInRecord[]; counts: { checkedIn: number; going: number }; nextCursor: string | null };
type CheckInPass = { token: string; expiresAt: string };
type CheckInResult = { status: "applied" | "replayed"; record: CheckInRecord };
type CheckInConflict = {
  status: "conflict";
  current: CheckInRecord;
  attempted: { action: "check_in" | "undo"; occurredAt: string };
};
type CheckInError = "pass_invalid" | "pass_expired" | "not_signed_up" | "event_not_open" | "action_id_reused";
type CheckInWriteResponse = { outcome: "ok"; data: CheckInResult } | { outcome: "conflict"; data: CheckInConflict }
  | { outcome: CheckInError | "not_found" | "invalid" } | { outcome: "limited"; retryAfter: number };

const checkinAction = z.object({
  clientActionId: uuid,
  action: z.enum(["check_in", "undo"]),
  userId: uuid.optional(),
  passToken: z.string().optional(),
  baseVersion: version,
  occurredAt: datetime,
}).strict().refine((value) => (value.userId === undefined) !== (value.passToken === undefined));

function eventCheckinsEnabled() {
  const env = workerSettings.getStore()?.features ?? process.env;
  return eventsEnabled() && checkinScreenEnabled(env);
}

async function operateCheckin<T>(db: Database, user: string, tenantId: string, id: string, action: "list" | "apply" | "pass" | "going", input: object = {}) {
  const tenant = uuid.safeParse(tenantId), event = uuid.safeParse(id);
  if (!eventCheckinsEnabled() || !tenant.success || !event.success) {
    throw new AccessError(404, message("Errors.communityNotFound"));
  }
  // Check-in shares events_is_manager with the roster (0219), so it resolves feature grants the same way.
  return withEventActor(db, user, tenant.data, async (tx) => (await tx.execute<{ result: T }>(
    sql`select public.event_checkin_operate(${tenant.data}::uuid, ${event.data}::uuid, ${action}, ${JSON.stringify(input)}::jsonb) as result`,
  )).rows[0].result);
}

export async function listEventCheckins(db: Database, user: string, tenantId: string, id: string, after: string | null, q: string | null) {
  const input = {
    after: uuid.nullable().parse(after || null),
    q: z.string().trim().max(255).refine(plainText).nullable().parse(q),
  };
  return resultData(await operateCheckin<EventResponse<CheckInPage>>(db, user, tenantId, id, "list", input));
}

/** Someone who did not say they were coming is at the door: they are marked as going, then checked in as anyone else. */
export async function markEventGoing(db: Database, user: string, tenantId: string, id: string, body: unknown) {
  const input = z.object({ userId: uuid }).strict().parse(body);
  const result = await operateCheckin<EventResponse<{ record: unknown }> | { outcome: "event_not_open" }>(db, user, tenantId, id, "going", input);
  if (result.outcome === "event_not_open") return Response.json({ error: result.outcome }, { status: 422 });
  return resultData(result);
}

export async function getEventCheckinPass(db: Database, user: string, tenantId: string, id: string) {
  return resultData(await operateCheckin<EventResponse<CheckInPass>>(db, user, tenantId, id, "pass"));
}

export async function applyEventCheckin(db: Database, user: string, tenantId: string, id: string, body: unknown) {
  const input = checkinAction.safeParse(body);
  // PostgreSQL JSON rejects NUL and unpaired surrogates. Send an invalid
  // token so the database still applies the rate limit and replay check first.
  if (input.success && input.data.passToken !== undefined) {
    const token = input.data.passToken;
    if (token.includes("\0") || !token.isWellFormed()) input.data.passToken = "invalid pass";
  }
  const result = await operateCheckin<CheckInWriteResponse>(db, user, tenantId, id, "apply", input.success ? input.data : {});
  switch (result.outcome) {
    case "ok": return result.data;
    case "conflict": return Response.json(result.data, { status: 409 });
    case "not_found": throw new AccessError(404, message("Errors.communityNotFound"));
    case "invalid": throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
    case "limited": return Response.json({ error: message("Errors.communityWriteLimited") }, {
      status: 429, headers: { "Retry-After": String(result.retryAfter) },
    });
    default: return Response.json({ error: result.outcome }, { status: 422 });
  }
}

export function eventCheckinsRoute<P>(run: Parameters<typeof eventsRoute<P>>[0], options: { write: boolean; maxJsonBytes?: number }) {
  const route = eventsRoute(run, options);
  return async (request: Request, context: { params: Promise<P> }) => {
    const response = eventCheckinsEnabled()
      ? await route(request, context)
      : Response.json({ error: message("Errors.communityNotFound") }, { status: 404 });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
}
