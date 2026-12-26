import { notFound } from "next/navigation";
import { listLimit } from "@/lib/community-lists";
import { getTranslations } from "next-intl/server";
import { Trophy } from "lucide-react";
import { getDb } from "@/db/client";
import { ChallengeList } from "@/components/communities/challenge-list";
import { PointsLeaderboard } from "@/components/communities/points-leaderboard";
import { PointsOverview } from "@/components/communities/points-overview";
import { LeaderboardVisibilitySwitch } from "@/components/communities/leaderboard-visibility";
import { PointsSettingsDialog } from "@/components/communities/points-host-dialogs";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { communitiesEnabled } from "@/server/communities-mode";
import { forumContext, memberDirectory } from "@/server/community-forum";
import { readCommunityPoints, readPointsSummary } from "@/server/community-points";
import { orPublicPage } from "@/server/community-member-page";
import { pageSession } from "@/server/page-session";

export const metadata = { title: "Points", robots: { index: false, follow: false } };

// C19: points, levels, the leaderboard and challenges for one community, as the founder drew it (community-people/points-moderation). The server answers
// "not found" while the points switch is off, so a member never sees a screen for a feature the community did not turn on.
export default async function PointsPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, query = await searchParams, db = getDb(), me = session.user.id;
  const ctx = await forumContext(db, me, slug);
  if (!ctx) return notFound();
  const tab = query.tab === "challenges" || query.tab === "leaderboard" ? query.tab : "overview";
  const report = await readCommunityPoints(db, me, ctx.tenantId, ctx.id, "all").catch(orPublicPage(slug));
  const t = await getTranslations("CommunityPoints"), target = { tenantId: ctx.tenantId, communityId: ctx.id }, host = ["owner", "admin", "moderator"].includes(ctx.role);
  const base = `/communities/${slug}/points`;
  const heading = <h2 className="text-xl font-semibold max-lg:hidden">{t("title")}</h2>;

  if (!report.settings.enabled) return <section className="min-w-0 space-y-4 p-4 lg:space-y-6 lg:p-6">
    {heading}
    <EmptyState illustration="emptyPoints" icon={Trophy} title={t(host ? "off" : "offMember")}
      action={host ? <PointsSettingsDialog target={target} settings={report.settings} trigger={<Button className="min-h-11">{t("turnOn")}</Button>} /> : undefined} />
  </section>;

  const [summary, directory] = await Promise.all([
    readPointsSummary(db, me, ctx.tenantId, ctx.id),
    memberDirectory(db, me, slug, { limit: listLimit }).catch(orPublicPage(slug)),
  ]);
  const names = new Map(directory.members.map((member) => [member.userId, member.name]));
  const entries = report.leaderboard.map((row) => ({ ...row, name: names.get(row.userId) ?? "", self: row.userId === me, href: `/communities/${slug}/members/${encodeURIComponent(row.userId)}` }));
  const now = Date.parse(new Date().toISOString());
  // One column at every width: the drawing is a phone's, and a wide screen shows it centred.
  return <section className="mx-auto w-full min-w-0 max-w-2xl space-y-4 p-4 lg:space-y-6 lg:p-6">
    {heading}
    <div data-density="compact"><ChipRow label={t("sections")} labelHidden chips={(["overview", "leaderboard", "challenges"] as const).map((id) => ({ id, label: t(`tabs.${id}`), active: tab === id, href: `${base}?tab=${id}` }))} /></div>
    {tab === "overview" ? <PointsOverview summary={summary} rates={report.settings} challenges={report.challenges} base={base} now={now} />
      : tab === "challenges" ? <ChallengeList base={base} challenges={report.challenges} now={now} host={host} target={target} settings={report.settings} />
        : <div className="space-y-3">
          <PointsLeaderboard entries={entries} />
          <LeaderboardVisibilitySwitch drawn target={target} visibility={report.leaderboardVisibility} />
        </div>}
  </section>;
}
