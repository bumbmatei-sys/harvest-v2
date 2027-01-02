import { z } from "zod";
import { and, asc, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { auditLogs, campaigns, crmTasks, users, workspaces } from "../db/schema";
import { DEFAULT_TIME_ZONE, zonedIsoDate } from "../lib/time-zone";
import { uuidInput } from "../lib/contact-input";
import { CAMPAIGN_PAGE_SIZE, placeLine } from "../lib/campaigns";
import { campaignDetailsInput, campaignIdempotencyKey, campaignInput, campaignPage } from "../lib/campaigns-input";
import { checklistItemKeys, placeIssues } from "../lib/campaign-wizard";
import { message } from "../i18n/messages";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { eventsEnabled } from "./events-mode";
import { workFingerprint } from "./jobs/primitives";

// Idempotency material stays internal, like the outbox's key/fingerprint pair.
const columns = {
  tenantId: campaigns.tenantId, id: campaigns.id, ownerUserId: campaigns.ownerUserId,
  type: campaigns.type, status: campaigns.status, name: campaigns.name,
  description: campaigns.description, mission: campaigns.mission,
  country: campaigns.country, cityRegion: campaigns.cityRegion,
  startDate: campaigns.startDate, endDate: campaigns.endDate, timeZone: campaigns.timeZone,
  structure: campaigns.structure, tools: campaigns.tools, coverFileId: campaigns.coverFileId, createdAt: campaigns.createdAt, updatedAt: campaigns.updatedAt,
};

/** The insert both the plain create and the wizard Finish use. The caller owns the transaction and the verified, locked tenant. */
export async function insertCampaign(tx: Transaction, userId: string, tenantId: string, data: unknown, key: unknown, options: { owner?: string; coverFileId?: string | null; tools?: string[] } = {}) {
  const input = campaignInput.parse(data), idempotencyKey = campaignIdempotencyKey.parse(key), owner = options.owner ?? userId, coverFileId = options.coverFileId ?? null;
  const fingerprint = workFingerprint("campaign.create", { ...input, ownerUserId: owner, ...(coverFileId ? { coverFileId } : {}) });
  const [inserted] = await tx.insert(campaigns).values({ ...input, tenantId, ownerUserId: owner, coverFileId, tools: options.tools, idempotencyKey, fingerprint })
    .onConflictDoNothing({ target: [campaigns.tenantId, campaigns.idempotencyKey] }).returning(columns);
  if (inserted) {
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "campaign.create", targetId: inserted.id });
    return inserted;
  }
  const [existing] = await tx.select({ ...columns, fingerprint: campaigns.fingerprint }).from(campaigns)
    .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.idempotencyKey, idempotencyKey)));
  if (!existing || existing.fingerprint !== fingerprint) throw new AccessError(409, message("Campaigns.idempotencyConflict"));
  const { fingerprint: _fingerprint, ...row } = existing;
  void _fingerprint;
  return row;
}

export function createCampaign(db: Database, userId: string, workspace: string, data: unknown, key: unknown) {
  campaignInput.parse(data); campaignIdempotencyKey.parse(key);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", (tx, tenantId) => insertCampaign(tx, userId, tenantId, data, key));
}

/**
 * `completed` lists the campaigns whose end date has passed (the phone Completed chip; archived ones have their own list); `ongoing` leaves those out (the phone All,
 * matching it), and with `planning` only the drafts among those; neither lists as before. Each row carries `tasks`, its live (not archived) task count. "Passed" is judged by today in the ministry's time zone.
 */
/** Projects a record can be linked to: not archived and not past their end date (the ministry's day), by name, at most 20. */
export function pickCampaigns(db: Database, userId: string, workspace: string, search: unknown) {
  const q = z.string().max(100).parse(search ?? "").trim();
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId) => {
    const [ministry] = await tx.select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
    const today = zonedIsoDate(new Date(), ministry?.timeZone ?? DEFAULT_TIME_ZONE);
    const rows = await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt),
      or(isNull(campaigns.endDate), gte(campaigns.endDate, today)), q ? ilike(campaigns.name, `%${q.replace(/[\\%_]/g, "\\$&")}%`) : undefined))
      .orderBy(asc(campaigns.name), asc(campaigns.id)).limit(20);
    return { rows };
  });
}

/** Projects whose name matches, ongoing and completed (an archived one is listed under Archived only), newest first: the global search. */
export function searchCampaignsByName(db: Database, userId: string, workspace: string, search: string, limit: number) {
  const q = z.string().trim().min(1).max(100).parse(search);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId) => ({
    rows: await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns)
      .where(and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt), ilike(campaigns.name, `%${q.replace(/[\\%_]/g, "\\$&")}%`)))
      .orderBy(desc(campaigns.createdAt), desc(campaigns.id)).limit(limit),
  }));
}

/** Every project of the ministry by name, archived ones too (a gift keeps its project's name; a picker leaves the archived out). */
export function listCampaignNames(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", (tx, tenantId) =>
    tx.select({ id: campaigns.id, name: campaigns.name, archivedAt: campaigns.archivedAt }).from(campaigns).where(eq(campaigns.tenantId, tenantId))
      .orderBy(desc(campaigns.createdAt), desc(campaigns.id)));
}

export function listCampaigns(db: Database, userId: string, workspace: string, pageInput: unknown = 1, { completed = false, ongoing = false, planning = false, archived = false }: { completed?: boolean; ongoing?: boolean; planning?: boolean; /** Only archived projects. */ archived?: boolean } = {}) {
  const page = campaignPage.parse(pageInput);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId) => {
    const [ministry] = await tx.select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
    const today = zonedIsoDate(new Date(), ministry?.timeZone ?? DEFAULT_TIME_ZONE);
    const where = archived ? and(eq(campaigns.tenantId, tenantId), isNotNull(campaigns.archivedAt)) : completed ? and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt), lt(campaigns.endDate, today))
      : and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt), ongoing ? or(isNull(campaigns.endDate), gte(campaigns.endDate, today)) : undefined,
        planning ? eq(campaigns.status, "draft") : undefined);
    const [{ total }] = await tx.select({ total: count() }).from(campaigns).where(where);
    const rows = await tx.select(columns).from(campaigns).where(where)
      .orderBy(desc(campaigns.createdAt), desc(campaigns.id)).limit(CAMPAIGN_PAGE_SIZE).offset((page - 1) * CAMPAIGN_PAGE_SIZE);
    const progressRows = rows.length ? await tx.execute<{ id: string; done: number }>(sql`
      select * from public.campaign_list_progress(${tenantId}::uuid, ${sql.param(rows.map((row) => row.id))}::uuid[], ${eventsEnabled()})
    `) : { rows: [] };
    const taskRows = rows.length ? await tx.select({
      id: crmTasks.campaignId,
      total: count(),
      done: sql<number>`count(*) filter (where ${crmTasks.status} = 'done')`.mapWith(Number),
    }).from(crmTasks)
      .where(and(eq(crmTasks.tenantId, tenantId), inArray(crmTasks.campaignId, rows.map((row) => row.id)), eq(crmTasks.isMilestone, false), isNull(crmTasks.archivedAt)))
      .groupBy(crmTasks.campaignId) : [];
    const tasksOf = new Map(taskRows.map((row) => [row.id, { total: row.total, done: row.done }]));
    const byCampaign = new Map(progressRows.rows.map(({ id, done }) => [id, { done, total: checklistItemKeys.length }]));
    return {
      campaigns: rows.flatMap((row): (typeof row & { tasks: number; progress: { done: number; total: number } | null; taskProgress: { done: number; total: number } | null })[] => {
        const progress = byCampaign.get(row.id);
        // An archive committed between the list and progress reads removes the card; the Archived list keeps them, without a checklist bar.
        const counts = tasksOf.get(row.id) ?? { total: 0, done: 0 };
        const taskProgress = counts.total > 0 ? { done: counts.done, total: counts.total } : null;
        return progress ? [{ ...row, tasks: counts.total, progress, taskProgress }] : archived ? [{ ...row, tasks: counts.total, progress: null, taskProgress }] : [];
      }),
      total, page, pageSize: CAMPAIGN_PAGE_SIZE,
    };
  });
}

/**
 * One campaign for anyone who may read campaigns here, archived ones included, so a project opened from the Archived list shows instead of a 404.
 * `archivedAt` tells the caller it is archived. Reading only: every write path keeps its own live-campaign check (wizard, cover, team, boards, budget, money).
 */
export function getCampaign(db: Database, userId: string, workspace: string, campaign: string) {
  const id = uuidInput.parse(campaign);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId) => {
    const [row] = await tx.select({ ...columns, archivedAt: campaigns.archivedAt, ownerName: users.name }).from(campaigns).innerJoin(users, eq(users.id, campaigns.ownerUserId))
      .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id)));
    if (!row) throw new AccessError(404, message("Campaigns.notFound"));
    return row;
  });
}

/**
 * Owners and admins edit a live project's name, description, dates, place and time zone. A project made with quick create has no structure either;
 * one place and dates make it a single-place project, so it can be activated. An active project keeps what activation needs.
 */
export function updateCampaignDetails(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:activate", async (tx, tenantId) => {
    const input = campaignDetailsInput.parse(raw);
    const [current] = await tx.select({ status: campaigns.status, structure: campaigns.structure, country: campaigns.country, cityRegion: campaigns.cityRegion,
      name: campaigns.name, description: campaigns.description, startDate: campaigns.startDate, endDate: campaigns.endDate, timeZone: campaigns.timeZone }).from(campaigns)
      .where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id), isNull(campaigns.archivedAt))).for("update");
    if (!current) throw new AccessError(404, message("Campaigns.notFound"));
    const { place, was, ...details } = input, line = placeLine(current.cityRegion, current.country);
    const stored = { name: current.name, description: current.description, place: line, startDate: current.startDate, endDate: current.endDate, timeZone: current.timeZone };
    if (was && (Object.keys(stored) as (keyof typeof stored)[]).some((key) => stored[key] !== was[key])) throw new AccessError(409, message("Campaigns.draftChanged"), { reason: "changed" });
    // A longer line is one already stored as city and country together; a new one has to fit the city column.
    if (place !== line && (place?.length ?? 0) > 200) throw new AccessError(400, message("Campaigns.placeTooLong"));
    const next = { ...details, structure: current.structure ?? "single" as const, ...(place === line ? { cityRegion: current.cityRegion, country: current.country } : { cityRegion: place, country: null }) };
    if (current.status === "active" && placeIssues({ ...next, country: next.country ?? place }).length) throw new AccessError(409, message("Campaigns.notReady"));
    const { rows: [done] } = await tx.execute<{ ok: boolean }>(sql`select public.campaign_details_update(${tenantId}::uuid, ${id}::uuid, ${next.name}, ${next.description},
      ${place}, ${next.startDate}::date, ${next.endDate}::date, ${next.timeZone}) as ok`);
    if (!done!.ok) throw new AccessError(404, message("Campaigns.notFound"));
    await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: "campaign.update", targetId: id });
    return { id };
  });
}
