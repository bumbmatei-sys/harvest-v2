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

export { eventsEnabled } from "./events-mode";

const rsvpState = z.enum(["going", "maybe", "not_going", "waitlisted"]);
type State = z.infer<typeof rsvpState>;
type EventRecord = CalendarEvent & { timeZone: string; capacity: number | null; available: number | null; rsvp: State | null; rsvpVersion: number; canClaimSeat: boolean; reminderMinutes: number | null; location: string | null; waitlistEnabled: boolean; joinWindowMinutes?: number | null; coverFileId: string | null };
type RosterEntry = { userId: string; state: State; eligible: boolean };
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

async function operate<T>(db: Database, user: string, tenantId: string, id: string | null, action: Action, body: object = {}): Promise<EventResponse<T>> {
  if (!eventsEnabled()) throw new AccessError(404, message("Errors.communityNotFound"));
  const tenant = uuid.safeParse(tenantId), eventId = id === null ? null : uuid.safeParse(id);
  if (!tenant.success || (eventId && !eventId.success)) throw new AccessError(404, message("Errors.communityNotFound"));
  return withEventActor(db, user, tenant.data, async (tx) => {
    // Publishing a draft is the capacity event for active events. A cancelled or already published event does not add one.
    if (action === "publish" && eventId && planEnforcementEnabled()) {
      const { rows } = await tx.execute<{ status: string | null }>(sql`select public.ministry_plan_event_status(${tenant.data}::uuid, ${eventId.data}::uuid) as status`);
      if (rows[0]?.status && rows[0].status !== "published") await checkCapacity(tx, tenant.data, "activeEvents", 1);
    }
    return (await tx.execute<{ result: EventResponse<T> }>(
      sql`select public.events_operate(${tenant.data}::uuid,${eventId?.data ?? null}::uuid,${action},${JSON.stringify(body)}::jsonb) as result`)).rows[0].result;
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
export async function listEvents(db: Database, user: string, tenantId: string, raw: unknown) {
  const range = z.object({ from: datetime, to: datetime }).strict().parse(raw);
  return resultData(await operate<EventRecord[]>(db, user, tenantId, null, "list", range));
}
/** Every event from `now` on, for about five years: the list action takes at most 100 days, so consecutive windows are read in one statement. */
export async function listComingEvents(db: Database, user: string, tenantId: string, now: number) {
  const tenant = uuid.safeParse(tenantId);
  if (!eventsEnabled() || !tenant.success) throw new AccessError(404, message("Errors.communityNotFound"));
  const step = 99 * 86_400_000, at = (n: number) => new Date(now + n * step).toISOString();
  const windows = JSON.stringify(Array.from({ length: 19 }, (_, n) => ({ from: at(n), to: at(n + 1) })));
  const rows = await withEventActor(db, user, tenant.data, async (tx) => (await tx.execute<{ result: EventResponse<EventRecord[]> }>(
    sql`select public.events_operate(${tenant.data}::uuid, null::uuid, 'list', w.value) as result from jsonb_array_elements(${windows}::jsonb) with ordinality as w(value, n) order by w.n`)).rows);
  // An event that crosses a window boundary is in both windows.
  return [...new Map(rows.flatMap((row) => resultData(row.result)).map((event) => [event.id, event])).values()];
}
export async function getEvent(db: Database, user: string, tenantId: string, id: string) {
  return resultData(await operate<EventRecord>(db, user, tenantId, id, "get"));
}
export async function saveEvent(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const result = await operate<EventRecord>(db, user, tenantId, id, "save", eventSaveInput.parse(raw));
  return result.outcome === "full" ? { outcome: "full" as const } : { outcome: "ok" as const, event: resultData(result) };
}
export async function transitionEvent(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const { action, ...input } = z.object({ action: z.enum(["publish", "cancel"]), version: version.min(1) }).strict().parse(raw);
  const result = await operate<EventRecord>(db, user, tenantId, id, action, input);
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
  return resultData(await operate<{ linked: boolean }>(db, user, tenantId, id,
    linked ? "link_community" : "unlink_community", { communityId: target.data }));
}
export async function rsvpEvent(db: Database, user: string, tenantId: string, id: string, raw: unknown) {
  const input = z.object({ state: rsvpState, expectedVersion: version }).strict().parse(raw);
  const result = await operate<EventRecord>(db, user, tenantId, id, "rsvp", input);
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

async function operateCheckin<T>(db: Database, user: string, tenantId: string, id: string, action: "list" | "apply" | "pass", input: object = {}) {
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
