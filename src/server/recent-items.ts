import { and, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Database, Transaction } from "../db/client";
import { campaigns, communities, contacts, crmContactRestrictions, docs, recentItemKinds, recentItems } from "../db/schema";
import { uuidInput } from "../lib/contact-input";
import type { Permission } from "../lib/permissions";
import { communitiesEnabled } from "./communities-mode";
import { docsEnabled } from "./docs-access";
import { mayRead } from "./home-overview";
import { withTenant } from "./tenancy";

/**
 * "Recently opened" on the phone Home (Harvest Mobile M3b, 0188). The detail pages of documents, people, campaigns and communities record an
 * open for the signed-in member; Home lists the latest. Each item is recorded only when the member can read it, and checked again on every
 * read: rows the member can no longer read (access lost, module off, item deleted, archived or erased) are removed then. Rows also go with the
 * membership (foreign key) and with an erased contact (database trigger). Only the member's own rows are ever visible (row security).
 */
export type RecentKind = typeof recentItemKinds[number];
export type RecentItem = { kind: RecentKind; id: string; title: string; href: string; openedAt: string };
/** Rows kept per member and ministry; Home shows the first `recentShown`. */
export const recentKeep = 20, recentShown = 5;
export type RecentSwitches = { communities: boolean; docs: boolean };
/** Which kinds this member may see at all: the module's own read permission (and a collaborator's area grant) and its switch. */
export function recentAccess(may: (permission: Permission) => boolean, on: RecentSwitches): Record<RecentKind, boolean> {
  return { doc: on.docs && may("docs:read"), contact: may("contacts:read"), campaign: may("campaigns:read"), community: on.communities && may("communities:read") };
}
const switches = (): RecentSwitches => ({ communities: communitiesEnabled(), docs: docsEnabled() });

/** Titles of the items of one kind this member can read now (row security applies), keyed by id. */
async function readable(tx: Transaction, tenant: string, kind: RecentKind, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = kind === "doc"
    ? await tx.select({ id: docs.id, title: docs.title }).from(docs).where(and(eq(docs.tenantId, tenant), inArray(docs.id, ids), isNull(docs.deletedAt), isNull(docs.archivedAt)))
    : kind === "contact"
      // Erased contacts and contacts whose processing is restricted are never listed.
      ? await tx.select({ id: contacts.id, title: contacts.name }).from(contacts).where(and(eq(contacts.tenantId, tenant), inArray(contacts.id, ids), isNull(contacts.erasedAt),
        sql`not exists (select 1 from ${crmContactRestrictions} r where r.tenant_id = ${contacts.tenantId} and r.contact_id = ${contacts.id})`))
      : kind === "campaign"
        ? await tx.select({ id: campaigns.id, title: campaigns.name }).from(campaigns).where(and(eq(campaigns.tenantId, tenant), inArray(campaigns.id, ids), isNull(campaigns.archivedAt)))
        : await tx.select({ id: communities.id, title: communities.name }).from(communities).where(and(eq(communities.tenantId, tenant), inArray(communities.id, ids), ne(communities.status, "archived")));
  return new Map(rows.map((row) => [row.id, row.title]));
}

/**
 * Records that the member opened an item (or moves it to the top), then keeps only the latest `recentKeep`. Nothing is recorded for an item the
 * member cannot read. Callers treat this as best effort: a failure never blocks the page.
 */
export async function recordRecentItem(db: Database, actor: string, workspace: string, kind: RecentKind, itemId: string, now = new Date()) {
  const tenantId = uuidInput.parse(workspace), id = uuidInput.parse(itemId);
  const on = switches();
  return withTenant(db, actor, tenantId, "workspace:read", async (tx, tenant, _role, access) => {
    if (!recentAccess((permission) => mayRead(tenant, access, permission), on)[kind]) return false;
    if (!(await readable(tx, tenant, kind, [id])).has(id)) return false;
    await tx.insert(recentItems).values({ tenantId: tenant, userId: actor, kind, itemId: id, openedAt: now })
      .onConflictDoUpdate({ target: [recentItems.tenantId, recentItems.userId, recentItems.kind, recentItems.itemId], set: { openedAt: now } });
    await tx.execute(sql`delete from public.recent_items where tenant_id = ${tenant}::uuid and user_id = ${actor} and (kind, item_id) not in (
      select kind, item_id from public.recent_items where tenant_id = ${tenant}::uuid and user_id = ${actor} order by opened_at desc, item_id desc limit ${recentKeep})`);
    return true;
  });
}

/** The member's recently opened items in this ministry, newest first, each still readable; rows that are not are removed in the same read. */
export async function listRecentItems(db: Database, actor: string, workspace: string, limit = recentShown): Promise<RecentItem[]> {
  const tenantId = uuidInput.parse(workspace), on = switches();
  return withTenant(db, actor, tenantId, "workspace:read", async (tx, tenant, _role, access) => {
    const allowed = recentAccess((permission) => mayRead(tenant, access, permission), on);
    const rows = await tx.select().from(recentItems).where(and(eq(recentItems.tenantId, tenant), eq(recentItems.userId, actor))).orderBy(desc(recentItems.openedAt), desc(recentItems.itemId));
    const titles = new Map<RecentKind, Map<string, string>>();
    for (const kind of recentItemKinds) {
      titles.set(kind, allowed[kind] ? await readable(tx, tenant, kind, rows.filter((row) => row.kind === kind).map((row) => row.itemId)) : new Map());
    }
    const gone = rows.filter((row) => !titles.get(row.kind)!.has(row.itemId));
    for (const kind of recentItemKinds) {
      const ids = gone.filter((row) => row.kind === kind).map((row) => row.itemId);
      if (ids.length) await tx.delete(recentItems).where(and(eq(recentItems.tenantId, tenant), eq(recentItems.userId, actor), eq(recentItems.kind, kind), inArray(recentItems.itemId, ids)));
    }
    const root = `/workspaces/${tenant}`;
    const href = { doc: (id: string) => `${root}/docs/${id}`, contact: (id: string) => `${root}/crm/people/${id}`, campaign: (id: string) => `${root}/campaigns/${id}`,
      community: (id: string) => `${root}/communities/${id}/edit` } satisfies Record<RecentKind, (id: string) => string>;
    return rows.filter((row) => titles.get(row.kind)!.has(row.itemId)).slice(0, limit).map((row) => ({ kind: row.kind, id: row.itemId,
      title: titles.get(row.kind)!.get(row.itemId)!, href: href[row.kind](row.itemId), openedAt: row.openedAt.toISOString() }));
  });
}
