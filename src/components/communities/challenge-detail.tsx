/** Derived from Shadcn UI Kit item stat-card12 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, Trophy } from "lucide-react";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ChallengeBadges } from "@/components/communities/challenge-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useCrmRequest } from "@/components/crm/request";
import { challengePercent, challengePhase, challengeStanding, type ChallengeRow } from "@/lib/community-points-view";
import type { PointsTarget } from "@/components/communities/points-host-dialogs";
import { goUp } from "@/lib/go-up";

/**
 * One challenge (kit `stat-card12`, approved 5 Dec 2026: title with status badges, three divided figures, the progress footer): its goal, dates and the member's own progress, with the join step. On phones it opens as its own screen with a round back button
 * and no page title; on wide screens it keeps a back link. Progress counts only activity after joining, which the server enforces.
 */
export function ChallengeDetail({ base, challenge, now, target, shell = false }: { base: string; challenge: ChallengeRow; now: number; target: PointsTarget; /** In the ministry shell: its phone header already has the back button and the title pill, and the title is the page's h1. */ shell?: boolean }) {
  const t = useTranslations("CommunityPoints.detail"), c = useTranslations("CommunityPoints.challenges"), format = useFormatter(), router = useRouter(), request = useCrmRequest();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const phase = challengePhase(challenge, now), standing = challengeStanding(challenge), list = `${base}?tab=challenges`;
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });
  const short = (value: string) => format.dateTime(new Date(value), { month: "short", day: "numeric", ...(new Date(value).getUTCFullYear() !== new Date(now).getUTCFullYear() ? { year: "numeric" } : {}) });
  const count = Math.min(challenge.progress, challenge.target);
  async function join() {
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${target.tenantId}/communities/${target.communityId}/points`, { method: "POST", body: { action: "join", input: { challengeId: challenge.id } } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    router.refresh();
  }
  const note = standing === "completed" ? t("completedOn", { date: day(challenge.completedAt!) })
    : challenge.joinedAt ? (phase === "ended" ? t("endedUnfinished") : t("joinedOn", { date: day(challenge.joinedAt) }))
    : phase === "ended" ? null : phase === "upcoming" ? t("upcomingNote", { date: day(challenge.startsAt) }) : t("countsFrom");
  const stats = [
    { id: "target", label: t("target"), value: format.number(challenge.target) },
    { id: "starts", label: t("starts"), value: short(challenge.startsAt) },
    { id: "ends", label: t("ends"), value: short(challenge.endsAt) },
  ];
  const done = c("progress", { progress: format.number(count), target: format.number(challenge.target) }), percent = challengePercent(challenge);
  // In the community shell the phone detail is full screen: the shell hides its header and bottom bar while this section is marked.
  return <section className="min-w-0" data-testid="challenge-detail" data-phone-fullscreen={shell ? undefined : ""}>
    {!shell && <div className="phone-header-curve phone-header-pin lg:hidden"><PhoneDetailHeader title={t("title")} backLabel={t("back")} onBack={() => goUp(router, list)} /></div>}
    <div className={shell ? "space-y-4 lg:space-y-6" : "space-y-4 p-4 lg:space-y-6 lg:p-6"}>
      <div className="hidden flex-wrap items-center justify-between gap-2 lg:flex">
        {shell && <h1 data-phone-untitled className="text-page-title font-semibold tracking-tight break-words">{challenge.title}</h1>}
        <Button asChild variant="outline" className="min-h-11"><Link href={list} prefetch={false}><ArrowLeft aria-hidden="true" />{t("back")}</Link></Button>
      </div>
      <Card className="lg:max-w-2xl">
        <CardHeader>
          <CardTitle className={shell ? "flex flex-wrap items-center gap-2 lg:hidden" : "flex flex-wrap items-center gap-2"}>
            <h2 className="text-lg font-semibold break-words">{challenge.title}</h2>
            <ChallengeBadges phase={phase} standing={standing} />
          </CardTitle>
          {shell && <div className="hidden flex-wrap items-center gap-2 lg:flex"><ChallengeBadges phase={phase} standing={standing} /></div>}
          <CardDescription>{c(`goal.${challenge.goal}`, { count: challenge.target })}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-3 divide-x">
            {stats.map((stat) => <div key={stat.id} className="min-w-0 space-y-1 px-3 first:pl-0 last:pr-0 sm:px-4" data-stat={stat.id}>
              <dt className="text-muted-foreground truncate text-xs">{stat.label}</dt>
              <dd className="text-base font-semibold tracking-tight tabular-nums sm:text-xl">{stat.value}</dd>
            </div>)}
          </dl>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-3 border-t">
          {challenge.joinedAt && <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-muted-foreground">{t("yourProgress")}</span>
              <span className="font-medium tabular-nums">{done}<span className="text-muted-foreground ml-1.5 font-normal">{format.number(percent / 100, { style: "percent" })}</span></span>
            </div>
            <Progress value={percent} className="h-1.5" aria-label={t("progressLabel", { done })} />
          </div>}
          {note && <p className="text-muted-foreground flex items-center gap-2 text-sm"><Trophy aria-hidden="true" className="size-4 shrink-0" />{note}</p>}
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {!challenge.joinedAt && phase !== "ended" && <Button data-round="" className="min-h-11 w-full rounded-full sm:w-auto sm:self-start" disabled={busy} onClick={join}>{t(busy ? "joining" : "join")}</Button>}
        </CardFooter>
      </Card>
    </div>
  </section>;
}
