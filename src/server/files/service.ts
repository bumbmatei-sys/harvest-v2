import { message } from "../../i18n/messages";
import { parseRoleToken } from "../../lib/access-areas";
import { pdfPageCount } from "../pdf-page-count";
import { checkCapacity } from "../plans";
import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../../db/client";
import { audit } from "../audit";
import { files } from "../../db/schema";
import { fileKey, publicFilePath, uploadInput, MAX_FILE_SIZE } from "../../lib/files";
import { hasFilesRight, mayRead } from "./read-right";
import { AccessError, can } from "../permissions";
import { withTenant } from "../tenancy";
import { likePattern } from "../crm-filters";
import { InvalidStoredFile, type ImageMime, type StorageAdapter } from "../storage/adapter";
import { workerSettings } from "../worker-settings";
import { fileScanOn, holdForScan } from "./scan-gate";
import { noOpScanner, type FileScanner } from "./scanner";

type StoredFile = typeof files.$inferSelect;
function present(file: StoredFile) {
  return { id: file.id, name: file.name, mime: file.mime, size: file.size, status: file.status,
    visibility: file.visibility, createdAt: file.createdAt,
    checking: file.status === "uploaded" && fileScanOn(),
    publicUrl: file.visibility === "public" && file.status === "ready" ? publicFilePath(file.tenantId, file.id) : null,
  };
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
  return withTenant(db, userId, z.uuid().parse(workspaceHint), "workspace:read", async (tx, tenantId, role, access) => {
    // Founder decision (11 Dec): file metadata needs Files access. A collaborator or guest without it receives the neutral 404; owners, admins,
    // members and viewers keep their original access. The catalog picker list is also open to catalog managers, who attach files to items.
    if (!hasFilesRight(access) && !(catalog && can(access, "catalog:manage"))) throw new AccessError(404, message("Errors.fileNotFound"));
    const scope = name !== undefined ? and(eq(files.tenantId, tenantId), eq(files.socialUpload, false), eq(files.status, "ready"), ilike(files.name, likePattern(name)))
      : catalog ? and(eq(files.tenantId, tenantId), eq(files.socialUpload, false), eq(files.status, "ready")) : and(eq(files.tenantId, tenantId), ne(files.status, "sample"), ne(files.status, "deleted"));
    // With the virus check on, a file not released is its uploader's and the owners' to see.
    const seen = fileScanOn() && role !== "owner" && role !== "admin" ? and(scope, or(eq(files.status, "ready"), eq(files.ownerId, userId))) : scope;
    const rows = await tx.select().from(files).where(seen).orderBy(desc(files.createdAt)).limit(name !== undefined ? limit : 100);
    return rows.map((file) => ({ ...present(file), canConfirm: file.ownerId === userId, canDelete: canDelete(file, userId, access) }));
  });
}
/** The uploader (while their role may still add files), and people with the right to manage Files. */
const canDelete = (file: StoredFile, userId: string, access: string) => can(access, "office:files") || (file.ownerId === userId && ["owner", "admin", "member"].includes(parseRoleToken(access).role));

export type FileUseKind = "lesson" | "course" | "product" | "article" | "public_page" | "link_page" | "newsletter" | "project" | "service" | "doc" | "private_doc" | "post" | "auto_reply" | "reply";
export type FileUses = { uses: { kind: FileUseKind; name: string }[]; holders: number };

async function deletable(tx: Transaction, tenantId: string, userId: string, access: string, fileId: string) {
  const [file] = await tx.select().from(files).where(and(eq(files.tenantId, tenantId), eq(files.id, fileId))).for("update");
  if (!file || file.status === "deleted" || file.status === "sample") throw new AccessError(404, message("Errors.fileNotFound"));
  if (!canDelete(file, userId, access)) throw new AccessError(403, message("Errors.youDoNotHavePermissionToDoThat"));
  return file;
}
async function usesOf(tx: Transaction, fileId: string): Promise<FileUses> {
  const { rows } = await tx.execute<{ kind: FileUseKind; name: string; holders: number }>(sql`select kind, name, holders from public.file_uses(${fileId}::uuid)`);
  const seen = new Map(rows.map((row) => [`${row.kind}:${row.name}`, { kind: row.kind, name: row.name }]));
  return { uses: [...seen.values()], holders: Math.max(0, ...rows.map((row) => Number(row.holders))) };
}
/** What the confirm window says before a delete: where the file is used, and how many people have a product or course that uses it. */
export function fileUses(db: Database, userId: string, workspaceHint: string, fileId: string) {
  z.uuid().parse(fileId);
  return withTenant(db, userId, z.uuid().parse(workspaceHint), "workspace:read", async (tx, tenantId, _role, access) => {
    await deletable(tx, tenantId, userId, access, fileId);
    return usesOf(tx, fileId);
  });
}
/** Takes the file out of Files: no more access or counting at once; the stored object is erased by the clean-up job 30 days later. */
export function deleteFile(db: Database, userId: string, workspaceHint: string, fileId: string) {
  z.uuid().parse(fileId);
  return withTenant(db, userId, z.uuid().parse(workspaceHint), "workspace:read", async (tx, tenantId, _role, access) => {
    const file = await deletable(tx, tenantId, userId, access, fileId);
    const { uses, holders } = await usesOf(tx, fileId);
    if (holders > 0) throw new AccessError(409, message("Errors.peopleHaveThisFile"), { reason: "held", holders });
    await tx.update(files).set({ status: "deleted", visibility: "private", deletedAt: new Date(), updatedAt: new Date() }).where(and(eq(files.tenantId, tenantId), eq(files.id, fileId)));
    await audit(tx, tenantId, userId, "file.delete", fileId, { name: file.name, places: String(uses.length) });
    return { deleted: true };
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
  // A PDF's page line ("PDF · 24 pages", on a public PDF and on a product's files) is read here on the server, before the row is locked. A count past
  // the column's limit is unknown.
  let pageCount: number | null = null;
  if (pending.mime === "application/pdf") {
    const body = await (await import("../storage")).openPrivateFile(pending.key).catch(() => null);
    const pages = body ? pdfPageCount(new Uint8Array(await new Response(body).arrayBuffer())) : 0;
    pageCount = pages >= 1 && pages <= 100_000 ? pages : null;
  }
  // With the virus check on, the check alone releases or blocks: the row is only read again here (and keeps the page count it just learnt).
  const held = fileScanOn() ? await withTenant(db, userId, workspaceHint, "workspace:read", async (tx, tenantId, role) => {
    requireWriter(role);
    const [file] = await tx.update(files).set({ pageCount, updatedAt: new Date() }).where(and(eq(files.id, fileId), eq(files.tenantId, tenantId), eq(files.ownerId, userId), eq(files.status, "uploaded"))).returning();
    return file;
  }) : undefined;
  if (held) await holdForScan(db, userId, held);
  return withTenant(db, userId, workspaceHint, "workspace:read", async (tx, tenantId, role) => {
    requireWriter(role);
    const [file] = await tx.select().from(files).where(and(eq(files.tenantId, tenantId), eq(files.id, fileId))).for("update");
    if (!file || file.socialUpload) throw new AccessError(404, message("Errors.fileNotFound"));
    if (file.ownerId !== userId) throw new AccessError(403, message("Errors.onlyTheUploaderCanConfirmThisFile"));
    if (file.status !== "uploaded" || fileScanOn()) return present(file);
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
