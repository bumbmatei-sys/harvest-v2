import { notFound } from "next/navigation";
import { listLimit } from "@/lib/community-lists";
import { getTranslations } from "next-intl/server";
import { Trophy } from "lucide-react";
import { getDb } from "@/db/client";
import { ActivityHeatmap } from "@/components/communities/activity-heatmap";
import { ChallengeList } from "@/components/communities/challenge-list";
import { PointsLeaderboard } from "@/components/communities/points-leaderboard";
import { leaderboardPeriods } from "@/lib/community-points-view";
import { PointsLevelCard } from "@/components/communities/points-level-card";
import { PointsSettingsDialog } from "@/components/communities/points-host-dialogs";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { communitiesEnabled } from "@/server/communities-mode";
import { forumContext, memberDirectory } from "@/server/community-forum";
import { readActivityDays, readCommunityPoints, readPointsSummary } from "@/server/community-points";
import { orPublicPage } from "@/server/community-member-page";
import { AccessError } from "@/server/permissions";
import { pageSession } from "@/server/page-session";

export const metadata = { title: "Points", robots: { index: false, follow: false } };

// C19: points, levels, the leaderboard and challenges for one community. Hosts also see the whole community's activity per day. The server answers
// "not found" while the points switch is off, so a member never sees a screen for a feature the community did not turn on.
export default async function PointsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string; period?: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, query = await searchParams, db = getDb(), me = session.user.id;
  const ctx = await forumContext(db, me, slug);
  if (!ctx) return notFound();
  const tab = query.tab === "challenges" ? "challenges" : "leaderboard", period = leaderboardPeriods.find((value) => value === query.period) ?? "all";
  const report = await readCommunityPoints(db, me, ctx.tenantId, ctx.id, period).catch(orPublicPage(slug));
  const t = await getTranslations("CommunityPoints"), target = { tenantId: ctx.tenantId, communityId: ctx.id }, host = ["owner", "admin", "moderator"].includes(ctx.role);
  const base = `/communities/${slug}/points`;
  const heading = <h2 className="text-xl font-semibold max-lg:sr-only">{t("title")}</h2>;

  if (!report.settings.enabled) return <section className="min-w-0 space-y-4 p-4 lg:space-y-6 lg:p-6">
    {heading}
    <EmptyState illustration="emptyPoints" icon={Trophy} title={t(host ? "off" : "offMember")}
      action={host ? <PointsSettingsDialog target={target} settings={report.settings} trigger={<Button className="min-h-11">{t("turnOn")}</Button>} /> : undefined} />
  </section>;

  const [summary, directory, days] = await Promise.all([
    readPointsSummary(db, me, ctx.tenantId, ctx.id),
    memberDirectory(db, me, slug, { limit: listLimit }).catch(orPublicPage(slug)),
    host ? readActivityDays(db, me, ctx.tenantId, ctx.id, { scope: "community" }).catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; }) : null,
  ]);
  const names = new Map(directory.members.map((member) => [member.userId, member.name]));
  const entries = report.leaderboard.map((row) => ({ ...row, name: names.get(row.userId) ?? "", self: row.userId === me, href: `/communities/${slug}/members/${encodeURIComponent(row.userId)}` }));
  const stamp = new Date().toISOString(), today = stamp.slice(0, 10), now = Date.parse(stamp);
  // Desktop: the host's heat map across the top, then the level card beside the leaderboard or challenges. Phone: one column, the level card first.
  return <section className="min-w-0 space-y-4 p-4 lg:space-y-6 lg:p-6">
    {heading}
    {days && <ActivityHeatmap days={days.days} today={today} scope="community" />}
    <div className="grid items-start gap-4 lg:gap-6 xl:grid-cols-3">
      <div className="min-w-0 xl:col-span-1"><PointsLevelCard summary={summary} rates={report.settings} visibility={report.leaderboardVisibility} target={target} /></div>
      <div className="min-w-0 space-y-4 xl:col-span-2">
        <div data-density="compact"><ChipRow label={t("sections")} labelHidden chips={(["leaderboard", "challenges"] as const).map((id) => ({ id, label: t(`tabs.${id}`), active: tab === id, href: `${base}?tab=${id}` }))} /></div>
        {tab === "leaderboard" ? <PointsLeaderboard entries={entries} period={period} periodHref={`${base}?tab=leaderboard&period=`} />
          : <ChallengeList base={base} challenges={report.challenges} now={now} host={host} target={target} settings={report.settings} />}
      </div>
    </div>
  </section>;
}
