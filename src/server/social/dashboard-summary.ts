import { sql } from "drizzle-orm";
import type { Database } from "../../db/client";
import { readSocialAnalytics } from "./analytics";
import { withInbox } from "./inbox-access";
import { inboxSidebar } from "./inbox-read";
import { defaultSocialDeps } from "./registry";

export async function socialDashboardSummary(db: Database, user: string, workspace: string, deps = defaultSocialDeps()) {
  const today = deps.now();
  const from = new Date(today.getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
  const to = today.toISOString().slice(0, 10);
  const [analytics, inbox, scheduled] = await Promise.all([
    readSocialAnalytics(db, user, workspace, new URLSearchParams({ from, to }), deps),
    inboxSidebar(db, user, workspace, deps),
    withInbox(db, user, workspace, deps, async (tx, tenant) => {
      const { rows: [counts] } = await tx.execute<{ scheduled: number }>(sql`
        select count(*)::int as scheduled from public.social_posts
        where tenant_id = ${tenant}::uuid and status in ('scheduled', 'publishing')`);
      return counts.scheduled;
    }, "social:analytics"),
  ]);
  return {
    range: { from, to, timezone: "UTC" },
    scheduled,
    sent: analytics.summary.published.value,
    recentPosts: analytics.recentPosts.map(({ plannerPostId, publishedAt, connectionId, platform, metrics }) =>
      ({ postId: plannerPostId, publishedAt, connectionId, platform, metrics })),
    unread: inbox.folders.unread,
    inboxCoverage: inbox.coverage,
    partial: analytics.partial,
  };
}
