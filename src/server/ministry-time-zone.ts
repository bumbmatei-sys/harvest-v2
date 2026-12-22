import { eq } from "drizzle-orm";
import type { Transaction } from "../db/client";
import { workspaces } from "../db/schema";
import { timeZoneOrDefault } from "../lib/time-zone";

/** The ministry's own IANA time zone (Settings), the one Home uses: tasks and deals are saved, filtered and shown in it. UTC when unset. */
export async function ministryTimeZone(tx: Transaction, tenantId: string): Promise<string> {
  const [row] = await tx.select({ timeZone: workspaces.timeZone }).from(workspaces).where(eq(workspaces.tenantId, tenantId));
  return timeZoneOrDefault(row?.timeZone);
}
