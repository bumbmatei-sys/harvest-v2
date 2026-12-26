import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, sql, inArray, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { auditLogs, blogAlbumPhotos, blogPosts, blogTeamPhotos, files, users } from "../db/schema";
import { message } from "../i18n/messages";
import { albumLimits, type Album } from "../lib/blog-album";
import { fileScanOn, holdForScan } from "./files/scan-gate";
import { teamLimits, type TeamAlbum, type TeamChoice, type TeamTrip } from "../lib/blog-team";
import { hasHiddenData } from "../lib/public-picture";
import { readAlbum, saveAlbum, type ReadStored } from "./blog-album";
import { blogEnabled } from "./blog-mode";
import { requireBlogEnabled } from "./blog";
import { AccessError } from "./permissions";
import { fileKey } from "../lib/files";
import { checkCapacity } from "./plans";
import type { StorageAdapter } from "./storage/adapter";
import { withTenant, withUser } from "./tenancy";

// Photos from the trip team (0393). The team's side goes through functions that check, each time, that the person is on that trip's team; staff read through
// the website's own rules. Nothing here is readable without signing in.
const uuid = z.uuid();
const unavailable = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const badPicture = () => new AccessError(400, message("Errors.blogPictureUnavailable"), { reason: "picture" });

/** What the bytes are, whatever the sender says; null for anything but a JPEG, PNG or WebP picture. */
export function pictureMime(bytes: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  const word = (at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && word(1, 3) === "PNG") return "image/png";
  if (word(0, 4) === "RIFF" && word(8, 4) === "WEBP") return "image/webp";
  return null;
}

export async function teamTrips(db: Database, user: string): Promise<TeamTrip[]> {
  if (!blogEnabled()) return [];
  return withUser(db, user, async (tx) => (await tx.execute<{ v: TeamTrip[] }>(sql`select public.blog_team_trips() as v`)).rows[0].v);
}
export async function teamAlbum(db: Database, user: string, ministry: string, campaign: string): Promise<TeamAlbum> {
  requireBlogEnabled();
  const [tenant, trip] = [uuid.parse(ministry), uuid.parse(campaign)];
  const album = await withUser(db, user, async (tx) => (await tx.execute<{ v: TeamAlbum | null }>(sql`select public.blog_team_mine(${tenant}::uuid, ${trip}::uuid) as v`)).rows[0].v);
  if (!album) throw unavailable();
  return album;
}
export async function addTeamPhoto(db: Database, user: string, ministry: string, campaign: string, bytes: Uint8Array): Promise<{ id: string }> {
  requireBlogEnabled();
  const [tenant, trip] = [uuid.parse(ministry), uuid.parse(campaign)], mime = pictureMime(bytes);
  if (!mime || bytes.length > teamLimits.bytes || hasHiddenData(bytes)) throw badPicture();
  const id = await withUser(db, user, async (tx) => (await tx.execute<{ v: string | null }>(sql`select public.blog_team_add(${tenant}::uuid, ${trip}::uuid, ${mime}, ${Buffer.from(bytes)}) as v`)).rows[0].v)
    .catch((error: unknown) => { if (String((error as { cause?: unknown }).cause ?? error).includes("team_limit")) throw new AccessError(409, message("Errors.blogTeamFull"), { reason: "team_limit" }); throw error; });
  if (!id) throw unavailable();
  return { id };
}
export async function readTeamPhoto(db: Database, user: string, ministry: string, campaign: string, photo: string): Promise<{ mime: string; bytes: Buffer }> {
  requireBlogEnabled();
  const [tenant, trip, id] = [uuid.parse(ministry), uuid.parse(campaign), uuid.parse(photo)];
  const row = await withUser(db, user, async (tx) => (await tx.execute<{ mime: string; bytes: Buffer }>(sql`select * from public.blog_team_photo(${tenant}::uuid, ${trip}::uuid, ${id}::uuid)`)).rows[0]);
  if (!row) throw unavailable();
  return row;
}
export async function removeTeamPhoto(db: Database, user: string, ministry: string, campaign: string, photo: string): Promise<{ removed: true }> {
  requireBlogEnabled();
  const [tenant, trip, id] = [uuid.parse(ministry), uuid.parse(campaign), uuid.parse(photo)];
  const done = await withUser(db, user, async (tx) => (await tx.execute<{ v: boolean }>(sql`select public.blog_team_remove(${tenant}::uuid, ${trip}::uuid, ${id}::uuid) as v`)).rows[0].v);
  if (!done) throw unavailable();
  return { removed: true };
}

/** The staff side: an article linked to a trip, and that trip's team photos. Someone who may not manage the website gets the neutral 404. */
async function reportPhotos(db: Database, user: string, workspace: string, postId: string) {
  requireBlogEnabled();
  const id = uuid.parse(postId);
  return withTenant(db, user, uuid.parse(workspace), "blog:manage", async (tx, tenantId, role) => {
    const removable = role === "owner" || role === "admin";
    const [post] = await tx.select({ campaignId: blogPosts.campaignId }).from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), eq(blogPosts.id, id)));
    if (!post) throw unavailable();
    if (!post.campaignId) return { tenantId, removable, rows: [] };
    const rows = await tx.select({ id: blogTeamPhotos.id, fileId: blogTeamPhotos.fileId, mime: blogTeamPhotos.mime, by: users.name, inAlbum: blogAlbumPhotos.fileId }).from(blogTeamPhotos)
      .innerJoin(users, eq(users.id, blogTeamPhotos.userId))
      .leftJoin(blogAlbumPhotos, and(eq(blogAlbumPhotos.tenantId, blogTeamPhotos.tenantId), eq(blogAlbumPhotos.fileId, blogTeamPhotos.fileId), eq(blogAlbumPhotos.postId, id), eq(blogAlbumPhotos.chosen, true)))
      .where(and(eq(blogTeamPhotos.tenantId, tenantId), eq(blogTeamPhotos.campaignId, post.campaignId))).orderBy(asc(blogTeamPhotos.createdAt), asc(blogTeamPhotos.id));
    return { tenantId, removable, rows };
  }).catch((error: unknown) => { throw error instanceof AccessError && error.status === 403 ? unavailable() : error; });
}
export async function teamChoices(db: Database, user: string, workspace: string, postId: string): Promise<TeamChoice[]> {
  const { rows, removable } = await reportPhotos(db, user, workspace, postId);
  return rows.map((row) => ({ id: row.id, by: row.by.trim().split(/\s+/)[0] ?? "", chosen: row.inAlbum !== null, removable }));
}
export async function teamPhotoForStaff(db: Database, user: string, workspace: string, postId: string, photo: string): Promise<{ mime: string; bytes: Buffer }> {
  const id = uuid.parse(photo), { tenantId, rows } = await reportPhotos(db, user, workspace, postId);
  if (!rows.some((row) => row.id === id)) throw unavailable();
  return withTenant(db, user, tenantId, "blog:manage", async (tx) => {
    const [row] = await tx.select({ mime: blogTeamPhotos.mime, bytes: blogTeamPhotos.bytes }).from(blogTeamPhotos).where(and(eq(blogTeamPhotos.tenantId, tenantId), eq(blogTeamPhotos.id, id)));
    if (!row) throw unavailable();
    return row;
  });
}

/** An owner or admin takes a team photo away, out of the report too; written in the audit log. */
export async function removeTeamPhotoAsStaff(db: Database, user: string, workspace: string, postId: string, photo: string): Promise<{ removed: true }> {
  const id = uuid.parse(photo), { tenantId, rows, removable } = await reportPhotos(db, user, workspace, postId);
  if (!removable || !rows.some((row) => row.id === id)) throw unavailable();
  await withTenant(db, user, tenantId, "blog:manage", async (tx) => {
    const done = (await tx.execute<{ v: boolean }>(sql`select public.blog_team_staff_remove(${tenantId}::uuid, ${id}::uuid) as v`)).rows[0].v;
    if (!done) throw unavailable();
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: "blog.team_photo.remove", targetId: id, metadata: { article: postId } });
  });
  return { removed: true };
}

/** Writes bytes to Storage through a signed upload, as the ministry's own file made by the person choosing. */
export const storeThrough = (storage: () => Pick<StorageAdapter, "presignUpload">) => async (key: string, upload: { name: string; mime: string; size: number; checksum: string }, bytes: Buffer) => {
  const grant = await storage().presignUpload(key, { ...upload, visibility: "private" });
  const answer = await fetch(grant.url, { method: grant.method, headers: grant.headers, body: new Uint8Array(bytes) });
  if (!answer.ok) throw badPicture();
};
export type StoreFile = ReturnType<typeof storeThrough>;

const chooseInput = z.object({ chosen: z.array(z.uuid()).max(albumLimits.photos), rev: z.string().max(64), namesChecked: z.boolean().optional() }).strict();
/**
 * Puts exactly the chosen team photos in the report's album, keeping the writer's own photos. A photo chosen for the first time is copied into the
 * ministry's files; the album's own save then asks the publishing question and refuses a list that changed meanwhile.
 */
export async function chooseTeamPhotos(db: Database, user: string, workspace: string, postId: string, raw: unknown, store: StoreFile, read: ReadStored): Promise<Album> {
  const input = chooseInput.parse(raw), { tenantId, rows } = await reportPhotos(db, user, workspace, postId);
  const wanted = input.chosen.map((id) => rows.find((row) => row.id === id));
  if (wanted.some((row) => !row)) throw unavailable();
  const album = await readAlbum(db, user, workspace, postId);
  const added: { fileId: string; caption: string }[] = [];
  for (const row of wanted) {
    let fileId = row!.fileId;
    if (!fileId) fileId = await copyToFiles(db, user, tenantId, row!.id, store);
    added.push({ fileId, caption: album.photos.find((photo) => photo.fileId === fileId)?.caption ?? "" });
  }
  // A copy the check has not released cannot stand in an album. It is kept, so choosing again a moment later puts it in.
  if (fileScanOn() && added.length) {
    const held = await withTenant(db, user, tenantId, "blog:manage", (tx) => tx.select({ id: files.id }).from(files)
      .where(and(eq(files.tenantId, tenantId), inArray(files.id, added.map((photo) => photo.fileId)), ne(files.status, "ready"))));
    if (held.length) throw new AccessError(409, message("Errors.blogPhotoBeingChecked"), { reason: "scanning" });
  }
  const team = new Set(rows.map((row) => row.fileId).filter(Boolean)), keep = new Set(added.map((photo) => photo.fileId));
  // What is already there keeps its place; newly chosen photos follow in the order chosen.
  const kept = album.photos.filter((photo) => !team.has(photo.fileId) || keep.has(photo.fileId)).map(({ fileId, caption }) => ({ fileId, caption }));
  const photos = [...kept, ...added.filter((photo) => !kept.some((old) => old.fileId === photo.fileId))];
  if (photos.length > albumLimits.photos) throw new AccessError(409, message("Errors.blogAlbumFull"), { reason: "full" });
  // Asked once more before the album is written: a photo taken back meanwhile is not put in. (The database also refuses a closed copy.)
  const still = new Set((await reportPhotos(db, user, workspace, postId)).rows.map((row) => row.id));
  if (wanted.some((row) => !still.has(row!.id))) throw unavailable();
  return saveAlbum(db, user, workspace, postId, { rev: input.rev, photos, ...(input.namesChecked ? { namesChecked: true } : {}) }, read);
}
async function copyToFiles(db: Database, user: string, tenantId: string, photo: string, store: StoreFile): Promise<string> {
  const row = await withTenant(db, user, tenantId, "blog:manage", async (tx) => (await tx.select({ mime: blogTeamPhotos.mime, bytes: blogTeamPhotos.bytes }).from(blogTeamPhotos)
    .where(and(eq(blogTeamPhotos.tenantId, tenantId), eq(blogTeamPhotos.id, photo))))[0]);
  if (!row) throw unavailable();
  const id = randomUUID(), name = `trip-photo-${id.slice(0, 8)}.${row.mime === "image/jpeg" ? "jpg" : row.mime.slice(6)}`;
  const upload = { name, mime: row.mime, size: row.bytes.length, checksum: createHash("sha256").update(row.bytes).digest("hex") };
  await store(fileKey(tenantId, id), upload, row.bytes);
  await withTenant(db, user, tenantId, "blog:manage", async (tx) => {
    await checkCapacity(tx, tenantId, "storageBytes", upload.size);
    await tx.insert(files).values({ ...upload, id, tenantId, key: fileKey(tenantId, id), ownerId: user, status: fileScanOn() ? "uploaded" : "ready" });
    // Taken back while the copy was being made: nothing is kept (the insert above is rolled back with this).
    const taken = await tx.update(blogTeamPhotos).set({ fileId: id }).where(and(eq(blogTeamPhotos.tenantId, tenantId), eq(blogTeamPhotos.id, photo))).returning({ id: blogTeamPhotos.id });
    if (!taken.length) throw unavailable();
  });
  // The copy is a new upload like any other: with the virus check on, only the check releases it (U01-13).
  await holdForScan(db, user, { ...upload, key: fileKey(tenantId, id) });
  return id;
}
