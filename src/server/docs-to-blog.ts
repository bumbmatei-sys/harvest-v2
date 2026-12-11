import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { docPages } from "../db/schema";
import { sanitizeDocContent } from "../lib/docs";
import { createBlogPost, requireBlogEnabled } from "./blog";
import { audit, gone, id, loadDoc, requireDocsEnabled } from "./docs-access";
import { withTenant } from "./tenancy";

const input = z.object({ pageId: z.uuid() }).strict();

/**
 * "Schedule as blog": copies one doc page (its title and content, not its subpages) into a new article draft and returns the article's id.
 * Two checks, each in its own transaction: the caller must be able to read the page (Docs access area and the doc's own rights, page shares included),
 * then must be able to manage the blog (Website access area). The article is a copy: later edits to the page do not change it.
 */
export async function copyDocPageToBlog(db: Database, user: string, workspace: string, docId: string, raw: unknown): Promise<{ postId: string }> {
  requireDocsEnabled(); requireBlogEnabled();
  const { pageId } = input.parse(raw);
  const source = await withTenant(db, user, id(workspace), "docs:read", async (tx, tenantId, role) => {
    const { row } = await loadDoc(tx, tenantId, id(docId), user, role, false, false, pageId);
    const [page] = await tx.select({ title: docPages.title, content: docPages.content }).from(docPages)
      .where(and(eq(docPages.tenantId, tenantId), eq(docPages.docId, row.id), eq(docPages.id, pageId), isNull(docPages.archivedAt)));
    if (!page) throw gone();
    await audit(tx, tenantId, user, "docs.copy_to_blog", row.id, { pageId });
    return { title: page.title, content: sanitizeDocContent(page.content) };
  });
  const post = await createBlogPost(db, user, workspace, { title: source.title, body: source.content, source: "doc_page" });
  return { postId: post.id };
}
