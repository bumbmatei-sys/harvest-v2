import { constants, inflateSync } from "node:zlib";
import { and, eq, notInArray, sql } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { catalogLandings, files } from "../db/schema";
import { createStorageDeleter } from "./storage/s3-connection";

// "Look inside" (0401): the limits the server holds to, and removing the pictures when they are no longer shown.
export const sampleLimits = { pages: 3, bytes: 600_000 } as const;
/** At most three pages and never more than a third of the file, so a file under three pages has none. */
export const sampleAllowance = (pages: number) => Math.min(sampleLimits.pages, Math.floor(pages / 3));

const streamLimit = 8_000_000;
/** The page total a page-tree node states, or 0 for any other object. */
const treeCount = (object: string) => (/\/Type\s*\/Pages(?![A-Za-z])/.test(object) ? Number(/\/Count\s+(\d{1,6})/.exec(object)?.[1] ?? 0) : 0);

/**
 * How many pages a PDF has, read on the server without the reader library (it stays out of the server build): the largest total its page tree
 * states, also inside compressed object streams. 0 when that cannot be read (an encrypted or unusual file), which allows no pictures.
 */
export function pdfPageCount(data: Uint8Array): number {
  const text = Buffer.from(data).toString("latin1");
  if (!text.startsWith("%PDF-") || /\/Encrypt\s/.test(text)) return 0;
  let most = 0;
  for (const object of text.split("endobj")) {
    const at = object.indexOf("stream");
    most = Math.max(most, treeCount(at < 0 ? object : object.slice(0, at)));
    const first = Number(/\/First\s+(\d+)/.exec(object)?.[1] ?? 0);
    if (at < 0 || !first || !/\/Type\s*\/ObjStm/.test(object) || !/\/FlateDecode/.test(object)) continue;
    const from = at + (object[at + 6] === "\r" ? 8 : 7), to = object.lastIndexOf("endstream");
    try {
      const inside = inflateSync(Buffer.from(object.slice(from, to), "latin1"), { maxOutputLength: streamLimit, finishFlush: constants.Z_SYNC_FLUSH }).toString("latin1");
      // The stream's head lists "number offset" pairs; each object starts at its offset after it.
      const offsets = inside.slice(0, first).trim().split(/\s+/).map(Number).filter((_, index) => index % 2 === 1);
      offsets.forEach((offset, index) => { most = Math.max(most, treeCount(inside.slice(first + offset, index + 1 < offsets.length ? first + offsets[index + 1] : undefined))); });
    } catch { /* a stream that does not open states nothing */ }
  }
  return most;
}

// The pictures carry their own mark: the file status "sample", which only the server sets (claimSamplePicture). A file that is not "ready" is offered
// to no picker and served by no file address, so a picture can be nothing but a "Look inside" page, and clean-up never goes by name.

/** Deletes the records of marked pictures. One that something still points at stays, unseen: a refused delete never fails the caller's save. */
async function deleteSamples(tx: Transaction, tenant: string, ids: string[]) {
  const keys: string[] = [];
  for (const id of ids) {
    try {
      const removed = await tx.transaction((point) => point.delete(files).where(and(eq(files.tenantId, tenant), eq(files.id, id), eq(files.status, "sample"))).returning({ key: files.key }));
      keys.push(...removed.map((file) => file.key));
    } catch { /* still referenced: it stays private and unlisted */ }
  }
  return keys;
}

/** Takes the pictures off a product (all but `keep`) and deletes them. Returns the storage keys, to be removed once the transaction has committed. */
export async function discardSample(tx: Transaction, tenant: string, item: string, keep: string[] = []): Promise<string[]> {
  const where = and(eq(catalogLandings.tenantId, tenant), eq(catalogLandings.itemId, item));
  const [row] = await tx.select({ ids: catalogLandings.sampleFileIds }).from(catalogLandings).where(where);
  const gone = (row?.ids ?? []).filter((id) => !keep.includes(id));
  if (!gone.length) return [];
  if (!keep.length) await tx.update(catalogLandings).set({ sampleFileIds: [], sampleSourceId: null }).where(where);
  return deleteSamples(tx, tenant, gone);
}

/** Pictures from a switch-on that was never saved: marked, on no product, and older than an hour (so one being saved now stays). */
export async function discardStraySamples(tx: Transaction, tenant: string, keep: string[]): Promise<string[]> {
  const stray = await tx.select({ id: files.id }).from(files).where(and(eq(files.tenantId, tenant), eq(files.status, "sample"),
    sql`${files.createdAt} < now() - interval '1 hour'`, keep.length ? notInArray(files.id, keep) : undefined,
    sql`not exists (select 1 from catalog_landings l where l.tenant_id = ${files.tenantId} and ${files.id} = any (l.sample_file_ids))`)).limit(30);
  return deleteSamples(tx, tenant, stray.map((file) => file.id));
}

/** Best effort: without its record an object can no longer be reached. */
export async function dropObjects(keys: string[]) {
  if (!keys.length) return;
  try {
    const deleter = createStorageDeleter();
    for (const key of keys) await deleter.deleteObject(key).catch(() => undefined);
  } catch { /* storage is not configured */ }
}
