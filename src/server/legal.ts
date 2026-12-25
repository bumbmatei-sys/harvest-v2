import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { legalAcceptances } from "../db/schema";
import { legalDocuments, legalIds, type LegalId } from "../content/legal/documents";
import { withUser } from "./tenancy";

/** The texts this person has not agreed to in their current version. */
export function pendingLegal(db: Database, userId: string): Promise<LegalId[]> {
  return withUser(db, userId, async (tx) => {
    const agreed = new Set((await tx.select({ document: legalAcceptances.document, version: legalAcceptances.version }).from(legalAcceptances)
      .where(sql`${legalAcceptances.userId} = ${userId}`)).map((row) => `${row.document} ${row.version}`));
    return legalIds.filter((id) => !agreed.has(`${id} ${legalDocuments[id].version}`));
  });
}

/**
 * Records the versions this person was shown (all the current ones at sign-up); agreeing again changes nothing. Records nothing and answers false
 * when a shown version is no longer the current one: nobody agrees to a text they have not seen.
 */
export async function agreeToLegal(db: Database, userId: string, shown: readonly { id: LegalId; version: string }[] = legalIds.map((id) => ({ id, version: legalDocuments[id].version }))): Promise<boolean> {
  if (!shown.length || shown.some(({ id, version }) => legalDocuments[id].version !== version)) return false;
  // Named columns only: the app may not write the time, which is the database's.
  const rows = sql.join(shown.map(({ id, version }) => sql`(${userId}, ${id}, ${version})`), sql`, `);
  await withUser(db, userId, (tx) => tx.execute(sql`insert into legal_acceptances (user_id, document, version) values ${rows} on conflict do nothing`));
  return true;
}
