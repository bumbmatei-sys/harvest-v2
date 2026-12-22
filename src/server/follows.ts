import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/client";
import { message } from "../i18n/messages";
import { handleProblem } from "../lib/link-in-bio";
import { churchDirectoryListingEnabled } from "./church-directory";
import { AccessError } from "./permissions";
import { withUser } from "./tenancy";

// Following a ministry is one private record (church_follows, 0265; any ministry since 0289). It creates no contact, consent or subscription, and
// nothing here lets a ministry learn who follows it.
const missing = () => new AccessError(404, message("Errors.thisViewIsNotAvailable"));
const open = () => { if (!churchDirectoryListingEnabled()) throw missing(); };

export type FollowedMinistry = { tenantId: string; name: string | null; handle: string | null; since: string };

/** The ministries the person follows, newest first. `name` is null once a ministry shows nothing public: it can still be unfollowed. */
export async function followedMinistries(db: Database, userId: string): Promise<FollowedMinistry[]> {
  open();
  const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ v: FollowedMinistry[] }>(sql`select public.followed_ministries() as v`));
  return row.v;
}

const byHandle = z.strictObject({ handle: z.string().refine((value) => handleProblem(value) === null), follow: z.boolean().nullable() });
/** From a public page: follow (true), unfollow (false) or read (null) by the page's address. */
export async function followByHandle(db: Database, userId: string, raw: unknown): Promise<{ following: boolean }> {
  open();
  const parsed = byHandle.safeParse(raw);
  if (!parsed.success) throw missing();
  const { handle, follow } = parsed.data;
  const { rows: [row] } = await withUser(db, userId, (tx) => tx.execute<{ v: boolean | null }>(sql`select public.ministry_follow_by_handle(${handle}, ${follow}) as v`));
  if (row.v === null) throw missing();
  return { following: row.v };
}
