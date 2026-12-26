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
import { searchCommunitiesByName } from "@/server/communities";
import { communitiesEnabled } from "@/server/communities-mode";
import { searchBlogPostsByTitle } from "@/server/blog";
import { searchSocialDraftsByText } from "@/server/social/drafts";
import type { SocialDeps } from "@/server/social/registry";
import { taskQuery } from "@/lib/crm-tasks";

export const PHONE_SEARCH_CAP = 5;
export type PhoneSearchKind = "person" | "organization" | "task" | "project" | "event" | "deal" | "form" | "community" | "article" | "post" | "doc" | "file";
export type PhoneSearchHit = { id: string; kind: PhoneSearchKind; title: string; href: string };
export const phoneSearchKinds: readonly PhoneSearchKind[] = ["person", "organization", "task", "project", "event", "deal", "form", "community", "article", "post", "doc", "file"];

/**
 * The phone's global search over records: a read-only fan-out over the existing list and search functions. Each source runs its own permission check inside its own
 * function; a source this person may not read (403/404) simply contributes nothing, and nothing here widens what any module already returns. Other modules
 * (giving ...) are not searched: the phone sheet lists their apps from the navigation model instead.
 */
export async function searchWorkspaceRecords(db: Database, user: string, tenantId: string, raw: string, social?: SocialDeps): Promise<PhoneSearchHit[]> {
  const q = raw.trim().slice(0, 100);
  if (q.length < 2) return [];
  // Membership first: a caller who is not in this ministry is refused here; a member who may read none of the sources gets an empty list.
  const [ministry] = await withTenant(db, user, z.uuid().parse(tenantId), "workspace:read", async (tx, id) => tx.select({ organizations: workspaces.peopleOrganizations, pipelines: workspaces.peoplePipelines })
    .from(workspaces).where(eq(workspaces.tenantId, id)));
  const base = `/workspaces/${tenantId}`;
  const guarded = async <T,>(read: () => Promise<T>): Promise<T | null> => {
    try { return await read(); } catch (error) {
      if (error instanceof AccessError && [403, 404].includes(error.status)) return null;
      throw error;
    }
  };
  const [people, companies, tasks, projects, events, deals, forms, communities, articles, posts, documents, stored] = await Promise.all([
    guarded(() => searchContactsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    ministry?.organizations ? guarded(() => searchCompaniesByName(db, user, tenantId, q, PHONE_SEARCH_CAP)) : null,
    guarded(() => listTasks(db, user, tenantId, taskQuery.parse({ q, status: "all", assignee: "any" }), { limit: PHONE_SEARCH_CAP })),
    guarded(() => searchCampaignsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    guarded(() => searchEvents(db, user, tenantId, q)),
    ministry?.pipelines ? guarded(() => searchDealsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)) : null,
    guarded(() => listCrmForms(db, user, tenantId)),
    communitiesEnabled() ? guarded(() => searchCommunitiesByName(db, user, tenantId, q, PHONE_SEARCH_CAP)) : null,
    guarded(() => searchBlogPostsByTitle(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    guarded(() => searchSocialDraftsByText(db, user, tenantId, q, PHONE_SEARCH_CAP, social)),
    guarded(() => listDocs(db, user, tenantId, { q })),
    guarded(() => listFiles(db, user, tenantId, { name: q, limit: PHONE_SEARCH_CAP })),
  ]);
  return [
    ...(people?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "person", title: row.name, href: `${base}/crm/people/${row.id}` })),
    ...(companies?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "organization", title: row.name, href: `${base}/crm/companies/${row.id}` })),
    ...(tasks?.tasks ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "task", title: row.title, href: `${base}/crm/tasks?status=all&assignee=any&q=${encodeURIComponent(q)}` })),
    ...(projects?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "project", title: row.name, href: `${base}/campaigns/${row.id}` })),
    // A manager opens the ministry's event page; anyone else the event inside the community that admits them.
    ...(events ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "event", title: row.title, href: row.community ? `/communities/${row.community}/events/${row.id}` : `${base}/events/${row.id}` })),
    ...(deals?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "deal", title: row.name, href: `${base}/crm/deals/${row.id}` })),
    ...(forms ?? []).filter((row) => row.title.toLocaleLowerCase().includes(q.toLocaleLowerCase())).slice(0, PHONE_SEARCH_CAP)
      .map((row): PhoneSearchHit => ({ id: row.id, kind: "form", title: row.title, href: `${base}/crm/forms/${row.id}` })),
    ...(communities ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "community", title: row.name, href: `${base}/communities/${row.id}` })),
    ...(articles ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "article", title: row.title, href: `${base}/blog/${row.id}` })),
    // A post has no title: its first line stands for it.
    ...(posts ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "post", title: row.content.split("\n")[0].slice(0, 80), href: `${base}/social/compose?draft=${row.id}` })),
    ...(documents?.docs ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "doc", title: row.title, href: `${base}/docs/${row.id}` })),
    ...(stored ?? []).map((file): PhoneSearchHit => ({ id: file.id, kind: "file", title: file.name, href: `${base}/files` })),
  ];
}
