import { and, count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import { discoverSaves } from "../../db/schema";
import { discoverTypes, type DiscoverType } from "../../lib/discover";
import { message } from "../../i18n/messages";
import { AccessError } from "../permissions";
import { requireAccount } from "../account-lock";
import { withUser } from "../tenancy";
import { invalid } from "./owner";
import { assertDiscoverEnabled, type DiscoverDeps } from "./registry";

/** Saves one person may keep (0190). Enough for any real list; a script cannot grow the table without bound. */
export const maxDiscoverSaves = 500;
export const saveInput = z.object({ type: z.enum(discoverTypes), id: z.uuid() }).strict();

/**
 * A signed-in person saves or unsaves a Discover listing. The row is theirs alone (row security: only the caller's own rows). Saving a listing that is
 * not public is harmless: Discover shows a save only while its listing is publicly listed, and the answer never says whether the listing exists.
 */
export async function setDiscoverSave(db: Database, user: string, raw: unknown, saved: boolean, deps: DiscoverDeps) {
  assertDiscoverEnabled(deps);
  const input = saveInput.safeParse(raw);
  if (!input.success) throw invalid("DISCOVER_INVALID_SAVE");
  const { type, id } = input.data;
  return withUser(db, user, async (tx) => {
    await requireAccount(tx, user);
    if (!saved) {
      await tx.delete(discoverSaves).where(and(eq(discoverSaves.userId, user), eq(discoverSaves.resourceType, type), eq(discoverSaves.resourceId, id)));
      return { saved: false };
    }
    const [{ n }] = await tx.select({ n: count() }).from(discoverSaves).where(eq(discoverSaves.userId, user));
    if (n >= maxDiscoverSaves) throw new AccessError(429, message("Errors.somethingWentWrongPleaseTryAgain"));
    await tx.insert(discoverSaves).values({ userId: user, resourceType: type, resourceId: id }).onConflictDoNothing();
    return { saved: true };
  });
}

/** The caller's saves as "type:id" keys, newest first, to mark the bookmark on each row. A save of a listing that is no longer public is never shown, because rows come from search. */
export async function listDiscoverSaveKeys(db: Database, user: string, deps: DiscoverDeps): Promise<string[]> {
  assertDiscoverEnabled(deps);
  return withUser(db, user, async (tx) => (await tx.select({ type: discoverSaves.resourceType, id: discoverSaves.resourceId }).from(discoverSaves)
    .where(eq(discoverSaves.userId, user)).orderBy(desc(discoverSaves.createdAt)).limit(maxDiscoverSaves)).map((row) => `${row.type as DiscoverType}:${row.id}`));
}
