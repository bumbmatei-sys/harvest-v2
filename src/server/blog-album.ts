import { createHash } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { auditLogs, blogAlbumPhotos, blogPosts, campaigns, files } from "../db/schema";
import { message } from "../i18n/messages";
import { albumInput, albumLimits, type Album, type PublicAlbum } from "../lib/blog-album";
import { hasHiddenData } from "../lib/public-picture";
import { blogEnabled } from "./blog-mode";
import { requireBlogEnabled } from "./blog";
import { AccessError } from "./permissions";
import type { StorageAdapter } from "./storage/adapter";
import { withTenant } from "./tenancy";
import { mayReadAll } from "./files/read-right";

const uuid = z.uuid();
const unavailable = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
/** Names one state of the list, so that a save made from an older one is refused. */
const revision = (photos: { fileId: string; caption: string }[]) => createHash("sha256").update(JSON.stringify(photos.map((photo) => [photo.fileId, photo.caption]))).digest("hex").slice(0, 32);
const staleList = () => new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"), { reason: "stale" });
const namesQuestion = () => new AccessError(409, message("Errors.blogNamesQuestion"), { reason: "names_question" });
/** Like the rest of the blog, someone who may not manage it gets the neutral 404. */
const neutral = (error: unknown): never => { throw error instanceof AccessError && error.status === 403 ? unavailable() : error; };
const badPicture = () => new AccessError(400, message("Errors.blogPictureUnavailable"), { reason: "picture" });
const pictureMimes = ["image/jpeg", "image/png", "image/webp"];

/** Reads a stored file's bytes, to see that a photo carries no place or time of its own before it can become public. */
export type ReadStored = (file: { key: string; name: string; mime: string }) => Promise<Uint8Array>;
export const readThrough = (storage: () => Pick<StorageAdapter, "presignDownload">): ReadStored => async (file) => {
  const answer = await fetch(await storage().presignDownload(file.key, file.name, { inlineImage: file.mime as "image/jpeg" }), { cache: "no-store" });
  if (!answer.ok) throw badPicture();
  return new Uint8Array(await answer.arrayBuffer());
};

export async function readAlbum(db: Database, user: string, workspace: string, postId: string): Promise<Album> {
  requireBlogEnabled();
  const id = uuid.parse(postId);
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId) => {
    const [post] = await tx.select({ campaignId: blogPosts.campaignId }).from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id)));
    if (!post) throw unavailable();
    const photos = await tx.select({ fileId: blogAlbumPhotos.fileId, caption: blogAlbumPhotos.caption, name: files.name }).from(blogAlbumPhotos)
      .innerJoin(files, and(eq(files.tenantId, blogAlbumPhotos.tenantId), eq(files.id, blogAlbumPhotos.fileId)))
      .where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.postId, id), eq(blogAlbumPhotos.chosen, true))).orderBy(asc(blogAlbumPhotos.position), asc(blogAlbumPhotos.fileId));
    const [project] = post.campaignId ? await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(and(eq(campaigns.tenantId, tenantId), eq(campaigns.id, post.campaignId))) : [];
    return { rev: revision(photos), photos, project: project ?? null };
  }).catch(neutral);
}

/**
 * Saves the album as the list given: its order and captions, new photos added and missing ones taken out (the files stay in Storage). A new photo must be a
 * ready picture of this ministry with nothing hidden in it. Adding photos to a published article shows them at once, so it asks the publishing question.
 */
export async function saveAlbum(db: Database, user: string, workspace: string, postId: string, raw: unknown, read: ReadStored): Promise<Album> {
  requireBlogEnabled();
  const id = uuid.parse(postId), input = albumInput.parse(raw), ministry = uuid.parse(workspace), wanted = input.photos.map((photo) => photo.fileId);
  // Which photos are new, and where their bytes are.
  const added = await withTenant(db, user, ministry, "blog:manage", async (tx, tenantId, _role, access) => {
    const [post] = await tx.select({ status: blogPosts.status }).from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id)));
    if (!post) throw unavailable();
    const held = new Set((await tx.select({ fileId: blogAlbumPhotos.fileId }).from(blogAlbumPhotos).where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.postId, id)))).map((row) => row.fileId));
    const fresh = wanted.filter((fileId) => !held.has(fileId));
    if (!fresh.length) return [];
    if (post.status !== "draft" && !input.namesChecked) throw namesQuestion();
    if (!await mayReadAll(tx, tenantId, access, user, fresh)) throw badPicture();
    const rows = await tx.select({ key: files.key, name: files.name, mime: files.mime, size: files.size, status: files.status, social: files.socialUpload }).from(files)
      .where(and(eq(files.tenantId, tenantId), inArray(files.id, fresh)));
    if (rows.length !== fresh.length || rows.some((file) => file.status !== "ready" || file.social || !pictureMimes.includes(file.mime) || file.size > albumLimits.bytes)) throw badPicture();
    return rows;
  }).catch(neutral);
  for (const file of added) { if (hasHiddenData(await read(file))) throw badPicture(); }
  await withTenant(db, user, ministry, "blog:manage", async (tx, tenantId) => {
    const [post] = await tx.select({ status: blogPosts.status }).from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id))).for("update");
    if (!post) throw unavailable();
    const stored = await tx.select({ fileId: blogAlbumPhotos.fileId, caption: blogAlbumPhotos.caption }).from(blogAlbumPhotos)
      .where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.postId, id), eq(blogAlbumPhotos.chosen, true))).orderBy(asc(blogAlbumPhotos.position), asc(blogAlbumPhotos.fileId));
    if (revision(stored) !== input.rev) throw staleList();
    // Asked again here: the article can have been published while the photos were being read.
    if (added.length && post.status !== "draft" && !input.namesChecked) throw namesQuestion();
    const held = new Set((await tx.select({ fileId: blogAlbumPhotos.fileId }).from(blogAlbumPhotos).where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.postId, id)))).map((row) => row.fileId));
    const gone = [...held].filter((fileId) => !wanted.includes(fileId));
    if (gone.length) await tx.delete(blogAlbumPhotos).where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.postId, id), inArray(blogAlbumPhotos.fileId, gone)));
    for (const [position, photo] of input.photos.entries()) {
      if (held.has(photo.fileId)) await tx.update(blogAlbumPhotos).set({ position, caption: photo.caption, chosen: true }).where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.postId, id), eq(blogAlbumPhotos.fileId, photo.fileId)));
      else await tx.insert(blogAlbumPhotos).values({ tenantId, postId: id, fileId: photo.fileId, position, caption: photo.caption, addedBy: user });
    }
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "blog.post.album", targetId: id, metadata: { photos: String(input.photos.length) } });
  });
  return readAlbum(db, user, workspace, id);
}

/** A published article's album and the project it reports on. Null for anything not published; never says who added a photo. */
export async function publicBlogAlbum(db: Database, handle: string, slug: string): Promise<PublicAlbum | null> {
  if (!blogEnabled() || !/^[a-z0-9-]{3,30}$/.test(handle) || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  return db.transaction(async (tx) => (await tx.execute<{ v: PublicAlbum | null }>(sql`select public.blog_public_album(${handle}, ${slug}) as v`)).rows[0]?.v ?? null);
}
