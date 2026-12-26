import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { uuidInput } from "../lib/contact-input";
import { FOLLOW_UP_PAGE_DEFAULT, FOLLOW_UP_PAGE_MAX, campaignFollowUpTeamInput, followUpAssignInput, type CampaignFollowUpCounts, followUpOpenInput, followUpPageInput, followUpTransitionInput, type FollowUpCaseState, followUpPlanInput, type FollowUpPlanned } from "../lib/follow-up-cases";
import { contacts } from "../db/schema";
import { can } from "../lib/permissions";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { ministryTimeZone } from "./ministry-time-zone";

// HC-13 server side. A follow-up case references a verified, associated CRM contact; it holds ids, a state and timestamps only. Reads
// run under the database policy (owner/admin: every case; the assigned member: their own open cases) and writes only through the
// followup_* definers, which re-check role, assignment and the legal transitions. This layer maps outcomes: every denial is one 403
// body (non-member, viewer, unassigned member, other ministry, unknown id for a counselor), and nothing here returns a count or total.
// Only existing catalogue messages are used; callers distinguish outcomes by status and details.reason.
export type FollowUpCase = { id: string; state: FollowUpCaseState; contactId: string; assigneeId: string | null; version: number;
  createdAt: Date; updatedAt: Date; stateChangedAt: Date; assignedAt: Date | null };

const denied = () => new AccessError(403, message("Errors.workspaceAccessDenied"));
const caseMissing = () => new AccessError(404, message("Errors.requestFailed"), { reason: "not_found" });
const stale = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });

function pgError(error: unknown): { code?: string; message: string } {
  let code: string | undefined, text = "";
  for (let current: unknown = error, depth = 0; current && typeof current === "object" && depth < 5; current = "cause" in current ? current.cause : undefined, depth += 1) {
    if (!code && "code" in current && typeof current.code === "string" && /^[0-9A-Z]{5}$/.test(current.code)) code = current.code;
    if ("message" in current && typeof current.message === "string") text += ` ${current.message}`;
  }
  return { code, message: text };
}
/** One answer for every denial; the database's own outcomes become the documented statuses. Anything else is re-thrown untouched. */
export function followUpError(error: unknown): never {
  if (error instanceof AccessError) throw error.status === 403 ? denied() : error;
  const { code, message: text } = pgError(error);
  if (code === "42501") throw denied();
  if (code === "P0002") throw text.includes("campaign not found") ? new AccessError(404, message("Errors.campaignNotFound"), { reason: "campaign_not_found" }) : caseMissing();
  if (code === "40001" || code === "40P01") throw stale();
  if (code === "23505" && text.includes("already asked")) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "already_asked" });
  if (code === "23514") {
    if (text.includes("assignee is not an eligible member")) throw new AccessError(400, message("Errors.theAssigneeMustBeAWorkspaceMember"), { reason: "assignee_not_eligible" });
    if (text.includes("case transition is not allowed") || text.includes("case assignment is not allowed")) throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "illegal_transition" });
    if (text.includes("follow-up consent is not in effect")) throw new AccessError(409, message("Errors.requestFailed"), { reason: "consent_not_in_effect" });
    if (text.includes("this person has no account")) throw new AccessError(409, message("Errors.requestFailed"), { reason: "no_account" });
    if (text.includes("use assignment")) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  }
  throw error;
}

const cursorKey = z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{1,6})?[+-]\d\d(:?\d\d)?$/);
const encodeCursor = (key: string, id: string) => Buffer.from(JSON.stringify([key, id])).toString("base64url");
function decodeCursor(token: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new z.ZodError([{ code: "custom", path: ["cursor"], message: "invalid cursor" }]);
  return z.tuple([cursorKey, uuidInput]).parse(JSON.parse(Buffer.from(token, "base64url").toString("utf8")));
}

type Row = { id: string; state: FollowUpCaseState; contact_id: string; assignee_id: string | null; version: number;
  created_at: Date | string; updated_at: Date | string; state_changed_at: Date | string; assigned_at: Date | string | null };
const columns = sql`id, state, contact_id, assignee_id, version, created_at, updated_at, state_changed_at, assigned_at`;
const fromRow = (row: Row): FollowUpCase => ({ id: row.id, state: row.state, contactId: row.contact_id, assigneeId: row.assignee_id, version: row.version,
  createdAt: new Date(row.created_at), updatedAt: new Date(row.updated_at), stateChangedAt: new Date(row.state_changed_at), assignedAt: row.assigned_at ? new Date(row.assigned_at) : null });
type Json = { id: string; state: FollowUpCaseState; contactId: string; assigneeId: string | null; version: number;
  createdAt: string; updatedAt: string; stateChangedAt: string; assignedAt: string | null };
const fromJson = (json: Json): FollowUpCase => ({ ...json, createdAt: new Date(json.createdAt), updatedAt: new Date(json.updatedAt), stateChangedAt: new Date(json.stateChangedAt), assignedAt: json.assignedAt ? new Date(json.assignedAt) : null });

/**
 * One bounded page, oldest first (default 50, at most 200, keyset on created time then id). Owners/admins see every case in the ministry;
 * a member sees only open cases assigned to them (the database policy decides, not this query). No total is ever returned.
 */
export async function listFollowUpCases(db: Database, userId: string, workspace: string, pageInput: { limit?: number; cursor?: string; state?: FollowUpCaseState; view?: "new" | "mine" | "done"; q?: string; campaignId?: string } = {}) {
  const page = followUpPageInput.parse(pageInput), tenant = uuidInput.parse(workspace);
  const limit = Math.min(page.limit ?? FOLLOW_UP_PAGE_DEFAULT, FOLLOW_UP_PAGE_MAX), after = page.cursor !== undefined ? decodeCursor(page.cursor) : null;
  if (page.campaignId) {
    // CW-11: campaign_id is unreadable to the app (0048), so the per-campaign page comes from an owner/admin-only definer.
    const campaign = page.campaignId;
    return withTenant(db, userId, tenant, "followup:manage", async (tx, tenantId) => {
      const result = await tx.execute(sql`select public.followup_campaign_cases(${tenantId}::uuid, ${campaign}::uuid, ${limit + 1}::integer,
        ${after ? after[0] : null}::timestamptz, ${after ? after[1] : null}::uuid, ${page.state ?? null}::text) as page`);
      const rows = (result.rows[0]?.page ?? []) as (Json & { cursorKey: string })[], items = rows.slice(0, limit), last = items.at(-1);
      return { items: items.map((item) => fromJson(Object.fromEntries(Object.entries(item).filter(([key]) => key !== "cursorKey")) as Json)), nextCursor: rows.length > limit && last ? encodeCursor(last.cursorKey, last.id) : null };
    }).catch(followUpError);
  }
  return withTenant(db, userId, tenant, "followup:work", async (tx, tenantId, _role, access) => {
    // Someone who may not open people is told nothing about their names, not even whether one matches.
    if (page.q && !can(access, "contacts:read")) return { items: [], nextCursor: null };
    const name = page.q ? `%${page.q.replace(/[\\%_]/g, "\\$&")}%` : null;
    const result = await tx.execute(sql`select ${columns}, created_at::text as cursor_key from public.followup_cases
      where tenant_id = ${tenantId}::uuid ${page.state ? sql`and state = ${page.state}` : sql``}
      ${page.view === "new" ? sql`and state in ('requested', 'awaiting_assignment')` : page.view === "done" ? sql`and state in ('connected', 'closed')`
        : page.view === "mine" ? sql`and assignee_id = ${userId} and state not in ('closed', 'withdrawn')` : sql``}
      ${name ? sql`and contact_id in (select c.id from public.contacts c where c.tenant_id = ${tenantId}::uuid and c.erased_at is null and public.search_fold(c.name) like public.search_fold(${name}))` : sql``}
      ${after ? sql`and (created_at, id) > (${after[0]}::timestamptz, ${after[1]}::uuid)` : sql``}
      order by created_at, id limit ${limit + 1}`);
    const rows = result.rows as (Row & { cursor_key: string })[], items = rows.slice(0, limit), last = items.at(-1);
    return { items: items.map(fromRow), nextCursor: rows.length > limit && last ? encodeCursor(last.cursor_key, last.id) : null };
  }).catch(followUpError);
}

/** One case. Owners/admins get 404 for an unknown id; every other caller gets the same 403 whether or not it exists. */
export async function getFollowUpCase(db: Database, userId: string, workspace: string, caseId: string) {
  const id = uuidInput.parse(caseId), tenant = uuidInput.parse(workspace);
  return withTenant(db, userId, tenant, "followup:work", async (tx, tenantId, role) => {
    const result = await tx.execute(sql`select ${columns} from public.followup_cases where tenant_id = ${tenantId}::uuid and id = ${id}::uuid`);
    const row = result.rows[0] as Row | undefined;
    if (!row) throw role === "owner" || role === "admin" ? caseMissing() : denied();
    return fromRow(row);
  }).catch(followUpError);
}

/** Owner/admin: open cases for verified associated responses whose follow-up consent is in effect. Idempotent; at most 200 per call. */
export async function openEligibleFollowUpCases(db: Database, userId: string, workspace: string, input: { limit?: number } = {}) {
  const { limit } = followUpOpenInput.parse(input), tenant = uuidInput.parse(workspace);
  return withTenant(db, userId, tenant, "followup:manage", async (tx, tenantId) => {
    const result = await tx.execute(sql`select public.open_eligible_followup_cases(${tenantId}::uuid, ${limit ?? FOLLOW_UP_PAGE_DEFAULT}::integer) as opened`);
    return { opened: Number(result.rows[0]?.opened ?? 0) };
  }).catch(followUpError);
}

/** Owner/admin: assign or reassign to an active member (owner, admin or member role), or unassign with assigneeId null. */
export async function assignFollowUpCase(db: Database, userId: string, workspace: string, caseId: string, input: unknown) {
  const id = uuidInput.parse(caseId), tenant = uuidInput.parse(workspace), data = followUpAssignInput.parse(input);
  return withTenant(db, userId, tenant, "followup:manage", async (tx, tenantId) => {
    const result = await tx.execute(sql`select public.assign_followup_case(${tenantId}::uuid, ${id}::uuid, ${data.assigneeId}::text, ${data.version}::integer) as result`);
    return fromJson(result.rows[0]?.result as Json);
  }).catch(followUpError);
}

/** Owner/admin: any legal transition. The assigned member: contact progress on their own open case only. */
export async function transitionFollowUpCase(db: Database, userId: string, workspace: string, caseId: string, input: unknown) {
  const id = uuidInput.parse(caseId), tenant = uuidInput.parse(workspace), data = followUpTransitionInput.parse(input);
  return withTenant(db, userId, tenant, "followup:work", async (tx, tenantId) => {
    const result = await tx.execute(sql`select public.transition_followup_case(${tenantId}::uuid, ${id}::uuid, ${data.to}::text, ${data.version}::integer) as result`);
    return fromJson(result.rows[0]?.result as Json);
  }).catch(followUpError);
}

/** The names of the queue's contacts, only for someone who may read contacts; anyone else gets none and sees case codes. */
export async function followUpContactNames(db: Database, userId: string, workspace: string, contactIds: string[]): Promise<Map<string, string>> {
  if (!contactIds.length) return new Map();
  return withTenant(db, userId, uuidInput.parse(workspace), "followup:work", async (tx, tenantId, _role, access) => {
    if (!can(access, "contacts:read")) return new Map<string, string>();
    const rows = await tx.select({ id: contacts.id, name: contacts.name }).from(contacts).where(and(eq(contacts.tenantId, tenantId), inArray(contacts.id, contactIds), isNull(contacts.erasedAt)));
    return new Map(rows.map((row) => [row.id, row.name]));
  }).catch(followUpError);
}

/** The ministry's time zone, so follow-up times are worded where the ministry is. */
export async function followUpTimeZone(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "followup:work", (tx, tenantId) => ministryTimeZone(tx, tenantId)).catch(followUpError);
}

/** The plans of cases the caller has just read (0352), by id. The read policy decides which of them answer. */
export async function followUpPlans(db: Database, userId: string, workspace: string, caseIds: string[]): Promise<Map<string, FollowUpPlanned>> {
  if (!caseIds.length) return new Map();
  const ids = caseIds.map((value) => uuidInput.parse(value)), tenant = uuidInput.parse(workspace);
  return withTenant(db, userId, tenant, "followup:work", async (tx, tenantId) => {
    const result = await tx.execute(sql`select id, due_on::text as due_on, next_action from public.followup_cases
      where tenant_id = ${tenantId}::uuid and id in (${sql.join(ids.map((value) => sql`${value}::uuid`), sql`, `)})`);
    return new Map((result.rows as { id: string; due_on: string | null; next_action: FollowUpPlanned["nextAction"] }[]).map((row) => [row.id, { dueOn: row.due_on, nextAction: row.next_action }]));
  }).catch(followUpError);
}

/** What happens next and by which day. Owner/admin: any open case. The assigned member: their own. */
export async function planFollowUpCase(db: Database, userId: string, workspace: string, caseId: string, input: unknown) {
  const id = uuidInput.parse(caseId), tenant = uuidInput.parse(workspace), data = followUpPlanInput.parse(input);
  return withTenant(db, userId, tenant, "followup:work", async (tx, tenantId) => {
    await tx.execute(sql`select public.followup_plan_case(${tenantId}::uuid, ${id}::uuid, ${data.dueOn}::date, ${data.nextAction}::text, ${data.version}::integer)`);
    // Saving moves the case's version: the next save from the same screen sends this one.
    const { rows } = await tx.execute<{ version: number }>(sql`select version from public.followup_cases where tenant_id = ${tenantId}::uuid and id = ${id}::uuid`);
    return { dueOn: data.dueOn, nextAction: data.nextAction, version: rows[0]!.version };
  }).catch(followUpError);
}

/** CW-11, owner/admin: how many of one campaign's cases are waiting, assigned, connected or closed. Counts only, never names or contacts. */
export async function campaignFollowUpCounts(db: Database, userId: string, workspace: string, campaignId: string): Promise<CampaignFollowUpCounts> {
  const tenant = uuidInput.parse(workspace), campaign = uuidInput.parse(campaignId);
  return withTenant(db, userId, tenant, "followup:manage", async (tx, tenantId) => {
    const result = await tx.execute(sql`select public.followup_campaign_counts(${tenantId}::uuid, ${campaign}::uuid) as counts`);
    const counts = result.rows[0]?.counts as Record<keyof CampaignFollowUpCounts, number | string>;
    return { waiting: Number(counts.waiting), assigned: Number(counts.assigned), connected: Number(counts.connected), closed: Number(counts.closed) };
  }).catch(followUpError);
}

/** CW-11, owner/admin: the user ids on a campaign's follow-up team (suggested first when assigning that campaign's cases). */
export async function campaignFollowUpTeam(db: Database, userId: string, workspace: string, campaignId: string): Promise<string[]> {
  const tenant = uuidInput.parse(workspace), campaign = uuidInput.parse(campaignId);
  return withTenant(db, userId, tenant, "followup:manage", async (tx, tenantId) => {
    const result = await tx.execute(sql`select public.followup_campaign_team(${tenantId}::uuid, ${campaign}::uuid) as team`);
    return (result.rows[0]?.team ?? []) as string[];
  }).catch(followUpError);
}

/** CW-11, owner/admin: add or remove one active owner, admin or member. Returns whether anything changed. */
export async function setCampaignFollowUpTeamMember(db: Database, userId: string, workspace: string, campaignId: string, input: unknown) {
  const tenant = uuidInput.parse(workspace), campaign = uuidInput.parse(campaignId), data = campaignFollowUpTeamInput.parse(input);
  return withTenant(db, userId, tenant, "followup:manage", async (tx, tenantId) => {
    const result = await tx.execute(sql`select public.set_followup_campaign_team_member(${tenantId}::uuid, ${campaign}::uuid, ${data.userId}::text, ${data.member}::boolean) as changed`);
    return { changed: result.rows[0]?.changed === true };
  }).catch(followUpError);
}
