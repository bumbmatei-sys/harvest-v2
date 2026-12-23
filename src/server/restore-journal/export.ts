import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import type { Pool } from "pg";
import { connectStorage } from "../storage/s3-connection";
import { batch, sealBatch } from "./crypto";

// U01-11: takes the restore record out of the database. An object is encrypted with a key kept only for this, is never overwritten, and its
// rows are deleted from the database in the same transaction that stored it. A failed upload leaves the rows where they were.

/** Where objects go. `put` must refuse a name that exists. */
export type JournalStore = { put(name: string, bytes: Buffer): Promise<void> };

/** A folder, for drills and for a restore that works from downloaded objects. An object's upload time is its file's. */
export function directoryStore(root: string) {
  return {
    async put(name: string, bytes: Buffer) {
      await mkdir(dirname(join(root, name)), { recursive: true });
      await writeFile(join(root, name), bytes, { flag: "wx" });
    },
    get: (name: string) => readFile(join(root, name)),
    async list() {
      const names = (await readdir(root, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1));
      return Promise.all(names.map(async (name) => ({ name, uploadedAt: (await stat(join(root, name))).mtime })));
    },
  };
}

/** A bucket of its own, with a credential that can only add objects. The bucket and its 30-day expiry rule are the founder's to create. */
export function bucketStore(env: Record<string, string | undefined> = process.env): JournalStore {
  const value = (name: string) => {
    const set = env[`RESTORE_JOURNAL_S3_${name}`];
    if (!set) throw new Error("RESTORE_JOURNAL_STORE_REQUIRED");
    return set;
  };
  const bucket = value("BUCKET");
  const client = connectStorage({ endpoint: value("ENDPOINT"), bucket, region: value("REGION"), accessKeyId: value("ACCESS_KEY_ID"), secretAccessKey: value("SECRET_ACCESS_KEY") });
  return { async put(name, bytes) {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: name, Body: bytes, IfNoneMatch: "*" }), { abortSignal: AbortSignal.timeout(30_000) });
  } };
}

export async function exportJournal(pool: Pick<Pool, "connect">, store: JournalStore, key: Buffer, limit = 1000) {
  const client = await pool.connect();
  try {
    let exported = 0;
    for (;;) {
      await client.query("begin");
      const { rows: [{ claim }] } = await client.query<{ claim: unknown }>("select public.restore_journal_claim($1) as claim", [limit]);
      const content = batch.parse({ ...(claim as object), exportedAt: new Date().toISOString() });
      if (!content.rows.length) { await client.query("commit"); return { exported }; }
      // A retry after a lost commit stores the same rows again under a new name: replay treats a second copy as already done.
      const name = `${content.epoch}/${content.rows[0].seq}-${content.rows[content.rows.length - 1].seq}-${randomUUID()}.bin`;
      await store.put(name, sealBatch(key, name, content));
      await client.query("select public.restore_journal_confirm($1::bigint[])", [content.rows.map((row) => row.seq)]);
      await client.query("commit");
      exported += content.rows.length;
    }
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally { client.release(); }
}
