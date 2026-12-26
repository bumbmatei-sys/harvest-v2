import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { auditLogs, communities, communityPictureFiles } from "../db/schema";
import { message } from "../i18n/messages";
import { uuidInput } from "../lib/contact-input";
import { communityUploadInput } from "../lib/forum";
import { communityUploadReleased } from "./community-files";
import { refreshDiscoverListing } from "./discover/refresh";
import { inspectCommunityUpload } from "./files/community-upload-verification";
import { holdForScan } from "./files/scan-gate";
import { noOpScanner, type FileScanner } from "./files/scanner";
import { AccessError } from "./permissions";
import type { StorageAdapter } from "./storage/adapter";
import { checkCapacity } from "./plans";
import { withTenant } from "./tenancy";
import { screensOpen } from "./staging-screens";

/**
 * A community's optional square picture (0188), shown on the phone Home tiles and the community lists; initials stand in without one. The
 * upload steps are the event cover's (signed slot, byte inspection, scan, then choose), so the shared cover picker drives them unchanged.
 * Owners and admins (communities:manage) upload and choose; every member who may read communities sees it.
 */
type Storage = () => StorageAdapter;
type Scope = { tenantId: string; communityId: string };
type FileRow = typeof communityPictureFiles.$inferSelect;
const uploadInput = communityUploadInput.refine((input) => input.kind === "cover");
const pictureInput = z.object({ fileId: z.uuid().nullable(), version: z.number().int().min(1).max(2147483646) }).strict();
const missing = () => new AccessError(404, message("Errors.fileNotFound"));
const summary = ({ id, name, mime, size, status }: FileRow) => ({ id, name, mime, size, status, kind: "cover" as const });
const parse = (scope: Scope) => ({ tenant: uuidInput.parse(scope.tenantId), community: uuidInput.parse(scope.communityId) });

async function community(tx: Transaction, tenantId: string, id: string) {
  const [row] = await tx.select({ id: communities.id, version: communities.version, pictureFileId: communities.pictureFileId, coverFileId: communities.coverFileId }).from(communities)
    .where(and(eq(communities.tenantId, tenantId), eq(communities.id, id)));
  if (!row) throw new AccessError(404, message("Errors.communityNotFound"));
  return row;
}
async function fileOf(tx: Transaction, tenantId: string, communityId: string, id: string, uploader?: string) {
  const [file] = await tx.select().from(communityPictureFiles).where(and(eq(communityPictureFiles.tenantId, tenantId), eq(communityPictureFiles.communityId, communityId),
    eq(communityPictureFiles.id, id), isNull(communityPictureFiles.retiredAt), ...(uploader ? [eq(communityPictureFiles.uploaderId, uploader)] : [])));
  if (!file) throw missing();
  return file;
}

/** Starts an upload: records the file as pending and returns a signed slot for the bytes. */
export async function createCommunityPictureUpload(db: Database, user: string, scope: Scope, raw: unknown, storage: Storage) {
  const input = uploadInput.parse(raw), { tenant, community: communityId } = parse(scope);
  const file = await withTenant(db, user, tenant, "communities:manage", async (tx, tenantId) => {
    await community(tx, tenantId, communityId);
    await checkCapacity(tx, tenantId, "storageBytes", input.size);
    const id = randomUUID();
    const [row] = await tx.insert(communityPictureFiles).values({ id, tenantId, communityId, uploaderId: user, key: `workspaces/${tenantId}/communities/${communityId}/picture/${id}`,
      name: input.name, mime: input.mime as FileRow["mime"], size: input.size, checksum: input.checksum }).returning();
    return row;
  });
  return { file: summary(file), upload: await storage().presignUpload(file.key, { ...input, visibility: "private" }) };
}

/** Verifies the stored bytes, then scans them. Safe to repeat. A skipped scan releases an image outside production only. */
export async function confirmCommunityPictureUpload(db: Database, user: string, scope: Scope, fileId: string, storage: Storage,
  scanner: FileScanner = noOpScanner, env: Record<string, string | undefined> = process.env) {
  const { tenant, community: communityId } = parse(scope), id = uuidInput.parse(fileId);
  const read = () => withTenant(db, user, tenant, "communities:manage", (tx, tenantId) => fileOf(tx, tenantId, communityId, id, user));
  const move = (status: FileRow["status"]) => withTenant(db, user, tenant, "communities:manage", async (tx, tenantId) => {
    await fileOf(tx, tenantId, communityId, id, user);
    const [row] = await tx.update(communityPictureFiles).set({ status }).where(and(eq(communityPictureFiles.tenantId, tenantId), eq(communityPictureFiles.id, id))).returning();
    return row;
  });
  let file = await read();
  if (file.status === "pending") file = await move(await inspectCommunityUpload(storage(), file));
  if (file.status === "uploaded" && await holdForScan(db, user, file)) file = await read();
  else if (file.status === "uploaded") {
    const verdict = await scanner.scan({ key: file.key, mime: file.mime, size: file.size, checksum: file.checksum });
    if (verdict !== "skipped" || screensOpen(env)) file = await move(communityUploadReleased(verdict, env) ? "ready" : "quarantined");
  }
  return summary(file);
}

type Slot = "pictureFileId" | "coverFileId";
const column = { pictureFileId: communities.pictureFileId, coverFileId: communities.coverFileId } as const;
const audit = { pictureFileId: "community.picture", coverFileId: "community.cover" } as const;
/** Chooses a ready file as the picture (or, for the hero, the cover), or clears it. The community version must be current; the replaced file is retired. Audited. */
async function setImage(slot: Slot, db: Database, user: string, scope: Scope, raw: unknown) {
  const { fileId, version } = pictureInput.parse(raw), { tenant, community: communityId } = parse(scope);
  return withTenant(db, user, tenant, "communities:manage", async (tx, tenantId) => {
    const current = await community(tx, tenantId, communityId), held = current[slot];
    if (current.version !== version) {
      // A repeated request after a lost response answers with the state it already made.
      if (current.version === version + 1 && held === fileId) return { coverFileId: held, version: current.version };
      throw new AccessError(409, message("Errors.communityChanged"));
    }
    if (held === fileId) return { coverFileId: held, version: current.version };
    if (fileId) {
      const file = await fileOf(tx, tenantId, communityId, fileId);
      if (file.status !== "ready") throw new AccessError(409, message("Errors.thisRecordChangedReloadAndTryAgain"));
    }
    const [row] = await tx.update(communities).set({ [slot]: fileId, version: version + 1, updatedAt: new Date() })
      .where(and(eq(communities.tenantId, tenantId), eq(communities.id, communityId), eq(communities.version, version)))
      .returning({ chosen: column[slot], version: communities.version });
    if (!row) throw new AccessError(409, message("Errors.communityChanged"));
    if (held) await tx.update(communityPictureFiles).set({ retiredAt: new Date() })
      .where(and(eq(communityPictureFiles.tenantId, tenantId), eq(communityPictureFiles.id, held), isNull(communityPictureFiles.retiredAt)));
    // The picture is a public Discover field: a new one sends an approved listing back to review (refresh compares the reviewed fields). The cover is member-only.
    if (slot === "pictureFileId") await refreshDiscoverListing(tx, tenantId, "community", communityId);
    await tx.insert(auditLogs).values({ tenantId, actorId: user, action: audit[slot], targetId: communityId, metadata: { version: String(row.version), cleared: String(fileId === null) } });
    return { coverFileId: row.chosen, version: row.version };
  });
}
export const setCommunityPicture = (db: Database, user: string, scope: Scope, raw: unknown) => setImage("pictureFileId", db, user, scope, raw);
/** The hero cover (0253): chosen like the picture, through its own routes; members read it, the public page and Discover do not. */
export const setCommunityCover = (db: Database, user: string, scope: Scope, raw: unknown) => setImage("coverFileId", db, user, scope, raw);

/** The current picture's (or cover's) storage object, for anyone who may read the ministry's communities; 404 when none is set. */
async function currentImage(slot: Slot, db: Database, user: string, scope: Scope) {
  const { tenant, community: communityId } = parse(scope);
  return withTenant(db, user, tenant, "communities:read", async (tx, tenantId) => {
    const held = (await community(tx, tenantId, communityId))[slot];
    if (!held) throw missing();
    const file = await fileOf(tx, tenantId, communityId, held);
    if (file.status !== "ready") throw missing();
    return file;
  });
}
const currentPicture = (db: Database, user: string, scope: Scope) => currentImage("pictureFileId", db, user, scope);

/** A one-minute signed address for the editor's preview (the cover picker's GET). */
export async function getCommunityPictureUrl(db: Database, user: string, scope: Scope, storage: Storage) {
  const file = await currentPicture(db, user, scope);
  return { url: await storage().presignDownload(file.key, file.name, { inlineImage: file.mime }), expiresIn: 60 };
}

/**
 * The picture as an image address for lists (`<img src>`): a redirect to a one-minute signed address. Lists add `?v=<file id>`, so a new
 * picture is a new address; the browser keeps a redirect only briefly and privately.
 */
export async function communityPictureRedirect(db: Database, user: string, scope: Scope, storage: Storage) {
  const { url } = await getCommunityPictureUrl(db, user, scope, storage);
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=45" } });
}

/** The image address lists use for a community picture, or null when it has none (initials then). */
export const communityPictureSrc = (tenantId: string, communityId: string, pictureFileId: string | null) =>
  pictureFileId ? `/api/workspaces/${tenantId}/communities/${communityId}/picture?v=${pictureFileId}` : null;


/** A one-minute signed address for the editor's cover preview (the cover picker's GET). */
export async function getCommunityCoverUrl(db: Database, user: string, scope: Scope, storage: Storage) {
  const file = await currentImage("coverFileId", db, user, scope);
  return { url: await storage().presignDownload(file.key, file.name, { inlineImage: file.mime }), expiresIn: 60 };
}
export async function communityCoverRedirect(db: Database, user: string, scope: Scope, storage: Storage) {
  const { url } = await getCommunityCoverUrl(db, user, scope, storage);
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=45" } });
}
