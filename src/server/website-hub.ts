import { count, eq, max } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { bioPages, blogPosts } from "@/db/schema";
import { AccessError } from "./permissions";
import { withTenant } from "./tenancy";
import { blogEnabled } from "./blog-mode";
import { linkInBioEnabled } from "./link-in-bio-mode";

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
