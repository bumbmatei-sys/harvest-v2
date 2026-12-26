import { and, count, eq, isNotNull, max, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "@/db/client";
import { bioPages, blogPosts, connectLandingStates } from "@/db/schema";
import { AccessError } from "./permissions";
import type { Permission } from "@/lib/permissions";
import { withTenant } from "./tenancy";
import { blogEnabled } from "./blog-mode";
import { linkInBioEnabled } from "./link-in-bio-mode";
import { eventsEnabled } from "./events-mode";
import { givePageEnabled } from "./give-page-mode";
import { publicGiveData } from "./public-give";

/**
 * What the Website list shows about Your page and the Journal. Read only: unlike the editors' own reads it never creates the bio page or the blog, so
 * visiting the list changes nothing. Each part keeps its editor's permission; null where the feature is off or the person may not edit that part.
 */
export async function websiteHubSummary(db: Database, user: string, workspace: string) {
  const id = z.uuid().parse(workspace);
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const bio = linkInBioEnabled() ? await withTenant(db, user, id, "bio:manage", async (tx, tenantId) => {
    const [row] = await tx.select({ handle: bioPages.handle, status: bioPages.status, visibility: bioPages.visibility, updatedAt: bioPages.updatedAt }).from(bioPages).where(eq(bioPages.tenantId, tenantId));
    return { handle: row?.handle ?? null, published: row?.status === "published", unlisted: row?.visibility === "unlisted", editedAt: row?.updatedAt.toISOString() ?? null };
  }).catch(denied) : null;
  const journal = blogEnabled() ? await withTenant(db, user, id, "blog:manage", async (tx, tenantId) => {
    const [row] = await tx.select({ articles: count(), editedAt: max(blogPosts.updatedAt) }).from(blogPosts).where(eq(blogPosts.tenantId, tenantId));
    return { articles: row.articles, editedAt: row.editedAt?.toISOString() ?? null };
  }).catch(denied) : null;
  return { bio, journal };
}

/**
 * How many published landing pages of each kind the ministry has, read where visitors read them: giving pages and upcoming event pages through the same
 * functions that serve them under the published page's address, and published QR landing pages. Each keeps its editor's permission; null where the person
 * may not open that kind, the feature is off, or there is no published page to serve it under.
 */
export async function publishedLandingCounts(db: Database, user: string, workspace: string) {
  const id = z.uuid().parse(workspace);
  const denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const allowed = <T,>(capability: Permission, read: (tx: Transaction, tenantId: string) => Promise<T>) => withTenant(db, user, id, capability, read).catch(denied);
  const handle = linkInBioEnabled() ? await allowed("bio:manage", async (tx, tenantId) =>
    (await tx.select({ handle: bioPages.handle }).from(bioPages).where(and(eq(bioPages.tenantId, tenantId), eq(bioPages.status, "published"))))[0]?.handle ?? null) : null;
  const [giving, eventPages, landings] = await Promise.all([
    handle && givePageEnabled() ? allowed("fundraising:read", async (tx) => (await tx.execute<{ n: number }>(sql`select coalesce(jsonb_array_length(public.ministry_public_give_pages(${handle})), 0)::int as n`)).rows[0].n) : null,
    handle && eventsEnabled() ? allowed("communities:manage", async (tx) => (await tx.execute<{ n: number }>(sql`select coalesce(jsonb_array_length(public.ministry_public_events(${handle})), 0)::int as n`)).rows[0].n) : null,
    allowed("campaigns:read", async (tx, tenantId) => (await tx.select({ n: count() }).from(connectLandingStates)
      .where(and(eq(connectLandingStates.tenantId, tenantId), isNotNull(connectLandingStates.publishedRevision))))[0].n),
  ]);
  // The ministry's own giving page under the published page's address: listed once it has a way to give or a fundraiser to show.
  const own = handle && await allowed("giving:manage", async () => true) ? await publicGiveData(db, handle) : null;
  const givePage = own && (own.methods.length > 0 || own.funds.length > 0) ? handle : null;
  return { giving, eventPages, landings, givePage };
}
