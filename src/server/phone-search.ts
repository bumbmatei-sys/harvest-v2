import { z } from "zod";
import { eq } from "drizzle-orm";
import { workspaces } from "@/db/schema";
import type { Database } from "@/db/client";
import { withTenant } from "@/server/tenancy";
import { AccessError } from "@/server/permissions";
import { searchContactsByName } from "@/server/contacts";
import { searchCompaniesByName } from "@/server/companies";
import { listTasks } from "@/server/crm-tasks";
import { listDocs } from "@/server/docs";
import { listFiles } from "@/server/files/service";
import { searchCampaignsByName } from "@/server/campaigns";
import { searchDealsByName } from "@/server/crm-deals";
import { listCrmForms } from "@/server/crm-forms";
import { searchEvents } from "@/server/events";
import { searchWorkspaceCommunities, searchWorkspaceCommunityPosts } from "@/server/community-search";
import { taskQuery } from "@/lib/crm-tasks";

export const PHONE_SEARCH_CAP = 5;
export type PhoneSearchKind = "person" | "organization" | "task" | "project" | "event" | "deal" | "form" | "doc" | "file" | "community" | "communityPost";
export type PhoneSearchHit = { id: string; kind: PhoneSearchKind; title: string; href: string };
export const phoneSearchKinds: readonly PhoneSearchKind[] = ["person", "organization", "task", "project", "event", "deal", "form", "doc", "file", "community", "communityPost"];

export type PhoneSearchResponse = { hits: PhoneSearchHit[]; failed: boolean };

/**
 * The phone and desktop global search over records: a read-only fan-out over the existing list and search functions. Each source runs its own permission check
 * inside its own function; a source this person may not read (403/404) simply contributes nothing. An unexpected source error sets `failed: true` while keeping
 * every result from succeeding sources, and nothing here widens what any module already returns.
 */
export async function searchWorkspaceRecordsWithStatus(db: Database, user: string, tenantId: string, raw: string): Promise<PhoneSearchResponse> {
  const q = raw.trim().slice(0, 100);
  if (q.length < 2) return { hits: [], failed: false };
  // Membership first: a caller who is not in this ministry is refused here; a member who may read none of the sources gets an empty list.
  const [ministry] = await withTenant(db, user, z.uuid().parse(tenantId), "workspace:read", async (tx, id) => tx.select({ organizations: workspaces.peopleOrganizations, pipelines: workspaces.peoplePipelines })
    .from(workspaces).where(eq(workspaces.tenantId, id)));
  const base = `/workspaces/${tenantId}`;
  let failed = false;
  const guarded = async <T,>(source: string, read: () => Promise<T>): Promise<T | null> => {
    try { return await read(); } catch (error) {
      if (!(error instanceof AccessError && [403, 404].includes(error.status))) {
        failed = true;
        console.error(`workspace search source failed: ${source}`);
      }
      return null;
    }
  };
  const [people, companies, tasks, projects, events, deals, forms, documents, stored, communities, communityPosts] = await Promise.all([
    guarded("people", () => searchContactsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    ministry?.organizations ? guarded("organizations", () => searchCompaniesByName(db, user, tenantId, q, PHONE_SEARCH_CAP)) : null,
    guarded("tasks", () => listTasks(db, user, tenantId, taskQuery.parse({ q, status: "all", assignee: "any" }), { limit: PHONE_SEARCH_CAP })),
    guarded("projects", () => searchCampaignsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    guarded("events", () => searchEvents(db, user, tenantId, q)),
    ministry?.pipelines ? guarded("deals", () => searchDealsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)) : null,
    guarded("forms", () => listCrmForms(db, user, tenantId)),
    guarded("docs", () => listDocs(db, user, tenantId, { q })),
    guarded("files", () => listFiles(db, user, tenantId, { name: q, limit: PHONE_SEARCH_CAP })),
    guarded("communities", () => searchWorkspaceCommunities(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    guarded("communityPosts", () => searchWorkspaceCommunityPosts(db, user, tenantId, q, PHONE_SEARCH_CAP)),
  ]);
  const hits: PhoneSearchHit[] = [
    ...(people?.rows ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "person", title: row.name, href: `${base}/crm/people/${row.id}` })),
    ...(companies?.rows ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "organization", title: row.name, href: `${base}/crm/companies/${row.id}` })),
    ...(tasks?.tasks ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "task", title: row.title, href: `${base}/crm/tasks?status=all&assignee=any&q=${encodeURIComponent(q)}` })),
    ...(projects?.rows ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "project", title: row.name, href: `${base}/campaigns/${row.id}` })),
    // A manager opens the ministry's event page; anyone else the event inside the community that admits them.
    ...(events ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "event", title: row.title, href: row.community ? `/communities/${row.community}/events/${row.id}` : `${base}/events/${row.id}` })),
    ...(deals?.rows ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "deal", title: row.name, href: `${base}/crm/deals/${row.id}` })),
    ...(forms ?? []).filter((row) => row.title.toLocaleLowerCase().includes(q.toLocaleLowerCase())).slice(0, PHONE_SEARCH_CAP)
      .map((row): PhoneSearchHit => ({ id: row.id, kind: "form", title: row.title, href: `${base}/crm/forms/${row.id}` })),
    ...(documents?.docs ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "doc", title: row.title, href: `${base}/docs/${row.id}` })),
    ...(stored ?? []).slice(0, PHONE_SEARCH_CAP).map((file): PhoneSearchHit => ({ id: file.id, kind: "file", title: file.name, href: `${base}/files` })),
    ...(communities ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "community", title: row.name, href: `/communities/${encodeURIComponent(row.slug)}` })),
    ...(communityPosts ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "communityPost", title: row.title, href: `/communities/${encodeURIComponent(row.slug)}/posts/${row.id}` })),
  ];
  return { hits, failed };
}

export async function searchWorkspaceRecords(db: Database, user: string, tenantId: string, raw: string): Promise<PhoneSearchHit[]> {
  return (await searchWorkspaceRecordsWithStatus(db, user, tenantId, raw)).hits;
}
