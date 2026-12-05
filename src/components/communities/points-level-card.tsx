/** Derived from Shadcn UI Kit item profile-block14 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
import { getFormatter, getTranslations } from "next-intl/server";
import { CircleCheck, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { levelLadder, levelProgress } from "@/lib/community-points-view";
import type { PointsSummary } from "@/server/community-points";

/**
 * The member's own level (kit `profile-block14`, approved 5 Dec 2026): the title with the level badge, three divided figures (lifetime points, level,
 * points to the next level), what each action earns in this community, and the level ladder from the community's thresholds with reached, next and
 * locked steps; the next step shows the progress bar. Levels have no names on the server, so they read "Level n".
 */
export async function PointsLevelCard({ summary, rates }: { summary: PointsSummary; rates: { post: number; reply: number; lesson: number; event: number; thresholds: number[] } }) {
  const t = await getTranslations("CommunityPoints"), format = await getFormatter(), progress = levelProgress(summary);
  const ladder = levelLadder(summary.points, rates.thresholds);
  const stats = [
    { id: "points", label: t("stats.points"), value: format.number(summary.points) },
    { id: "level", label: t("stats.level"), value: format.number(summary.level) },
    { id: "next", label: t("stats.toNext"), value: progress ? format.number(progress.remaining) : t("stats.top") },
  ];
  return <Card className="shadow-soft!" data-testid="points-level-card">
    <CardHeader>
      <CardTitle className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">{t("yourLevel")}</h2>
        <Badge variant="outline" className="gap-1.5"><span aria-hidden="true" className="bg-success size-1.5 rounded-full" />{t("level", { level: summary.level })}</Badge>
      </CardTitle>
    </CardHeader>
    <CardContent className="flex flex-col gap-5">
      <dl className="grid grid-cols-3 divide-x rounded-lg border">
        {stats.map((stat) => <div key={stat.id} className="flex min-w-0 flex-col-reverse gap-1 p-3" data-stat={stat.id}>
          <dt className="text-muted-foreground text-xs">{stat.label}</dt>
          <dd className="text-xl font-semibold tracking-tight tabular-nums break-words">{stat.value}</dd>
        </div>)}
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{t("earnTitle")}</h3>
        <dl className="grid grid-cols-4 divide-x rounded-lg border">
          {(["post", "reply", "lesson", "event"] as const).map((key) => <div key={key} className="flex min-w-0 flex-col-reverse gap-1 p-3">
            <dt className="text-muted-foreground truncate text-xs">{t(`earn.${key}`)}</dt>
            <dd className="text-base font-semibold tabular-nums">{format.number(rates[key])}</dd>
          </div>)}
        </dl>
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">{t("levelsTitle")}</h3>
        <ol className="divide-y rounded-lg border" data-testid="level-ladder">
          {ladder.map((step) => <li key={step.level} data-state={step.state} className={cn("flex flex-col gap-2.5 p-3", step.state === "locked" && "text-muted-foreground")}>
            <div className="flex items-center gap-3">
              {step.state === "reached" ? <CircleCheck aria-hidden="true" className="text-success size-4 shrink-0" /> : <Lock aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />}
              <span className="flex-1 text-sm font-medium">{t("level", { level: step.level })}<span className="sr-only">, {t(step.state === "reached" ? "reached" : "locked")}</span></span>
              <span className="text-muted-foreground text-xs tabular-nums">{t("levelFrom", { count: step.at })}</span>
            </div>
            {step.state === "next" && progress && <div className="flex items-center gap-3">
              <Progress value={progress.percent} className="h-1.5" aria-label={t("toNext", { count: progress.remaining, level: step.level })} />
              <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{t("levelProgress", { points: format.number(summary.points), target: format.number(step.at) })}</span>
            </div>}
          </li>)}
        </ol>
      </div>
    </CardContent>
  </Card>;
}
