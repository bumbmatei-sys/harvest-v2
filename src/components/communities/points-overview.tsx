/** The member's Points overview on phones, as the founder drew it (docs/design/reference/community-people/points-moderation): level ring, how you earn, your challenge. Harvest composition of shared parts. */
"use client";
import Link from "next/link";
import { useFormatter, useNow, useTranslations } from "next-intl";
import { BookOpen, CalendarDays, Pencil, Reply, type LucideIcon } from "lucide-react";
import { LevelLadder } from "@/components/communities/level-ladder";
import { PointsHowItWorks } from "@/components/communities/points-how-it-works";
import { eventCard } from "@/components/events/visitor-event";
import { AppTile } from "@/components/phone-nav/app-dock";
import { ProgressRing } from "@/components/progress-ring";
import { Progress } from "@/components/ui/progress";
import type { PhoneTone } from "@/lib/phone-apps";
import { challengePercent, challengePhase, levelProgress, type ChallengeRow } from "@/lib/community-points-view";
import { cn } from "@/lib/utils";
import type { PointsSummary } from "@/server/community-points";

const actions = ["post", "reply", "lesson", "event"] as const;
const earn: Record<(typeof actions)[number], { icon: LucideIcon; tone: PhoneTone }> = {
  post: { icon: Pencil, tone: "blue" }, reply: { icon: Reply, tone: "green" }, lesson: { icon: BookOpen, tone: "rose" }, event: { icon: CalendarDays, tone: "orange" },
};
const label = "px-1 text-sm font-semibold text-muted-foreground";

export function PointsOverview({ summary, rates, challenges, base, now }: {
  summary: PointsSummary; rates: { post: number; reply: number; lesson: number; event: number; thresholds: number[] }; challenges: ChallengeRow[];
  /** The points page; a challenge's own screen sits below it. */ base: string; now: number;
}) {
  const t = useTranslations("CommunityPoints"), o = useTranslations("CommunityPoints.overview"), format = useFormatter(), today = useNow();
  const progress = levelProgress(summary);
  // The one to show: a challenge you joined, still running and not done, the one that ends first.
  const mine = challenges.filter((row) => row.joinedAt && !row.completedAt && challengePhase(row, now) === "active").sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt))[0];
  const soon = mine && Date.parse(mine.endsAt) - today.getTime() < 6 * 86_400_000;
  return <div className="space-y-4" data-points-overview="">
    <PointsHowItWorks face={<span className={cn(eventCard, "flex items-center gap-6 p-5")}>
      <span className="relative grid size-32 shrink-0 place-items-center">
        <ProgressRing size={128} width={12} share={progress ? progress.percent / 100 : 1} className="absolute inset-0" />
        <span className="relative text-center leading-none" data-stat="level"><span className="block text-3xl font-bold tabular-nums">{format.number(summary.level)}</span><span className="mt-1 block text-xs text-muted-foreground">{t("stats.level")}</span></span>
      </span>
      <span className="min-w-0 space-y-1">
        <span className="block text-2xl font-bold tracking-tight break-words" data-stat="points">{t("points", { count: summary.points })}</span>
        <span className="block text-sm text-muted-foreground" data-stat="next">{progress ? o("toNext", { count: progress.remaining, level: summary.level + 1 }) : t("topLevel")}</span>
      </span>
    </span>}>
      <LevelLadder summary={summary} thresholds={rates.thresholds} testId="level-ladder-phone" />
    </PointsHowItWorks>
    <section className="space-y-2" aria-labelledby="points-earn">
      <h3 id="points-earn" className={label}>{o("earnTitle")}</h3>
      <ul className="grid grid-cols-2 gap-3">{actions.map((key) => <li key={key} className={cn(eventCard, "flex min-w-0 items-center gap-3 p-3")} data-earn={key}>
        <AppTile app={earn[key]} className="size-10" />
        <span className="min-w-0"><span className="block truncate text-sm font-semibold">{t(`earn.${key}`)}</span>
          {/* Event points stay empty until hosts have an attendance screen (founder, 5 Dec 2026); the host's setting is unchanged. */}
          <span className="block truncate text-xs text-muted-foreground">{key === "event" ? t("earnPending") : t("points", { count: rates[key] })}</span></span>
      </li>)}</ul>
    </section>
    {mine && <section className="space-y-2" aria-labelledby="points-challenge">
      <h3 id="points-challenge" className={label}>{o("challenge")}</h3>
      <Link href={`${base}/challenges/${mine.id}`} prefetch={false} className={cn(eventCard, "block space-y-4 p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50")} data-overview-challenge="">
        <span className="flex items-center gap-3"><AppTile app={{ icon: earn[mine.goal].icon, tone: "violet" }} className="size-10" />
          <span className="min-w-0"><span className="block text-sm font-semibold break-words">{mine.title}</span>
            <span className="block text-xs text-muted-foreground">{o("ends", { day: format.dateTime(new Date(mine.endsAt), soon ? { weekday: "long" } : { day: "numeric", month: "long" }) })}</span></span></span>
        <span className="block space-y-2">
          <span className="flex justify-between gap-2 text-xs text-muted-foreground"><span>{o(`progress.${mine.goal}`, { progress: Math.min(mine.progress, mine.target), target: mine.target })}</span><span className="tabular-nums">{format.number(challengePercent(mine) / 100, { style: "percent" })}</span></span>
          <Progress value={challengePercent(mine)} className="h-2" aria-label={t("detail.progressLabel", { done: o(`progress.${mine.goal}`, { progress: Math.min(mine.progress, mine.target), target: mine.target }) })} />
        </span>
      </Link>
    </section>}
  </div>;
}
