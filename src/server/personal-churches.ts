import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { churchFollows } from "../db/schema";
import { message } from "../i18n/messages";
import { searchChurchDirectory, churchDirectoryListingEnabled } from "./church-directory";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

/** The most directory pages one list reads (50 churches each): a person's Following chip is drawn from what was read. */
const maxPages = 4;
const query = z.object({ name: z.string().max(120).nullish(), cityRegion: z.string().max(120).nullish() }).strict();
const command = z.object({ tenantId: z.uuid(), follow: z.boolean() }).strict();

export type PersonalChurch = {
  ministryId: string; name: string; following: boolean;
  fields: Record<string, unknown>;
  locations: { name: string; city: string; region: string | null; country: string; serviceTimes: string[] }[];
};

/** Verified directory churches (the public search's own rules: opted in, verified, public fields only) with the ones this person follows marked. */
export async function listChurches(db: Database, userId: string, raw: unknown = {}) {
  if (!churchDirectoryListingEnabled()) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
  const { name, cityRegion } = query.parse(raw);
  const following = new Set((await withUser(db, userId, (tx) => tx.select({ id: churchFollows.tenantId }).from(churchFollows).where(eq(churchFollows.userId, userId)))).map((row) => row.id));
  const items: PersonalChurch[] = [];
  let after: string | null = null, truncated = false;
  for (let page = 0; page < maxPages; page += 1) {
    const result: { items: Omit<PersonalChurch, "following">[]; next: string | null } = await searchChurchDirectory(db, { name: name ?? null, cityRegion: cityRegion ?? null, after });
    items.push(...result.items.map((item) => ({ ...item, following: following.has(item.ministryId) })));
    after = result.next;
    if (!after) break;
    if (page === maxPages - 1) truncated = true;
  }
  items.sort((a, b) => a.name.localeCompare(b.name));
  return { items, truncated };
}

/** Follow or unfollow one church. Following checks the directory itself (`church_follow()`); an unlisted church answers 404 like a missing one. */
export async function setChurchFollow(db: Database, userId: string, raw: unknown) {
  if (!churchDirectoryListingEnabled()) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
  const { tenantId, follow } = command.parse(raw);
  return withUser(db, userId, async (tx) => {
    if (!follow) { await tx.delete(churchFollows).where(and(eq(churchFollows.userId, userId), eq(churchFollows.tenantId, tenantId))); return { tenantId, following: false }; }
    const { rows: [row] } = await tx.execute<{ ok: boolean }>(sql`select public.church_follow(${tenantId}::uuid) as ok`);
    if (!row?.ok) throw new AccessError(404, message("Errors.thisViewIsNotAvailable"));
    return { tenantId, following: true };
  });
}
