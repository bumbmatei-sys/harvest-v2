import { and, eq, inArray, or, sql } from "drizzle-orm";
import type { Transaction } from "../../db/client";
import { bioPages, blogAlbumPhotos, blogExternalAssets, blogPosts, docAttachments, docPages, files, socialDrafts } from "../../db/schema";
import { parseRoleToken } from "../../lib/access-areas";
import { can } from "../permissions";

// Who may open a ministry file. Kept apart from the files service so that the savers which ask it stay importable outside the app server.
/** The Files right of the file list: owners, admins, members and viewers have it; a collaborator, guest or campaign guest only with a Files grant. */
export function hasFilesRight(access: string) {
  const { role } = parseRoleToken(access);
  return (role !== "collaborator" && role !== "guest" && role !== "campaign_guest") || can(access, "office:files");
}
/**
 * Whether this person may open this one file. Knowing its id is not enough: they need the Files right, or it is their own upload, or it is public
 * anyway, or they reach it through something they may open. Row security decides which documents, links and posts they see. Read at each request,
 * so a lowered role is refused at the next one.
 */
export async function mayRead(tx: Transaction, tenantId: string, access: string, userId: string, file: typeof files.$inferSelect) {
  if (hasFilesRight(access) || file.ownerId === userId || file.visibility === "public") return true;
  // Catalog managers attach any ready ministry file to a course or product (the same files their picker lists).
  if (can(access, "catalog:manage") && !file.socialUpload && file.status === "ready") return true;
  const some = async (rows: PromiseLike<unknown[]>) => (await rows).length > 0;
  // A document shared with them: its attachment or a page's cover.
  if (can(access, "docs:read") && (await some(tx.select({ id: docAttachments.docId }).from(docAttachments).where(and(eq(docAttachments.tenantId, tenantId), eq(docAttachments.fileId, file.id))).limit(1))
    || await some(tx.select({ id: docPages.id }).from(docPages).where(and(eq(docPages.tenantId, tenantId), sql`${docPages.style}->>'coverFileId' = ${file.id}`)).limit(1)))) return true;
  // The picture or video of a post or draft, for whoever works on posts (the planner and the composer show it).
  // Only its file fields count (the same ones a save is asked about): an id typed into the words opens nothing.
  if ((can(access, "social:schedule") || can(access, "social:approvals")) && await some(tx.select({ id: socialDrafts.id }).from(socialDrafts)
    .where(and(eq(socialDrafts.tenantId, tenantId), sql`(jsonb_path_exists(${socialDrafts.document}, 'strict $.**.fileId ? (@ == $id)', jsonb_build_object('id', ${file.id}::text))
      or jsonb_path_exists(${socialDrafts.document}, 'strict $.**.coverFileId ? (@ == $id)', jsonb_build_object('id', ${file.id}::text)))`)).limit(1))) return true;
  // A picture of an article, or of the link page, they manage.
  if (can(access, "blog:manage") && (await some(tx.select({ id: blogPosts.id }).from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), or(eq(blogPosts.coverFileId, file.id), eq(blogPosts.shareFileId, file.id), sql`${file.id}::uuid = any(${blogPosts.imageIds})`))).limit(1))
    || await some(tx.select({ id: blogAlbumPhotos.fileId }).from(blogAlbumPhotos).where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.fileId, file.id))).limit(1))
    || await some(tx.select({ id: blogExternalAssets.fileId }).from(blogExternalAssets).where(and(eq(blogExternalAssets.tenantId, tenantId), eq(blogExternalAssets.fileId, file.id))).limit(1)))) return true;
  return can(access, "bio:manage") && some(tx.select({ id: bioPages.tenantId }).from(bioPages).where(and(eq(bioPages.tenantId, tenantId),
    or(eq(bioPages.photoFileId, file.id), eq(bioPages.coverFileId, file.id), eq(bioPages.publishedPhotoFileId, file.id), eq(bioPages.publishedCoverFileId, file.id)))).limit(1));
}
/**
 * Asked before something that opens files to its readers takes a file id that was not in it yet (an article, its album, a service, a cover):
 * false unless every id is a file of this ministry that this person may open, so that nobody opens a private file by naming its id.
 */
export async function mayReadAll(tx: Transaction, tenantId: string, access: string, userId: string, fileIds: string[]) {
  const asked = new Set(fileIds.map((id) => id.toLowerCase()));
  if (!asked.size) return true;
  const found = await filesAmong(tx, tenantId, [...asked]);
  return found.length === asked.size && mayReadEach(tx, tenantId, access, userId, found);
}
/** The same for ids read out of a larger document, where not every id names a file: those that name one of this ministry's files. */
export async function mayReadNamed(tx: Transaction, tenantId: string, access: string, userId: string, ids: string[]) {
  return !ids.length || mayReadEach(tx, tenantId, access, userId, await filesAmong(tx, tenantId, ids));
}
const filesAmong = (tx: Transaction, tenantId: string, ids: string[]) => tx.select().from(files).where(and(eq(files.tenantId, tenantId), inArray(files.id, ids)));
async function mayReadEach(tx: Transaction, tenantId: string, access: string, userId: string, found: (typeof files.$inferSelect)[]) {
  for (const file of found) if (!await mayRead(tx, tenantId, access, userId, file)) return false;
  return true;
}
