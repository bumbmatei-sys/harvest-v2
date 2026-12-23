import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";

// The restore record's own cipher and key, used for nothing else: it cannot open any person's stored details.
export const journalRow = z.object({ seq: z.number().int(), kind: z.string(), tenant_id: z.string().nullable(), scope_id: z.string().nullable(),
  subject_id: z.string(), into_id: z.string().nullable(), purpose: z.string().nullable(), channel: z.string().nullable(), day: z.iso.date() });
export type JournalRow = z.infer<typeof journalRow>;
// `exportedAt` is stamped when the rows are taken, after they were committed: a copy restored to a later moment already holds them.
export const batch = z.object({ epoch: z.uuid(), exportedAt: z.iso.datetime(), rows: z.array(journalRow) });
export type JournalBatch = z.infer<typeof batch>;

/** 32 bytes as 64 hexadecimal characters. */
export function journalKey(env: Record<string, string | undefined> = process.env): Buffer {
  const value = env.RESTORE_JOURNAL_KEY;
  if (!value || !/^[0-9a-f]{64}$/i.test(value)) throw new Error("RESTORE_JOURNAL_KEY_REQUIRED");
  return Buffer.from(value, "hex");
}
// The object's name is authenticated with it, so one object cannot be passed off as another.
export function sealBatch(key: Buffer, name: string, content: JournalBatch): Buffer {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(name));
  const sealed = Buffer.concat([cipher.update(JSON.stringify(content), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]);
}
export function openBatch(key: Buffer, name: string, bytes: Buffer): JournalBatch {
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(name));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return batch.parse(JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8")));
}
