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

/** Records the current version of every text for this person; agreeing again changes nothing. */
export async function agreeToLegal(db: Database, userId: string): Promise<void> {
  // Named columns only: the app may not write the time, which is the database's.
  const rows = sql.join(legalIds.map((id) => sql`(${userId}, ${id}, ${legalDocuments[id].version})`), sql`, `);
  await withUser(db, userId, (tx) => tx.execute(sql`insert into legal_acceptances (user_id, document, version) values ${rows} on conflict do nothing`));
}
