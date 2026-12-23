import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client";

// U01-12. The public health answer: can this copy reach its database. Nothing about versions, hosts or errors leaves the server.
// An answer is reused for a minute, which saves only this statement: on the Worker every request opens its database connection before the
// route runs, so each call still reaches the database (and wakes it), and with the database down that step answers 503 first, with no body.
const EVERY_MS = 60_000, TIMEOUT_MS = 5_000;
// Only settled answers are kept. A pending probe belongs to the request that started it: if that caller goes away it may never settle, and
// nobody else must be waiting on it.
let last: { at: number; ok: boolean } | null = null;

async function probe(database: () => Database) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(() => database().execute(sql`select 1`)),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("HEALTH_TIMEOUT")), TIMEOUT_MS); }),
    ]);
    return true;
  } catch {
    console.error("health_check_failed");
    return false;
  } finally { clearTimeout(timer); }
}

export async function healthy(database: () => Database, now = Date.now()) {
  if (last && now - last.at < EVERY_MS) return last.ok;
  const ok = await probe(database);
  last = { at: now, ok };
  return ok;
}
export const forgetHealth = () => { last = null; };
