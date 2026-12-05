"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { ArrowLeft, Trophy } from "lucide-react";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { useCrmRequest } from "@/components/crm/request";
import { challengePercent, challengePhase, challengeStanding, type ChallengeRow } from "@/lib/community-points-view";
import type { PointsTarget } from "@/components/communities/points-host-dialogs";

/**
 * One challenge: its goal, dates and the member's own progress, with the join step. On phones it opens as its own screen with a round back button
 * and no page title; on wide screens it keeps a back link. Progress counts only activity after joining, which the server enforces.
 */
export function ChallengeDetail({ base, challenge, now, target, shell = false }: { base: string; challenge: ChallengeRow; now: number; target: PointsTarget; /** In the ministry shell: its phone header already has the back button and the title pill, and the title is the page's h1. */ shell?: boolean }) {
  const t = useTranslations("CommunityPoints.detail"), c = useTranslations("CommunityPoints.challenges"), format = useFormatter(), router = useRouter(), request = useCrmRequest();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const phase = challengePhase(challenge, now), standing = challengeStanding(challenge), list = `${base}?tab=challenges`;
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });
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
  return <section className="min-w-0" data-testid="challenge-detail">
    {!shell && <div className="lg:hidden"><PhoneDetailHeader title={t("title")} backLabel={t("back")} onBack={() => router.push(list)} /></div>}
    <div className={shell ? "space-y-4 lg:space-y-6" : "space-y-4 p-4 lg:space-y-6 lg:p-6"}>
      <div className="hidden flex-wrap items-center justify-between gap-2 lg:flex">
        {shell ? <h1 data-phone-untitled className="text-page-title font-semibold tracking-tight break-words">{challenge.title}</h1> : <h2 className="text-xl font-semibold break-words">{challenge.title}</h2>}
        <Button asChild variant="outline" className="min-h-11"><Link href={list} prefetch={false}><ArrowLeft aria-hidden="true" />{t("back")}</Link></Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold break-words lg:hidden"><h2>{challenge.title}</h2></CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={phase === "active" ? "secondary" : "outline"}>{c(`phase.${phase}`)}</Badge>
            {standing !== "open" && <Badge variant={standing === "completed" ? "default" : "outline"}>{c(`standing.${standing}`)}</Badge>}
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div><dt className="text-muted-foreground text-xs">{t("goal")}</dt><dd className="text-sm font-medium">{c(`goal.${challenge.goal}`, { count: challenge.target })}</dd></div>
            <div><dt className="text-muted-foreground text-xs">{t("window")}</dt><dd className="text-sm font-medium">{c("dates", { start: day(challenge.startsAt), end: day(challenge.endsAt) })}</dd></div>
          </dl>
          {challenge.joinedAt && <div className="space-y-2">
            <p className="text-muted-foreground text-xs">{t("yourProgress")}</p>
            <Progress value={challengePercent(challenge)} aria-label={t("yourProgress")} />
            <p className="text-sm font-medium tabular-nums">{c("progress", { progress: count, target: challenge.target })}</p>
          </div>}
          {note && <p className="text-muted-foreground flex items-center gap-2 text-sm"><Trophy aria-hidden="true" className="size-4 shrink-0" />{note}</p>}
          {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
          {!challenge.joinedAt && phase !== "ended" && <Button className="min-h-11 w-full sm:w-auto" disabled={busy} onClick={join}>{t(busy ? "joining" : "join")}</Button>}
        </CardContent>
      </Card>
    </div>
  </section>;
}
