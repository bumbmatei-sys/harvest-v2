import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, Transaction } from "../db/client";
import { requestRepeats as repeats } from "../db/schema";
import { message } from "../i18n/messages";
import { workFingerprint } from "./jobs/primitives";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

/**
 * Makes something once per filled-in form (docs/plans/done-twice.md). The form sends one key with every press until it is answered; a repeat gets the first
 * result. Call it inside the ministry's transaction, around the insert: the key and what it made are stored together, or neither is. A second press while
 * the first is still saving waits for it. The same key with other details is refused.
 */
export async function once<T extends { id: string }>(tx: Transaction, scope: { tenantId: string; userId: string; kind: string; key: unknown; input: Record<string, unknown> },
  make: () => Promise<T>, /** Whether what an earlier press made is still there; one deleted meanwhile is made again. */ stands?: (id: string) => Promise<boolean>): Promise<T> {
  if (scope.key === null || scope.key === undefined) return make();
  const key = z.uuid().safeParse(scope.key);
  if (!key.success) throw new AccessError(400, message("Errors.checkTheSuppliedDetails"));
  const fingerprint = workFingerprint(scope.kind, scope.input);
  await tx.execute(sql`select public.request_repeats_clear()`);
  const own = and(eq(repeats.tenantId, scope.tenantId), eq(repeats.userId, scope.userId), eq(repeats.key, key.data));
  // Written out: the app may set neither the result nor the time when it claims a key.
  const { rows: [claimed] } = await tx.execute(sql`insert into request_repeats (tenant_id, user_id, key, kind, fingerprint)
    values (${scope.tenantId}, ${scope.userId}, ${key.data}, ${scope.kind}, ${fingerprint}) on conflict do nothing returning key`);
  if (!claimed) {
    const [first] = await tx.select({ fingerprint: repeats.fingerprint, resultId: repeats.resultId }).from(repeats).where(own).for("update");
    if (!first?.resultId || first.fingerprint !== fingerprint) throw new AccessError(409, message("SaveAnswer.alreadySavedWithOtherDetails"));
    // A repeat carries the id only, which is all a form needs.
    if (!stands || await stands(first.resultId)) return { id: first.resultId } as T;
  }
  const made = await make();
  await tx.update(repeats).set({ resultId: made.id }).where(own);
  return made;
}

/** The same for something a member makes in a community. The row names the community's ministry, which the caller read for this member; the ministry
 *  scope is not set for them (the row's own policy asks only that it is theirs). */
export function onceAsMember<T extends { id: string }>(db: Database, scope: { tenantId: string; userId: string; kind: string; key: unknown; input: Record<string, unknown> },
  make: (tx: Transaction) => Promise<T>): Promise<T> {
  return withUser(db, scope.userId, (tx) => once(tx, scope, () => make(tx)));
}
