import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../db/client";
import type { PlanId } from "../../lib/plan-catalog";
import { withUser } from "../tenancy";

// What the Harvest team's Home, Ministries and History read (drizzle/0439). The database functions check the role and the second check and return only
// names, plans, dates, public page state and counts. Callers run these inside the verified session (`staffSession`).
export type MinistryState = "open" | "closing" | "hidden";
export const ministryFilters = ["all", "paying", "closing", "hidden"] as const;
export type MinistryFilter = (typeof ministryFilters)[number];
export type MinistryRow = { id: string; name: string; plan: PlanId; since: string; state: MinistryState };
export type MinistryList = { total: number; matched: number; rows: MinistryRow[] };
export type MinistryDetail = MinistryRow & { handle: string | null; contact: string | null; problems: number; reports: number };
export type HomeCounts = { problems: number; stuck: number; communities: number; churches: number; giving: number; readingPlans: number; knownIssues: number;
  lastNews: string | null; ministries: number; newThisWeek: number; plans: Record<PlanId, number>; team: number };
export type HistoryEntry = { id: string; at: string; action: string; actorId: string; actor: string; target: string | null };

const one = <T>(db: Database, user: string, query: ReturnType<typeof sql>) => withUser(db, user, async (tx) => (await tx.execute<{ r: T }>(query)).rows[0]!.r);

export const homeCounts = (db: Database, user: string) => one<HomeCounts>(db, user, sql`select public.platform_home_counts() as r`);
export const ministryList = (db: Database, user: string, { search = "", filter = "all", offset = 0 }: { search?: string; filter?: MinistryFilter; offset?: number } = {}) =>
  one<MinistryList>(db, user, sql`select public.platform_ministry_list(${search.slice(0, 100)}, ${filter}, ${offset}) as r`);
/** NULL for an unknown or malformed id: the page answers like any unknown address. */
export const ministryDetail = (db: Database, user: string, id: string) => z.uuid().safeParse(id).success
  ? one<MinistryDetail | null>(db, user, sql`select public.platform_ministry_detail(${id}::uuid) as r`) : Promise.resolve(null);
export const staffHistory = (db: Database, user: string, { before = null, actor = null }: { before?: string | null; actor?: string | null } = {}) =>
  one<HistoryEntry[]>(db, user, sql`select public.platform_history(${before}::timestamptz, ${actor}) as r`);
/** The database's limit on searches (60 in ten minutes). */
export function searchLimited(error: unknown) {
  for (let at = error as { message?: unknown; cause?: unknown } | undefined; at && typeof at === "object"; at = at.cause as typeof at)
    if (typeof at.message === "string" && at.message.includes("search limit")) return true;
  return false;
}
