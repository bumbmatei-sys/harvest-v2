import { count, eq, max } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { bioPages, blogPosts } from "@/db/schema";
import { withTenant } from "./tenancy";
import { blogEnabled } from "./blog-mode";
import { linkInBioEnabled } from "./link-in-bio-mode";

/**
 * What the Website screen lists about Link in bio and the Journal. Read only: unlike the editors' own reads it never creates the bio page or the blog,
 * so visiting the list changes nothing. Each part keeps its editor's permission; null where the feature is off.
 */
export async function websiteHubSummary(db: Database, user: string, workspace: string) {
  const id = z.uuid().parse(workspace);
  const bio = linkInBioEnabled() ? await withTenant(db, user, id, "bio:manage", async (tx, tenantId) => {
    const [row] = await tx.select({ status: bioPages.status, updatedAt: bioPages.updatedAt }).from(bioPages).where(eq(bioPages.tenantId, tenantId));
    return { published: row?.status === "published", updatedAt: row?.updatedAt.toISOString() ?? null };
  }) : null;
  const journal = blogEnabled() ? await withTenant(db, user, id, "blog:manage", async (tx, tenantId) => {
    const [row] = await tx.select({ articles: count(), updatedAt: max(blogPosts.updatedAt) }).from(blogPosts).where(eq(blogPosts.tenantId, tenantId));
    return { articles: row.articles, updatedAt: row.updatedAt?.toISOString() ?? null };
  }) : null;
  return { bio, journal };
}
