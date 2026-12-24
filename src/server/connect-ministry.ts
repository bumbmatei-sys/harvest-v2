import { and, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { campaignResponseLinks, campaigns, formVersions, forms } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import { responseLinkStatuses } from "../lib/connect-data";
import { message } from "../i18n/messages";
import { AccessError, can } from "./permissions";
import { withTenant } from "./tenancy";
import { getConnectLink, linkableForm } from "./connect-links";

// M4b Connect on phones: ministry-wide lists across every campaign (QR codes and links, response metadata).
// Links read through the same member policy and permission (campaigns:read) as the per-campaign links read.
// Responses read only through read_connect_responses_ministry (0224): owner/admin, metadata only, one counts-only audit row per page.

export const MINISTRY_PAGE_DEFAULT = 50, MINISTRY_PAGE_MAX = 200;
const cursorKey = z.string().regex(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(\.\d{1,6})?[+-]\d\d(:?\d\d)?$/);
const encodeCursor = (key: string, id: string) => Buffer.from(JSON.stringify([key, id])).toString("base64url");
function decodeCursor(token: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) throw new z.ZodError([{ code: "custom", path: ["cursor"], message: "invalid cursor" }]);
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(token, "base64url").toString("utf8")); }
  catch { throw new z.ZodError([{ code: "custom", path: ["cursor"], message: "invalid cursor" }]); }
  return z.tuple([cursorKey, uuidInput]).parse(parsed);
}
const pageSize = (limit: number | undefined) => Math.min(limit ?? MINISTRY_PAGE_DEFAULT, MINISTRY_PAGE_MAX);

const linkPageInput = z.object({
  limit: z.number().int().min(1).optional(), cursor: z.string().max(200).optional(),
  status: z.enum(responseLinkStatuses).optional(), q: z.string().trim().max(80).optional(),
}).strict();
export type MinistryLinkQuery = z.input<typeof linkPageInput>;

/**
 * Every QR code and link in the ministry, newest first, across live (unarchived) campaigns. Paged on a keyset cursor
 * (created time then id); `total` counts every row matching the same filter. Visits are not counted per link: the only
 * scan counter (campaign_scan_days, synthetic intake only) is per campaign and day, so `visits` is always null.
 */
export async function listMinistryConnectLinks(db: Database, userId: string, workspace: string, query: MinistryLinkQuery = {}) {
  const page = linkPageInput.parse(query), limit = pageSize(page.limit);
  const after = page.cursor !== undefined ? decodeCursor(page.cursor) : null;
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId, role) => {
    const filters: SQL[] = [eq(campaignResponseLinks.tenantId, tenantId), isNull(campaigns.archivedAt)];
    if (page.status) filters.push(eq(campaignResponseLinks.status, page.status));
    if (page.q) {
      const pattern = `%${page.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      filters.push(or(ilike(campaignResponseLinks.label, pattern), ilike(campaignResponseLinks.publicTitle, pattern), ilike(campaigns.name, pattern))!);
    }
    const base = and(...filters);
    const keyed = after ? and(base, sql`(${campaignResponseLinks.createdAt}, ${campaignResponseLinks.id}) < (${after[0]}::timestamptz, ${after[1]}::uuid)`) : base;
    const rows = await tx.select({
      id: campaignResponseLinks.id, campaignId: campaignResponseLinks.campaignId, campaignName: campaigns.name,
      label: campaignResponseLinks.label, publicTitle: campaignResponseLinks.publicTitle, status: campaignResponseLinks.status,
      shortCode: campaignResponseLinks.shortCode, expiresAt: campaignResponseLinks.expiresAt, publishedAt: campaignResponseLinks.publishedAt,
      createdAt: campaignResponseLinks.createdAt, formVersionId: campaignResponseLinks.formVersionId, formName: forms.name, formVersion: formVersions.version,
      cursorKey: sql<string>`${campaignResponseLinks.createdAt}::text`,
    }).from(campaignResponseLinks)
      .innerJoin(campaigns, and(eq(campaigns.tenantId, campaignResponseLinks.tenantId), eq(campaigns.id, campaignResponseLinks.campaignId)))
      .leftJoin(formVersions, and(eq(formVersions.tenantId, campaignResponseLinks.tenantId), eq(formVersions.id, campaignResponseLinks.formVersionId)))
      .leftJoin(forms, and(eq(forms.tenantId, formVersions.tenantId), eq(forms.id, formVersions.formId)))
      .where(keyed).orderBy(desc(campaignResponseLinks.createdAt), desc(campaignResponseLinks.id)).limit(limit + 1);
    const [{ total }] = await tx.select({ total: count() }).from(campaignResponseLinks)
      .innerJoin(campaigns, and(eq(campaigns.tenantId, campaignResponseLinks.tenantId), eq(campaigns.id, campaignResponseLinks.campaignId))).where(base);
    const items = rows.slice(0, limit).map((row) => ({ id: row.id, campaignId: row.campaignId, campaignName: row.campaignName, label: row.label,
      publicTitle: row.publicTitle, status: row.status, shortCode: row.shortCode, expiresAt: row.expiresAt, publishedAt: row.publishedAt, createdAt: row.createdAt,
      formVersionId: row.formVersionId, formName: row.formName, formVersion: row.formVersion, visits: null as number | null }));
    const last = rows.length > limit ? rows[limit - 1] : undefined;
    const manage = can(role, "campaigns:write");
    // For the new-link form: the live campaigns and the published form versions a link can attach (as the per-campaign read offers).
    const choices = manage ? {
      campaigns: await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns)
        .where(and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt))).orderBy(desc(campaigns.createdAt), desc(campaigns.id)).limit(100),
      formVersions: await tx.select({ id: formVersions.id, version: formVersions.version, formName: forms.name, draft: sql<boolean>`${formVersions.status} = 'draft'` }).from(formVersions)
        .innerJoin(forms, and(eq(forms.tenantId, formVersions.tenantId), eq(forms.id, formVersions.formId)))
        .where(and(eq(formVersions.tenantId, tenantId), linkableForm, isNull(forms.archivedAt)))
        .orderBy(forms.name, desc(formVersions.version)).limit(100),
    } : { campaigns: [], formVersions: [] };
    return { items, total, nextCursor: last ? encodeCursor(last.cursorKey, last.id) : null, ...choices,
      permissions: { manage, publish: can(role, "connect:publish") } };
  });
}
export type MinistryConnectLink = Awaited<ReturnType<typeof listMinistryConnectLinks>>["items"][number];

/**
 * One link by its id alone, for the ministry-wide link detail. The owning campaign is looked up under the member policy, then the
 * per-campaign organizer read (campaigns:write, live campaign only) answers; an unknown or other-ministry id is the same 404.
 */
export async function getMinistryConnectLink(db: Database, userId: string, workspace: string, link: string) {
  const tenant = uuidInput.parse(workspace), linkId = uuidInput.parse(link);
  const campaignId = await withTenant(db, userId, tenant, "campaigns:write", async (tx, tenantId) => {
    const [row] = await tx.select({ campaignId: campaignResponseLinks.campaignId }).from(campaignResponseLinks)
      .where(and(eq(campaignResponseLinks.tenantId, tenantId), eq(campaignResponseLinks.id, linkId)));
    if (!row) throw new AccessError(404, message("Connect.linkNotFound"));
    return row.campaignId;
  });
  return getConnectLink(db, userId, tenant, campaignId, linkId);
}

const responsePageInput = z.object({
  limit: z.number().int().min(1).optional(), cursor: z.string().max(200).optional(), status: z.enum(["pending", "associated"]).optional(),
}).strict();
export type MinistryResponseQuery = z.input<typeof responsePageInput>;
type ResponseRow = { response_id: string; campaign_id: string; link_id: string; form_version_id: string; notice_version_id: string | null; status: string;
  submitted_at: Date | string; expires_at: Date | string | null; active_purposes: string[]; cursor_key: string; has_more: boolean };

/**
 * Ministry-wide response metadata, newest first (HC-DEC2 visibility: owner/admin only; other roles and non-members get the same 403).
 * No decrypted field is read or returned, so no contact decrypt audit row is due; the definer writes the counts-only access audit.
 * Campaign, link and form names come from the ordinary member-readable rows.
 */
export async function listMinistryConnectResponses(db: Database, userId: string, workspace: string, query: MinistryResponseQuery = {}) {
  const page = responsePageInput.parse(query), limit = pageSize(page.limit);
  const after = page.cursor !== undefined ? decodeCursor(page.cursor) : null;
  return withTenant(db, userId, uuidInput.parse(workspace), "connect:privacy", async (tx, tenantId) => {
    const result = await tx.execute(sql`select * from public.read_connect_responses_ministry(${tenantId}::uuid, ${page.status ?? null}::text, ${limit}::integer,
      ${after?.[0] ?? null}::timestamptz, ${after?.[1] ?? null}::uuid)`);
    const rows = result.rows as ResponseRow[];
    const campaignIds = [...new Set(rows.map((row) => row.campaign_id))], linkIds = [...new Set(rows.map((row) => row.link_id))];
    const versionIds = [...new Set(rows.map((row) => row.form_version_id))];
    const campaignNames = new Map(campaignIds.length ? (await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns)
      .where(and(eq(campaigns.tenantId, tenantId), inArray(campaigns.id, campaignIds)))).map((row) => [row.id, row.name]) : []);
    const linkLabels = new Map(linkIds.length ? (await tx.select({ id: campaignResponseLinks.id, label: campaignResponseLinks.label, shortCode: campaignResponseLinks.shortCode })
      .from(campaignResponseLinks).where(and(eq(campaignResponseLinks.tenantId, tenantId), inArray(campaignResponseLinks.id, linkIds)))).map((row) => [row.id, row]) : []);
    const formNames = new Map(versionIds.length ? (await tx.select({ id: formVersions.id, version: formVersions.version, name: forms.name }).from(formVersions)
      .innerJoin(forms, and(eq(forms.tenantId, formVersions.tenantId), eq(forms.id, formVersions.formId)))
      .where(and(eq(formVersions.tenantId, tenantId), inArray(formVersions.id, versionIds)))).map((row) => [row.id, row]) : []);
    const last = rows.at(-1);
    return { items: rows.map((row) => ({
      id: row.response_id, campaignId: row.campaign_id, campaignName: campaignNames.get(row.campaign_id) ?? null,
      linkId: row.link_id, linkLabel: linkLabels.get(row.link_id)?.label ?? null, linkShortCode: linkLabels.get(row.link_id)?.shortCode ?? null,
      formVersionId: row.form_version_id, formName: formNames.get(row.form_version_id)?.name ?? null, formVersion: formNames.get(row.form_version_id)?.version ?? null,
      noticeVersionId: row.notice_version_id, status: row.status as "pending" | "associated",
      submittedAt: new Date(row.submitted_at), expiresAt: row.expires_at ? new Date(row.expires_at) : null, activePurposes: row.active_purposes })),
      nextCursor: last?.has_more ? encodeCursor(last.cursor_key, last.response_id) : null };
  }).catch((error: unknown) => {
    if (error instanceof AccessError && error.status === 403) throw new AccessError(403, message("Errors.workspaceAccessDenied"));
    let current: unknown = error;
    for (let i = 0; i < 5 && current && typeof current === "object"; i++) {
      if ("code" in current && current.code === "42501") throw new AccessError(403, message("Errors.workspaceAccessDenied"));
      current = "cause" in current ? current.cause : undefined;
    }
    throw error;
  });
}
export type MinistryConnectResponse = Awaited<ReturnType<typeof listMinistryConnectResponses>>["items"][number];
