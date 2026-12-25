/** Derived from Shadcn UI Kit item profile-block14 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { levelProgress } from "@/lib/community-points-view";
import { LeaderboardVisibilitySwitch, type LeaderboardVisibility } from "@/components/communities/leaderboard-visibility";
import { LevelLadder } from "@/components/communities/level-ladder";
import type { PointsTarget } from "@/components/communities/points-host-dialogs";
import type { PointsSummary } from "@/server/community-points";

/**
 * The member's own level on wide screens (kit `profile-block14`, approved 5 Dec 2026): the title with the level badge, three divided figures (lifetime
 * points, level, points to the next level), what each action earns in this community, the level ladder and the leaderboard switch. Levels have no names
 * on the server, so they read "Level n". Phones show the drawn overview instead (`PointsOverview`).
 */
export async function PointsLevelCard({ summary, rates, visibility, target }: {
  summary: PointsSummary; rates: { post: number; reply: number; lesson: number; event: number; thresholds: number[] };
  /** The viewer's own leaderboard switch (0198); left out where the member has no such choice. */
  visibility?: LeaderboardVisibility; target?: PointsTarget;
}) {
  const t = await getTranslations("CommunityPoints"), format = await getFormatter(), progress = levelProgress(summary);
  const stats = [
    { id: "points", label: t("stats.points"), value: format.number(summary.points) },
    { id: "level", label: t("stats.level"), value: format.number(summary.level) },
    { id: "next", label: t("stats.toNext"), value: progress ? format.number(progress.remaining) : t("stats.top") },
  ];
  return <Card data-testid="points-level-card">
    <CardHeader>
      <CardTitle className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">{t("yourLevel")}</h2>
        <Badge variant="outline" className="gap-1.5"><span aria-hidden="true" className="bg-success size-1.5 rounded-full" />{t("level", { level: summary.level })}</Badge>
      </CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col gap-5 max-lg:gap-4">
      <dl className="grid grid-cols-3 divide-x rounded-lg border">
        {stats.map((stat) => <div key={stat.id} className="flex min-w-0 flex-col-reverse gap-1 p-3" data-stat={stat.id}>
          <dt className="text-muted-foreground text-xs">{stat.label}</dt>
          <dd className="text-xl font-semibold tracking-tight tabular-nums break-words">{stat.value}</dd>
        </div>)}
      </dl>
      <div className="flex flex-col gap-5">
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t("earnTitle")}</h3>
      <dl className="grid grid-cols-4 divide-x rounded-lg border">
        {(["post", "reply", "lesson", "event"] as const).map((key) => <div key={key} className="flex min-w-0 flex-col-reverse gap-1 p-3" data-earn={key}>
          <dt className="text-muted-foreground truncate text-xs">{t(`earn.${key}`)}</dt>
          {/* Event points stay empty until hosts have an attendance screen (founder, 5 Dec 2026); the host's setting is unchanged. */}
          <dd className="text-base font-semibold tabular-nums">{key === "event" ? t("earnPending") : format.number(rates[key])}</dd>
        </div>)}
      </dl>
    </div>
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{t("levelsTitle")}</h3>
      <LevelLadder summary={summary} thresholds={rates.thresholds} testId="level-ladder" />
    </div>
    {visibility && target && <LeaderboardVisibilitySwitch target={target} visibility={visibility} />}
      </div>
    </CardContent>
  </Card>;
}
