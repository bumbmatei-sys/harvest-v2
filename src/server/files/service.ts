import { message } from "../../i18n/messages";
import { pdfPageCount } from "../pdf-page-count";
import { checkCapacity } from "../plans";
import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { bioPages, blogAlbumPhotos, blogExternalAssets, blogPosts, campaignLinks, docAttachments, docPages, files } from "../../db/schema";
import { fileKey, publicFilePath, uploadInput, MAX_FILE_SIZE } from "../../lib/files";
import { parseRoleToken } from "../../lib/access-areas";
import { AccessError, can } from "../permissions";
import { withTenant } from "../tenancy";
import { likePattern } from "../crm-filters";
import { InvalidStoredFile, type ImageMime, type StorageAdapter } from "../storage/adapter";
import { workerSettings } from "../worker-settings";
import { noOpScanner, type FileScanner } from "./scanner";

type StoredFile = typeof files.$inferSelect;
function present(file: StoredFile) {
  return { id: file.id, name: file.name, mime: file.mime, size: file.size, status: file.status,
    visibility: file.visibility, createdAt: file.createdAt,
    publicUrl: file.visibility === "public" && file.status === "ready" ? publicFilePath(file.tenantId, file.id) : null,
  };
}
/** The Files right of the list below: owners, admins, members and viewers have it; a collaborator, guest or campaign guest only with a Files grant. */
function hasFilesRight(access: string) {
  const { role } = parseRoleToken(access);
  return (role !== "collaborator" && role !== "guest" && role !== "campaign_guest") || can(access, "office:files");
}
/**
 * Whether this person may open this one file. Knowing its id is not enough: they need the Files right, or it is their own upload, or it is public
 * anyway, or they reach it through something they may open. Row security decides which documents, links and posts they see. Read at each request,
 * so a lowered role is refused at the next one.
 */
async function mayRead(tx: Transaction, tenantId: string, access: string, userId: string, file: typeof files.$inferSelect) {
  if (hasFilesRight(access) || file.ownerId === userId || file.visibility === "public") return true;
  // Catalog managers attach any ready ministry file to a course or product (the same files their picker lists).
  if (can(access, "catalog:manage") && !file.socialUpload && file.status === "ready") return true;
  const some = async (rows: PromiseLike<unknown[]>) => (await rows).length > 0;
  // A document shared with them: its attachment or a page's cover.
  if (can(access, "docs:read") && (await some(tx.select({ id: docAttachments.docId }).from(docAttachments).where(and(eq(docAttachments.tenantId, tenantId), eq(docAttachments.fileId, file.id))).limit(1))
    || await some(tx.select({ id: docPages.id }).from(docPages).where(and(eq(docPages.tenantId, tenantId), sql`${docPages.style}->>'coverFileId' = ${file.id}`)).limit(1)))) return true;
  // A file of a project whose report they read.
  if (can(access, "campaigns:read") && await some(tx.select({ id: campaignLinks.id }).from(campaignLinks).where(and(eq(campaignLinks.tenantId, tenantId), eq(campaignLinks.fileId, file.id))).limit(1))) return true;
  // A picture of an article, or of the link page, they manage.
  if (can(access, "blog:manage") && (await some(tx.select({ id: blogPosts.id }).from(blogPosts).where(and(eq(blogPosts.tenantId, tenantId), or(eq(blogPosts.coverFileId, file.id), eq(blogPosts.shareFileId, file.id)))).limit(1))
    || await some(tx.select({ id: blogAlbumPhotos.fileId }).from(blogAlbumPhotos).where(and(eq(blogAlbumPhotos.tenantId, tenantId), eq(blogAlbumPhotos.fileId, file.id))).limit(1))
    || await some(tx.select({ id: blogExternalAssets.fileId }).from(blogExternalAssets).where(and(eq(blogExternalAssets.tenantId, tenantId), eq(blogExternalAssets.fileId, file.id))).limit(1)))) return true;
  return can(access, "bio:manage") && some(tx.select({ id: bioPages.tenantId }).from(bioPages).where(and(eq(bioPages.tenantId, tenantId),
    or(eq(bioPages.photoFileId, file.id), eq(bioPages.coverFileId, file.id), eq(bioPages.publishedPhotoFileId, file.id), eq(bioPages.publishedCoverFileId, file.id)))).limit(1));
}
function requireWriter(role: string) {
  if (!["owner", "admin", "member"].includes(role)) throw new AccessError(403, message("Errors.yourRoleCannotUploadFiles"));
}
/**
 * The workspace's newest 100 files. With `name`, only ready, non-social files whose name contains it (at most `limit`, default 5), so the phone search can find a file
 * older than the newest 100. `catalog` narrows it to what a course or download may use: ready files that are not social uploads (owners and admins can
 * read those rows, but the catalogue refuses them).
 */
export function listFiles(db: Database, userId: string, workspaceHint: string, { catalog = false, name, limit = 5 }: { catalog?: boolean; name?: string; limit?: number } = {}) {
  return withTenant(db, userId, z.uuid().parse(workspaceHint), "workspace:read", async (tx, tenantId, _role, access) => {
    // Founder decision (11 Dec): file metadata needs Files access. A collaborator or guest without it receives the neutral 404; owners, admins,
    // members and viewers keep their original access. The catalog picker list is also open to catalog managers, who attach files to items.
    if (!hasFilesRight(access) && !(catalog && can(access, "catalog:manage"))) throw new AccessError(404, message("Errors.fileNotFound"));
    const scope = name !== undefined ? and(eq(files.tenantId, tenantId), eq(files.socialUpload, false), eq(files.status, "ready"), ilike(files.name, likePattern(name)))
      : catalog ? and(eq(files.tenantId, tenantId), eq(files.socialUpload, false), eq(files.status, "ready")) : and(eq(files.tenantId, tenantId), ne(files.status, "sample"));
    const rows = await tx.select().from(files).where(scope).orderBy(desc(files.createdAt)).limit(name !== undefined ? limit : 100);
    return rows.map((file) => ({ ...present(file), canConfirm: file.ownerId === userId }));
  });
}
export function createUpload(db: Database, storage: StorageAdapter, userId: string, workspaceHint: string, raw: unknown) {
  const input = uploadInput.parse(raw);
  return withTenant(db, userId, z.uuid().parse(workspaceHint), "workspace:read", async (tx, tenantId, role) => {
    requireWriter(role);
    const id = randomUUID();
    const key = fileKey(tenantId, id);
    await checkCapacity(tx, tenantId, "storageBytes", input.size);
    const [file] = await tx.insert(files).values({ ...input, id, key, tenantId, ownerId: userId }).returning();
    return { file: present(file), upload: await storage.presignUpload(key, input) };
  });
}
export async function confirmUpload(db: Database, storage: StorageAdapter, userId: string, workspaceHint: string, fileId: string, scanner: FileScanner = noOpScanner) {
  z.uuid().parse(workspaceHint); z.uuid().parse(fileId);
  const requirePrivateScan = workerSettings.getStore()?.requirePrivateScan ??
    (process.env.FILES_REQUIRE_SCAN_PRIVATE !== undefined && process.env.FILES_REQUIRE_SCAN_PRIVATE !== "false");
  // Authorize and release the connection before reading R2. Objects are write-once;
  // the receipt update below only transitions a still-pending row.
  const pending = await withTenant(db, userId, workspaceHint, "workspace:read", async (tx, tenantId, role) => {
    requireWriter(role);
    const [file] = await tx.select().from(files).where(and(eq(files.tenantId, tenantId), eq(files.id, fileId)));
    if (!file || file.socialUpload) throw new AccessError(404, message("Errors.fileNotFound"));
    if (file.ownerId !== userId) throw new AccessError(403, message("Errors.onlyTheUploaderCanConfirmThisFile"));
    return file;
  });
  if (pending.status === "pending") {
    let status: "uploaded" | "quarantined" = "uploaded";
    try {
      const actual = await storage.inspect(pending.key, pending);
      if (actual.size !== pending.size || actual.mime !== pending.mime || actual.checksum !== pending.checksum) throw new InvalidStoredFile(message("Errors.uploadVerificationFailed"));
    } catch (error) {
      if (!(error instanceof InvalidStoredFile)) throw new AccessError(409, message("Errors.uploadIsUnavailableFinishUploadingAndRetryConfirmation"));
      status = "quarantined";
    }
    await withTenant(db, userId, workspaceHint, "workspace:read", async (tx, tenantId, role) => {
      requireWriter(role);
      await tx.update(files).set({ status, updatedAt: new Date() }).where(and(
        eq(files.id, fileId), eq(files.tenantId, tenantId), eq(files.ownerId, userId), eq(files.status, "pending"),
      ));
    });
  }
  // A public PDF's page line ("PDF · 24 pages") is read here on the server, before the row is locked. A count past the column's limit is unknown.
  let pageCount: number | null = null;
  if (pending.visibility === "public" && pending.mime === "application/pdf") {
    const body = await (await import("../storage")).openPrivateFile(pending.key).catch(() => null);
    const pages = body ? pdfPageCount(new Uint8Array(await new Response(body).arrayBuffer())) : 0;
    pageCount = pages >= 1 && pages <= 100_000 ? pages : null;
  }
  return withTenant(db, userId, workspaceHint, "workspace:read", async (tx, tenantId, role) => {
    requireWriter(role);
    const [file] = await tx.select().from(files).where(and(eq(files.tenantId, tenantId), eq(files.id, fileId))).for("update");
    if (!file || file.socialUpload) throw new AccessError(404, message("Errors.fileNotFound"));
    if (file.ownerId !== userId) throw new AccessError(403, message("Errors.onlyTheUploaderCanConfirmThisFile"));
    if (file.status !== "uploaded") return present(file);
    const verdict = await scanner.scan({ key: file.key, size: file.size, mime: file.mime, checksum: file.checksum });
    const status = verdict === "clean" || (verdict === "skipped" && file.visibility === "private" && !requirePrivateScan) ? "ready" : "quarantined";
    const [processed] = await tx.update(files).set({ status, pageCount, updatedAt: new Date() }).where(eq(files.id, fileId)).returning();
    return present(processed);
  });
}
export function fileDownload(db: Database, storage: StorageAdapter, userId: string, workspaceHint: string, fileId: string) {
  z.uuid().parse(fileId);
  return withTenant(db, userId, z.uuid().parse(workspaceHint), "workspace:read", async (tx, tenantId, _role, access) => {
    const [file] = await tx.select().from(files).where(and(eq(files.tenantId, tenantId), eq(files.id, fileId)));
    if (!file || !await mayRead(tx, tenantId, access, userId, file)) throw new AccessError(404, message("Errors.fileNotFound"));
    if (file.status !== "ready") throw new AccessError(409, message("Errors.thisFileIsNotAvailableForDownload"));
    if (file.visibility === "public") return { url: publicFilePath(tenantId, fileId), expiresIn: null };
    return { url: await storage.presignDownload(file.key, file.name), expiresIn: 60 };
  });
}
/** Where the server itself reads a picture from, for the address that hands its bytes to the page. The rights are the download's. */
export function filePicture(db: Database, storage: StorageAdapter, userId: string, workspaceHint: string, fileId: string) {
  z.uuid().parse(fileId);
  return withTenant(db, userId, z.uuid().parse(workspaceHint), "workspace:read", async (tx, tenantId, _role, access) => {
    const [file] = await tx.select().from(files).where(and(eq(files.tenantId, tenantId), eq(files.id, fileId)));
    if (!file || !await mayRead(tx, tenantId, access, userId, file) || !["image/jpeg", "image/png", "image/webp"].includes(file.mime)) throw new AccessError(404, message("Errors.fileNotFound"));
    if (file.status !== "ready" || file.size > MAX_FILE_SIZE) throw new AccessError(409, message("Errors.thisFileIsNotAvailableForDownload"));
    return { url: await storage.presignDownload(file.key, file.name), mime: file.mime, size: file.size };
  });
}
/** Deliberately anonymous: the RLS exception exposes only this one ready public file. */
export function publicDownload(db: Database, storage: StorageAdapter, workspaceHint: string, fileId: string) {
  z.uuid().parse(workspaceHint); z.uuid().parse(fileId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.public_file_id', ${fileId}, true), set_config('app.public_file_tenant_id', ${workspaceHint}, true)`);
    const [file] = await tx.select().from(files).where(and(eq(files.id, fileId), eq(files.tenantId, workspaceHint), eq(files.visibility, "public"), eq(files.status, "ready")));
    if (!file) throw new AccessError(404, message("Errors.fileNotFound"));
    return storage.presignDownload(file.key, file.name, ["image/jpeg", "image/png", "image/webp"].includes(file.mime) ? { inlineImage: file.mime as ImageMime } : undefined);
  });
}
