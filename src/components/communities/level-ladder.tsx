/** Derived from Shadcn UI Kit item profile-block14 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { CircleCheck, Lock } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { levelLadder, levelProgress } from "@/lib/community-points-view";
import { cn } from "@/lib/utils";
import type { PointsSummary } from "@/server/community-points";

/** The community's levels with reached, next and locked steps; the next one shows how far it is. */
export function LevelLadder({ summary, thresholds, testId }: { summary: PointsSummary; thresholds: readonly number[]; testId: string }) {
  const t = useTranslations("CommunityPoints"), format = useFormatter(), progress = levelProgress(summary);
  return <ol className="divide-y rounded-lg border" data-testid={testId}>
    {levelLadder(summary.points, thresholds).map((step) => <li key={step.level} data-state={step.state} className={cn("flex flex-col gap-2.5 p-3", step.state === "locked" && "text-muted-foreground")}>
      <div className="flex items-center gap-3">
        {step.state === "reached" ? <CircleCheck aria-hidden="true" className="text-success size-4 shrink-0" /> : <Lock aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />}
        <span className="flex-1 text-sm font-medium"><span aria-hidden="true">{t("level", { level: step.level })}</span><span className="sr-only">{t("levelState", { level: t("level", { level: step.level }), state: t(step.state === "reached" ? "reached" : "locked") })}</span></span>
        <span className="text-muted-foreground text-xs tabular-nums">{t("levelFrom", { count: step.at })}</span>
      </div>
      {step.state === "next" && progress && <div className="flex items-center gap-3">
        <Progress value={progress.percent} className="h-1.5" aria-label={t("toNext", { count: progress.remaining, level: step.level })} />
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">{t("levelProgress", { points: format.number(summary.points), target: format.number(step.at) })}</span>
      </div>}
    </li>)}
  </ol>;
}
