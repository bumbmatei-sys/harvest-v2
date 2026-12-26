import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { runtimeEnv } from "../../lib/env";
import { openPrivateFile } from "../storage";
import { createStorageDeleter } from "../storage/s3-connection";
import { withUser } from "../tenancy";
import { workerSettings } from "../worker-settings";
import type { ScanInput } from "./scanner";

/**
 * U01-13: the virus check. With the switch on, a stored upload stays `uploaded` ("being checked") until a signed answer releases or blocks it, and
 * `file_scan_answer` is the only thing that makes it ready. The only scanner is a PRETEND one, so the switch is refused on staging and production.
 */
export function fileScanOn(env: Record<string, string | undefined> = runtimeEnv()) {
  return env.HARVEST_FILE_SCAN === "test" && env.HARVEST_ENV !== "staging" && env.HARVEST_ENV !== "production" && env.NODE_ENV !== "production";
}

const answer = z.strictObject({
  key: z.string().min(1).max(500), checksum: z.string().min(1).max(200), verdict: z.enum(["clean", "infected"]), receipt: z.string().min(1).max(200),
  at: z.number().int(),
});
export type ScanAnswer = z.infer<typeof answer>;
const secret = () => {
  const root = runtimeEnv().BETTER_AUTH_SECRET;
  if (!root) throw new Error("FILE_SCAN_CONFIGURATION_REQUIRED");
  return createHmac("sha256", root).update("file-scan-answer").digest();
};
export const signAnswer = (body: string) => createHmac("sha256", secret()).update(body).digest("hex");
/** The answer in a signed body, or null when the signature or its five minutes do not hold. */
export function verifiedAnswer(body: string, signature: string, now = Date.now()): ScanAnswer | null {
  const expected = Buffer.from(signAnswer(body)), given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let parsed;
  try { parsed = answer.safeParse(JSON.parse(body)); } catch { return null; }
  return parsed.success && Math.abs(now - parsed.data.at) <= 300_000 ? parsed.data : null;
}

export type Query = (statement: string, values: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
async function deleteObject(key: string) {
  const scope = workerSettings.getStore();
  if (scope) await (scope.bucket as unknown as { delete(key: string): Promise<void> }).delete(key);
  else await createStorageDeleter().deleteObject(key);
}
/** Removes blocked objects from storage. A failure leaves the row to be tried again. */
export async function dropBlocked(query: Query, key: string | null = null, remove = deleteObject) {
  const { rows } = await query("select public.file_scan_to_delete($1, 20) as key", [key]);
  for (const row of rows) {
    try { await remove(row.key as string); } catch { continue; }
    await query("select public.file_scan_deleted($1)", [row.key]);
  }
}
export async function applyAnswer(query: Query, given: ScanAnswer, remove = deleteObject) {
  const { rows: [row] } = await query("select public.file_scan_answer($1, $2, $3, $4) as outcome", [given.key, given.checksum, given.verdict, given.receipt]);
  if (row.outcome === "blocked") await dropBlocked(query, given.key, remove);
  return row.outcome as "clean" | "blocked" | "repeat" | "ignored" | "unknown";
}
/** The app's own connection as a `Query`; the functions it names check their arguments themselves. */
export const appQuery = (db: Database): Query => async (statement, values) => {
  const parts = statement.split(/\$\d+/);
  return db.execute(sql.join(parts.flatMap((part, i) => (i < values.length ? [sql.raw(part), sql`${values[i]}`] : [sql.raw(part)])), sql``)) as unknown as ReturnType<Query>;
};

/**
 * The pretend scanner. The test file's own content chooses what it says: `harvest-scan:infected`, `harvest-scan:silent` (no answer), `harvest-scan:error`,
 * anything else is clean. Its answer is signed and checked exactly as a real one would be.
 */
export async function pretendSubmit(file: { key: string; checksum: string }, read: (key: string) => Promise<string> = readText) {
  const content = await read(file.key);
  if (content.includes("harvest-scan:error")) throw new Error("FILE_SCAN_UNAVAILABLE");
  if (content.includes("harvest-scan:silent")) return null;
  const body = JSON.stringify({ key: file.key, checksum: file.checksum, verdict: content.includes("harvest-scan:infected") ? "infected" : "clean", receipt: randomUUID(), at: Date.now() });
  return { body, signature: signAnswer(body) };
}
async function readText(key: string) {
  const body = await openPrivateFile(key);
  if (!body) throw new Error("FILE_SCAN_UNAVAILABLE");
  return Buffer.from(await new Response(body).arrayBuffer()).toString("latin1");
}

/** One submission. No answer or an error leaves the file closed; the worker asks again. */
export async function submitForScan(query: Query, file: { key: string; checksum: string }, submit = pretendSubmit, remove = deleteObject) {
  try {
    const signed = await submit(file);
    const given = signed && verifiedAnswer(signed.body, signed.signature);
    if (given) await applyAnswer(query, given, remove);
  } catch { /* stays "being checked" */ }
}

/** The worker's pass: give up after seven days, ask again what is due, remove what is blocked. */
export async function runFileScans(query: Query, submit = pretendSubmit, remove = deleteObject) {
  await query("select public.file_scan_expire($1)", [100]);
  const { rows } = await query("select object_key, checksum from public.file_scan_due($1)", [20]);
  for (const row of rows) await submitForScan(query, { key: row.object_key as string, checksum: row.checksum as string }, submit, remove);
  await dropBlocked(query, null, remove);
}

/**
 * Every upload path asks this once its bytes are stored and inspected. False: the switch is off and the path's own rule stands. True: the file is the
 * check's now; the caller reads its row again and changes no status.
 */
export async function holdForScan(db: Database, user: string, file: ScanInput) {
  if (!fileScanOn()) return false;
  const { rows: [row] } = await withUser(db, user, (tx) => tx.execute<{ held: boolean }>(sql`select public.file_scan_open(${file.key}) as held`));
  if (!row.held) throw new Error("FILE_SCAN_NOT_OPENED");
  await submitForScan(appQuery(db), file);
  return true;
}
