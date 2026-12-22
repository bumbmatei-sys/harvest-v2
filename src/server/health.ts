import "server-only";
import { sql } from "drizzle-orm";
import type { Database } from "../db/client";

// U01-12. The public health answer: can this copy reach its database. One trivial statement at most once a minute per running copy, however
// often it is asked, and nothing about versions, hosts or errors leaves the server.
const EVERY_MS = 60_000, TIMEOUT_MS = 5_000;
let last: { at: number; ok: Promise<boolean> } | null = null;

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

export function healthy(database: () => Database, now = Date.now()) {
  if (!last || now - last.at >= EVERY_MS) last = { at: now, ok: probe(database) };
  return last.ok;
}
export const forgetHealth = () => { last = null; };
