import { sql, type SQL } from "drizzle-orm";
import type { Database } from "../../src/db/client";

const undo = Symbol("undo");

/**
 * One database function call as the application login, with the signed-in person and current ministry set as given, then undone. For proving what a
 * function answers to someone who is not of the ministry it names; every such answer needs a control, the same call by someone who is.
 */
export async function callAs<T = Record<string, unknown>>(db: Database, who: { user: string; ministry?: string; settings?: Record<string, string> }, query: SQL): Promise<T[]> {
  let rows: T[] = [];
  try {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.user_id', ${who.user}, true), set_config('app.tenant_id', ${who.ministry ?? ""}, true)`);
      for (const [name, value] of Object.entries(who.settings ?? {})) await tx.execute(sql`select set_config(${name}, ${value}, true)`);
      rows = (await tx.execute(query)).rows as T[];
      throw undo;
    });
  } catch (error) { if (error !== undo) throw error; }
  return rows;
}
