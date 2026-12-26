import { and, asc, eq, ilike, inArray, isNull, notInArray, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, blogPosts, campaignLinks, campaigns, catalogItems, contacts, docs, files, forms } from "../db/schema";
import { eventsEnabled } from "./events";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { parseRoleToken } from "../lib/access-areas";
import { blogEnabled } from "./blog-mode";
import { docsEnabled } from "./docs-access";
import { AccessError, can } from "./permissions";
import { withTenant } from "./tenancy";

export const linkKinds = ["course", "file", "doc", "article", "form", "person"] as const;
export type CampaignLinkKind = typeof linkKinds[number];
export type CampaignLinkRow = { id: string; kind: CampaignLinkKind; targetId: string; label: string; /** A file deleted in Files: the record keeps its line, without the name. */ deleted?: true; /** A person marked as a partner of the project. */ partner?: true };
export type CampaignLinkTarget = { id: string; label: string };

type Source = {
  table: PgTable & { tenantId: PgColumn; id: PgColumn }; label: PgColumn;
  column: "courseId" | "fileId" | "docId" | "articleId" | "formId" | "contactId";
  /** The module's own read rule for this person; its row policies apply on top, inside the same transaction. */
  allowed: (access: string) => boolean;
  /** Records the module no longer offers (deleted, erased, archived, not ready). */
  live?: () => SQL | undefined;
  /** Records whose line stays on a project; `live` when absent. A file deleted in Files keeps its line. */
  kept?: () => SQL | undefined;
};

// Files follow listFiles: a collaborator or guest needs Files access; social uploads and unfinished uploads are never offered.
const fileReader = (access: string) => {
  const { role } = parseRoleToken(access);
  return can(access, "workspace:read") && (!["collaborator", "guest", "campaign_guest"].includes(role) || can(access, "office:files"));
};

const sources: Record<CampaignLinkKind, Source> = {
  course: { table: catalogItems, label: catalogItems.title, column: "courseId", allowed: (access) => can(access, "catalog:read") },
  file: { table: files, label: files.name, column: "fileId", allowed: fileReader, live: () => and(eq(files.status, "ready"), eq(files.socialUpload, false)),
    kept: () => and(inArray(files.status, ["ready", "deleted"]), eq(files.socialUpload, false)) },
  doc: { table: docs, label: docs.title, column: "docId", allowed: (access) => docsEnabled() && can(access, "docs:read"), live: () => isNull(docs.deletedAt) },
  article: { table: blogPosts, label: blogPosts.title, column: "articleId", allowed: (access) => blogEnabled() && can(access, "blog:manage") },
  form: { table: forms, label: forms.name, column: "formId", allowed: (access) => can(access, "crm:forms_manage"), live: () => isNull(forms.archivedAt) },
  person: { table: contacts, label: contacts.name, column: "contactId", allowed: (access) => can(access, "contacts:read"), live: () => isNull(contacts.erasedAt) },
};

const changeInput = z.strictObject({ kind: z.enum(linkKinds), targetId: z.uuid(), linked: z.boolean(), partner: z.boolean().optional() })
  .refine((value) => value.partner === undefined || (value.kind === "person" && value.linked), { path: ["partner"] });
const searchInput = z.strictObject({ kind: z.enum(linkKinds), q: z.string().trim().max(80).default("") });
const missing = () => new AccessError(404, message("Campaigns.notFound"));
const like = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

async function checkCampaign(tx: Transaction, tenantId: string, id: string) {
  const [row] = await tx.select({ id: campaigns.id }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, id), isNull(campaigns.archivedAt)));
  if (!row) throw missing();
}

/** Names of the targets this person may see, by id. A kind they may not read returns nothing. */
async function visible(tx: Transaction, tenantId: string, access: string, kind: CampaignLinkKind, ids: string[]) {
  const source = sources[kind];
  if (!ids.length || !source.allowed(access)) return new Map<string, { label: string; deleted: boolean }>();
  const rows = await tx.select({ id: source.table.id, label: source.label, deleted: kind === "file" ? sql<boolean>`${files.status} = 'deleted'` : sql<boolean>`false` })
    .from(source.table as PgTable).where(and(eq(source.table.tenantId, tenantId), inArray(source.table.id, ids), (source.kept ?? source.live)?.()));
  return new Map(rows.map((row) => [row.id as string, { label: row.deleted ? "" : row.label as string, deleted: row.deleted }]));
}

async function linksOf(tx: Transaction, tenantId: string, access: string, campaignId: string): Promise<{ links: CampaignLinkRow[]; kinds: CampaignLinkKind[] }> {
  const rows = await tx.select().from(campaignLinks).where(and(eq(campaignLinks.tenantId, tenantId), eq(campaignLinks.campaignId, campaignId)))
    .orderBy(asc(campaignLinks.createdAt), asc(campaignLinks.id)).limit(500);
  const links: CampaignLinkRow[] = [];
  for (const kind of linkKinds) {
    const own = rows.flatMap((row) => { const targetId = row[sources[kind].column]; return targetId ? [{ id: row.id, targetId, partner: row.partner }] : []; });
    const names = await visible(tx, tenantId, access, kind, own.map((row) => row.targetId));
    // A link whose target the person may not see is left out whole, so not even its existence or count shows.
    for (const row of own) if (names.has(row.targetId)) links.push({ id: row.id, kind, targetId: row.targetId, label: names.get(row.targetId)!.label, ...(names.get(row.targetId)!.deleted ? { deleted: true as const } : {}), ...(row.partner ? { partner: true as const } : {}) });
  }
  return { links, kinds: linkKinds.filter((kind) => sources[kind].allowed(access)) };
}

/** The project's linked files this person may see, inside the caller's authorized transaction. */
export async function projectFilesOf(tx: Transaction, tenantId: string, access: string, campaignId: string) {
  return (await linksOf(tx, tenantId, access, campaignId)).links.filter((link) => link.kind === "file").map((link) => ({ id: link.targetId, name: link.label, ...(link.deleted ? { deleted: true as const } : {}) }));
}

export function listCampaignLinks(db: Database, userId: string, workspace: string, campaign: string) {
  const id = uuidInput.parse(campaign);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId, _role, access) => {
    await checkCampaign(tx, tenantId, id);
    return { ...await linksOf(tx, tenantId, access, id), manage: can(access, "campaigns:write") };
  });
}

/** What can still be added: up to 20 records of one kind, by name, that the person may see and that are not on the project yet. */
export function campaignLinkCandidates(db: Database, userId: string, workspace: string, campaign: string, raw: unknown): Promise<CampaignLinkTarget[]> {
  const id = uuidInput.parse(campaign), { kind, q } = searchInput.parse(raw), source = sources[kind];
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId, _role, access) => {
    if (!source.allowed(access)) throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
    await checkCampaign(tx, tenantId, id);
    const linked = (await tx.select().from(campaignLinks).where(and(eq(campaignLinks.tenantId, tenantId), eq(campaignLinks.campaignId, id))))
      .flatMap((row) => row[source.column] ?? []);
    const rows = await tx.select({ id: source.table.id, label: source.label }).from(source.table as PgTable)
      .where(and(eq(source.table.tenantId, tenantId), source.live?.(), q ? ilike(source.label, like(q)) : undefined, linked.length ? notInArray(source.table.id, linked) : undefined))
      .orderBy(asc(source.label), asc(source.table.id)).limit(20);
    return rows.map((row) => ({ id: row.id as string, label: row.label as string }));
  });
}

/** Adds an existing record to the project or removes the link. The record itself is never changed or deleted. Audited when something changed. */
export function changeCampaignLink(db: Database, userId: string, workspace: string, campaign: string, raw: unknown) {
  const id = uuidInput.parse(campaign), { kind, targetId, linked, partner } = changeInput.parse(raw), source = sources[kind];
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId, _role, access) => {
    if (!source.allowed(access)) throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
    await checkCampaign(tx, tenantId, id);
    // Linking and unlinking both need the record to be one this person may see: a hidden record cannot be probed by its id.
    const target = (await visible(tx, tenantId, access, kind, [targetId])).get(targetId);
    // A deleted file's line can be taken off the project, never added.
    if (!target || (linked && target.deleted)) throw missing();
    // Marking or unmarking a partner replaces the link: links are only ever added and removed.
    if (partner !== undefined) await tx.delete(campaignLinks).where(and(eq(campaignLinks.tenantId, tenantId), eq(campaignLinks.campaignId, id), eq(campaignLinks[source.column], targetId)));
    const changed = linked
      ? await tx.insert(campaignLinks).values({ tenantId, campaignId: id, [source.column]: targetId, createdBy: userId, ...(partner ? { partner } : {}) }).onConflictDoNothing().returning({ id: campaignLinks.id })
      : await tx.delete(campaignLinks).where(and(eq(campaignLinks.tenantId, tenantId), eq(campaignLinks.campaignId, id), eq(campaignLinks[source.column], targetId))).returning({ id: campaignLinks.id });
    if (changed.length) await tx.insert(auditLogs).values({ tenantId, actorId: userId, action: linked ? "campaign.link.add" : "campaign.link.remove", targetId: id, metadata: { kind, targetId, ...(partner === undefined ? {} : { partner: String(partner) }) } });
    return { ...await linksOf(tx, tenantId, access, id), manage: true };
  });
}

// The same links read from the other side (a person, a form, a course, a document, an article): the projects it is linked to. Needs both sides, like
// linking does: reading projects and reading that record.
async function recordCheck(tx: Transaction, tenantId: string, access: string, kind: CampaignLinkKind, id: string) {
  if (!sources[kind].allowed(access)) throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
  if (!(await visible(tx, tenantId, access, kind, [id])).has(id)) throw missing();
}

const kindInput = z.enum(linkKinds);

/** Only for people who may read projects; everyone else gets a 403 and the screen shows no card. */
export function listRecordProjects(db: Database, userId: string, workspace: string, kind: unknown, record: string): Promise<{ projects: CampaignLinkTarget[]; manage: boolean }> {
  const type = kindInput.parse(kind), id = uuidInput.parse(record);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId, _role, access) => {
    await recordCheck(tx, tenantId, access, type, id);
    const projects = await tx.select({ id: campaigns.id, label: campaigns.name }).from(campaignLinks)
      .innerJoin(campaigns, and(eq(campaigns.tenantId, campaignLinks.tenantId), eq(campaigns.id, campaignLinks.campaignId)))
      .where(and(eq(campaignLinks.tenantId, tenantId), eq(campaignLinks[sources[type].column], id), isNull(campaigns.archivedAt)))
      .orderBy(asc(campaigns.name), asc(campaigns.id)).limit(200);
    return { projects, manage: can(access, "campaigns:write") };
  });
}

/** Up to 20 projects, by name, that the record is not linked to yet. */
export function recordProjectCandidates(db: Database, userId: string, workspace: string, kind: unknown, record: string, raw: unknown): Promise<CampaignLinkTarget[]> {
  const type = kindInput.parse(kind), id = uuidInput.parse(record), q = z.string().trim().max(80).parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId, _role, access) => {
    await recordCheck(tx, tenantId, access, type, id);
    const linked = (await tx.select({ campaignId: campaignLinks.campaignId }).from(campaignLinks).where(and(eq(campaignLinks.tenantId, tenantId), eq(campaignLinks[sources[type].column], id)))).map((row) => row.campaignId);
    return tx.select({ id: campaigns.id, label: campaigns.name }).from(campaigns)
      .where(and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt), q ? ilike(campaigns.name, like(q)) : undefined, linked.length ? notInArray(campaigns.id, linked) : undefined))
      .orderBy(asc(campaigns.name), asc(campaigns.id)).limit(20);
  });
}

// The back-view from an event. Its links live in Events' own table (campaign_event_links), read through public.event_projects, which checks both
// rights itself; adding and removing go through the project's events route, which needs more (Events owners and admins who may change projects).
async function eventProjects(tx: Transaction, tenantId: string, eventId: string) {
  if (!eventsEnabled()) throw missing();
  const rows = (await tx.execute<{ v: CampaignLinkTarget[] | null }>(sql`select public.event_projects(${tenantId}::uuid, ${eventId}::uuid) as v`)).rows[0].v;
  if (!rows) throw missing();
  return rows;
}

export function listEventProjects(db: Database, userId: string, workspace: string, event: string): Promise<{ projects: CampaignLinkTarget[]; manage: boolean }> {
  const id = uuidInput.parse(event);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:read", async (tx, tenantId, _role, access) => ({
    projects: await eventProjects(tx, tenantId, id), manage: eventsEnabled() && can(access, "campaigns:write") && can(access, "communities:manage"),
  }));
}

export function eventProjectCandidates(db: Database, userId: string, workspace: string, event: string, raw: unknown): Promise<CampaignLinkTarget[]> {
  const id = uuidInput.parse(event), q = z.string().trim().max(80).parse(raw);
  return withTenant(db, userId, uuidInput.parse(workspace), "campaigns:write", async (tx, tenantId, _role, access) => {
    if (!can(access, "communities:manage")) throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
    const linked = (await eventProjects(tx, tenantId, id)).map((row) => row.id);
    return tx.select({ id: campaigns.id, label: campaigns.name }).from(campaigns)
      .where(and(eq(campaigns.tenantId, tenantId), isNull(campaigns.archivedAt), q ? ilike(campaigns.name, like(q)) : undefined, linked.length ? notInArray(campaigns.id, linked) : undefined))
      .orderBy(asc(campaigns.name), asc(campaigns.id)).limit(20);
  });
}
