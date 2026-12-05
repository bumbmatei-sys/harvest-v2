import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Settings2, Trophy } from "lucide-react";
import { z } from "zod";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { ActivityHeatmap } from "@/components/communities/activity-heatmap";
import { ChallengeList } from "@/components/communities/challenge-list";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ShellHeaderPortal } from "@/components/shell-header-slot";
import { PointsSettingsDialog } from "@/components/communities/points-host-dialogs";
import { PointsLeaderboard } from "@/components/communities/points-leaderboard";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { communityPointsHref } from "@/lib/navigation";
import { memberDirectory } from "@/server/community-forum";
import { communitiesEnabled } from "@/server/communities-mode";
import { readActivityDays, readCommunityPoints } from "@/server/community-points";
import { pointsHostCommunity } from "@/server/community-points-host";
import { AccessError } from "@/server/permissions";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";

export const metadata = { title: "Points" };
const periods = ["7", "30", "all"] as const;

// C19, ministry side: points settings, the whole community's activity heat map, the leaderboard and the challenges, inside the ministry shell. The server
// answers "not found" unless the viewer is an owner, admin or moderator of the community, so this page never shows a member's screen.
export default async function CommunityPointsPage({ params, searchParams }: { params: Promise<{ tenantId: string; communityId: string }>; searchParams: Promise<{ tab?: string; period?: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession(), { tenantId, communityId } = await params, query = await searchParams;
  if (!z.uuid().safeParse(tenantId).success || !z.uuid().safeParse(communityId).success) return <AccessState />;
  const db = getDb(), me = session.user.id, denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, me, tenantId).catch(denied);
  if (!workspace) return <AccessState />;
  const community = await pointsHostCommunity(db, me, tenantId, communityId);
  if (!community) return <AccessState />;
  const tab = query.tab === "challenges" ? "challenges" : "leaderboard", period = periods.find((value) => value === query.period) ?? "all";
  const report = await readCommunityPoints(db, me, tenantId, communityId, period).catch(denied);
  if (!report) return <AccessState />;
  const t = await getTranslations("CommunityPoints"), target = { tenantId, communityId }, base = communityPointsHref(tenantId, communityId);
  // Wide screens: the title row with the settings button. Phones: the title stays for screen readers only (out of the layout, so the content starts
  // right under the top bar) and the settings button is a round 44px button at the top right of the bar, beside the shell's back button.
  const heading = <div className="flex flex-wrap items-end justify-between gap-3 max-lg:sr-only">
    <div className="min-w-0"><h1 data-phone-untitled className="text-page-title font-semibold tracking-tight">{t("title")}</h1><p className="text-muted-foreground hidden text-sm lg:block">{community.name}</p></div>
    {report.settings.enabled && tab === "leaderboard" && <PointsSettingsDialog target={target} settings={report.settings} trigger={<Button variant="outline" className="max-lg:hidden"><Settings2 aria-hidden="true" />{t("host.settings")}</Button>} />}
  </div>;
  const bar = report.settings.enabled && <ShellHeaderPortal><div className="ms-auto lg:hidden">
    <PointsSettingsDialog target={target} settings={report.settings} trigger={<PhoneRoundButton label={t("host.settings")}><Settings2 aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>} />
  </div></ShellHeaderPortal>;
  if (!report.settings.enabled) return <div className="min-w-0 space-y-6">
    {heading}
    <EmptyState icon={Trophy} title={t("off")} action={<PointsSettingsDialog target={target} settings={report.settings} trigger={<Button className="min-h-11">{t("turnOn")}</Button>} />} />
  </div>;

  const [days, members] = await Promise.all([
    readActivityDays(db, me, tenantId, communityId, { scope: "community" }).catch(denied),
    // Names under the member-side visibility rules, so a moderator without manage rights sees names too.
    memberDirectory(db, me, community.slug).catch(denied),
  ]);
  const names = new Map((members?.members ?? []).map((member) => [member.userId, member.name]));
  const entries = report.leaderboard.map((row) => ({ ...row, name: names.get(row.userId) ?? "", self: row.userId === me, href: `/communities/${community.slug}/members/${encodeURIComponent(row.userId)}` }));
  const stamp = new Date().toISOString(), today = stamp.slice(0, 10), now = Date.parse(stamp);
  return <div className="min-w-0 space-y-4 lg:space-y-6">
    {heading}{bar}
    {days && <ActivityHeatmap days={days.days} today={today} scope="community" />}
    <ChipRow label={t("sections")} labelHidden chips={(["leaderboard", "challenges"] as const).map((id) => ({ id, label: t(`tabs.${id}`), active: tab === id, href: `${base}?tab=${id}` }))} />
    {tab === "leaderboard" ? <div className="space-y-3">
      <ChipRow label={t("periods.label")} chips={periods.map((id) => ({ id, label: t(`periods.${id}`), active: period === id, href: `${base}?tab=leaderboard&period=${id}` }))} />
      <PointsLeaderboard entries={entries} />
    </div> : <ChallengeList base={base} challenges={report.challenges} now={now} host shell target={target} settings={report.settings} />}
  </div>;
}
