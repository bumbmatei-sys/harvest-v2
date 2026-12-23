import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { communities, communityMemberships, workspaces } from "@/db/schema";
import type { Database } from "@/db/client";
import { withTenant, withUser } from "@/server/tenancy";
import { AccessError, can } from "@/server/permissions";
import { searchContactsByName } from "@/server/contacts";
import { searchCompaniesByName } from "@/server/companies";
import { listTasks } from "@/server/crm-tasks";
import { listDocs } from "@/server/docs";
import { listFiles } from "@/server/files/service";
import { searchCampaignsByName } from "@/server/campaigns";
import { searchDealsByName } from "@/server/crm-deals";
import { listCrmForms } from "@/server/crm-forms";
import { listEvents } from "@/server/events";
import { taskQuery } from "@/lib/crm-tasks";

export const PHONE_SEARCH_CAP = 5;
export type PhoneSearchKind = "person" | "organization" | "task" | "project" | "event" | "deal" | "form" | "doc" | "file";
export type PhoneSearchHit = { id: string; kind: PhoneSearchKind; title: string; href: string };
export const phoneSearchKinds: readonly PhoneSearchKind[] = ["person", "organization", "task", "project", "event", "deal", "form", "doc", "file"];

/**
 * The phone's global search over records: a read-only fan-out over the existing list and search functions. Each source runs its own permission check inside its own
 * function; a source this person may not read (403/404) simply contributes nothing, and nothing here widens what any module already returns. Other modules
 * (giving, communities ...) are not searched: the phone sheet lists their apps from the navigation model instead.
 */
/**
 * Events have no name query, only the list for at most 100 days and 100 events at a time (`events_operate`): search reads the last 100 days and the next 200,
 * so an older or a later event is not found. Coming events come first (the nearest), then past ones, the newest first.
 *
 * A hit always opens: a manager of Events gets the ministry's event page; anyone else is listed only events they are admitted to, and those open on the event
 * page of a community of this ministry they belong to. Without such a community there is no hit.
 */
async function searchEvents(db: Database, user: string, tenantId: string, q: string, manages: boolean) {
  let base = `/workspaces/${tenantId}/events`;
  if (!manages) {
    const [joined] = await withUser(db, user, (tx) => tx.select({ slug: communities.slug }).from(communityMemberships)
      .innerJoin(communities, and(eq(communities.tenantId, communityMemberships.tenantId), eq(communities.id, communityMemberships.communityId)))
      .where(and(eq(communityMemberships.userId, user), eq(communityMemberships.tenantId, tenantId), eq(communityMemberships.status, "active"), eq(communities.status, "published")))
      .orderBy(communities.name).limit(1));
    if (!joined) return [];
    base = `/communities/${joined.slug}/events`;
  }
  const span = 100 * 86_400_000, now = Date.now(), start = now - span;
  const lists = await Promise.all([0, 1, 2].map((index) => listEvents(db, user, tenantId,
    { from: new Date(start + index * span).toISOString(), to: new Date(start + (index + 1) * span).toISOString() })));
  const wanted = q.toLocaleLowerCase();
  const matching = [...new Map(lists.flat().map((event) => [event.id, event])).values()].filter((event) => event.title.toLocaleLowerCase().includes(wanted))
    .map((event) => ({ id: event.id, title: event.title, over: Date.parse(event.endsAt) < now, starts: Date.parse(event.startsAt) }));
  return matching.sort((a, b) => Number(a.over) - Number(b.over) || (a.over ? b.starts - a.starts : a.starts - b.starts))
    .slice(0, PHONE_SEARCH_CAP).map((event) => ({ id: event.id, title: event.title, href: `${base}/${event.id}` }));
}

export async function searchWorkspaceRecords(db: Database, user: string, tenantId: string, raw: string): Promise<PhoneSearchHit[]> {
  const q = raw.trim().slice(0, 100);
  if (q.length < 2) return [];
  // Membership first: a caller who is not in this ministry is refused here; a member who may read none of the sources gets an empty list.
  const [ministry] = await withTenant(db, user, z.uuid().parse(tenantId), "workspace:read", async (tx, id, _role, access) => (await tx.select({ organizations: workspaces.peopleOrganizations, pipelines: workspaces.peoplePipelines })
    .from(workspaces).where(eq(workspaces.tenantId, id))).map((row) => ({ ...row, managesEvents: can(access, "communities:manage") })));
  const base = `/workspaces/${tenantId}`;
  const guarded = async <T,>(read: () => Promise<T>): Promise<T | null> => {
    try { return await read(); } catch (error) {
      if (error instanceof AccessError && [403, 404].includes(error.status)) return null;
      throw error;
    }
  };
  const [people, companies, tasks, projects, events, deals, forms, documents, stored] = await Promise.all([
    guarded(() => searchContactsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    ministry?.organizations ? guarded(() => searchCompaniesByName(db, user, tenantId, q, PHONE_SEARCH_CAP)) : null,
    guarded(() => listTasks(db, user, tenantId, taskQuery.parse({ q, status: "all", assignee: "any" }), { limit: PHONE_SEARCH_CAP })),
    guarded(() => searchCampaignsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)),
    guarded(() => searchEvents(db, user, tenantId, q, Boolean(ministry?.managesEvents))),
    ministry?.pipelines ? guarded(() => searchDealsByName(db, user, tenantId, q, PHONE_SEARCH_CAP)) : null,
    guarded(() => listCrmForms(db, user, tenantId)),
    guarded(() => listDocs(db, user, tenantId, { q })),
    guarded(() => listFiles(db, user, tenantId, { name: q, limit: PHONE_SEARCH_CAP })),
  ]);
  return [
    ...(people?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "person", title: row.name, href: `${base}/crm/people/${row.id}` })),
    ...(companies?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "organization", title: row.name, href: `${base}/crm/companies/${row.id}` })),
    ...(tasks?.tasks ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "task", title: row.title, href: `${base}/crm/tasks?status=all&assignee=any&q=${encodeURIComponent(q)}` })),
    ...(projects?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "project", title: row.name, href: `${base}/campaigns/${row.id}` })),
    ...(events ?? []).map((row): PhoneSearchHit => ({ ...row, kind: "event" })),
    ...(deals?.rows ?? []).map((row): PhoneSearchHit => ({ id: row.id, kind: "deal", title: row.name, href: `${base}/crm/deals/${row.id}` })),
    ...(forms ?? []).filter((row) => row.title.toLocaleLowerCase().includes(q.toLocaleLowerCase())).slice(0, PHONE_SEARCH_CAP)
      .map((row): PhoneSearchHit => ({ id: row.id, kind: "form", title: row.title, href: `${base}/crm/forms/${row.id}` })),
    ...(documents?.docs ?? []).slice(0, PHONE_SEARCH_CAP).map((row): PhoneSearchHit => ({ id: row.id, kind: "doc", title: row.title, href: `${base}/docs/${row.id}` })),
    ...(stored ?? []).map((file): PhoneSearchHit => ({ id: file.id, kind: "file", title: file.name, href: `${base}/files` })),
  ];
}
