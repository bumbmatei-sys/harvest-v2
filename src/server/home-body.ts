import { sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { listPinnedDocs, type FavoriteLink } from "./docs";
import { AccessError } from "./permissions";
import { inboxSidebar } from "./social/inbox-read";
import { listTaskProjects } from "./task-projects";
import { withTenant } from "./tenancy";

/**
 * The ministry Home body's own reads (UI rework R2). Each one checks the member's permission for its module and answers `null` when the member may
 * not read it (or the module is off), so the Home shows only what they can open. Nothing here writes.
 */
export type HomeProject = { id: string; name: string; color: string | null; open: number; done: number };
export type MinistryHomeBody = { followUps: number | null; messages: number | null; projects: HomeProject[] | null; pinned: FavoriteLink[] | null };

const orNull = async <T,>(run: () => Promise<T>): Promise<T | null> => {
  try { return await run(); } catch (error) { if (error instanceof AccessError || (error as { status?: number })?.status) return null; throw error; }
};

/** Open follow-up cases assigned to this member (assigned or attempted). */
export function myFollowUpCount(db: Database, userId: string, workspace: string) {
  return withTenant(db, userId, workspace, "followup:work", async (tx, tenantId) => {
    const { rows: [row] } = await tx.execute<{ n: number }>(sql`select count(*)::int as n from public.followup_cases
      where tenant_id = ${tenantId}::uuid and assignee_id = ${userId} and state in ('assigned', 'attempted')`);
    return row?.n ?? 0;
  });
}

/** Unread conversations in the ministry's connected social inbox, when the member may read it. */
export async function unreadMessageCount(db: Database, userId: string, workspace: string) {
  return (await inboxSidebar(db, userId, workspace)).folders.unread;
}

export async function ministryHomeBody(db: Database, userId: string, workspace: string): Promise<MinistryHomeBody> {
  const [followUps, messages, projects, pinned] = await Promise.all([
    orNull(() => myFollowUpCount(db, userId, workspace)),
    orNull(() => unreadMessageCount(db, userId, workspace)),
    orNull(async () => (await listTaskProjects(db, userId, workspace)).projects.map(({ id, name, color, open, done }) => ({ id, name, color, open, done }))),
    orNull(() => listPinnedDocs(db, userId, workspace)),
  ]);
  return { followUps, messages, projects, pinned };
}
