import { getFormatter, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { levelProgress } from "@/lib/community-points-view";
import type { PointsSummary } from "@/server/community-points";

/** The member's own level, lifetime points, progress to the next level and what each action earns in this community. */
export async function PointsLevelCard({ summary, rates }: { summary: PointsSummary; rates: { post: number; reply: number; lesson: number; event: number } }) {
  const t = await getTranslations("CommunityPoints"), format = await getFormatter(), progress = levelProgress(summary);
  return <Card data-testid="points-level-card">
    <CardHeader><CardTitle className="text-base font-semibold">{t("yourLevel")}</CardTitle></CardHeader>
    <CardContent className="space-y-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Badge className="text-sm">{t("level", { level: summary.level })}</Badge>
        <p className="text-2xl font-semibold tabular-nums">{t("points", { count: summary.points })}</p>
      </div>
      <div className="space-y-2">
        <Progress value={progress ? progress.percent : 100} aria-label={t("yourLevel")} />
        <p className="text-muted-foreground text-sm">{progress ? t("toNext", { count: progress.remaining, level: summary.level + 1 }) : t("topLevel")}</p>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-y rounded-md border bg-muted text-center *:py-3 sm:grid-cols-4 sm:divide-y-0">
        {(["post", "reply", "lesson", "event"] as const).map((key) => <div key={key}>
          <dd className="text-lg font-semibold tabular-nums">{format.number(rates[key])}</dd><dt className="text-muted-foreground text-sm">{t(`earn.${key}`)}</dt></div>)}
      </dl>
    </CardContent>
  </Card>;
}
