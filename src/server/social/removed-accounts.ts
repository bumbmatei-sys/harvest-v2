import { and, eq } from "drizzle-orm";
import { socialConnections } from "../../db/schema";
import type { Transaction } from "../../db/client";

/** The health code of an account this ministry removed itself. An account the provider reports as gone keeps its own code and stays listed. */
export const REMOVED_CODE = "removed_by_ministry";

/** Every account this ministry has removed. A post must not keep naming one: it is no longer listed, so nobody could take it off by hand. */
export async function removedAccounts(tx: Transaction, tenant: string): Promise<Set<string>> {
  const rows = await tx.select({ id: socialConnections.id }).from(socialConnections)
    .where(and(eq(socialConnections.tenantId, tenant), eq(socialConnections.healthCode, REMOVED_CODE)));
  return new Set(rows.map((row) => row.id));
}
