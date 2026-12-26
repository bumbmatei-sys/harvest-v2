import "server-only";
import { getDb } from "@/db/client";
import { AccessError } from "@/server/permissions";

/** A wrong, old or finished link is the same answer: not available. */
export async function orNull<T>(read: (db: ReturnType<typeof getDb>) => Promise<T>): Promise<T | null> {
  try { return await read(getDb()); } catch (error) { if (error instanceof AccessError) return null; throw error; }
}
