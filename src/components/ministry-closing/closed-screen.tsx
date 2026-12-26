/** Reuse only: the shared Card, Progress, Button, Illustration and HarvestLogo. Founder-approved drawings, docs/design/reference/close-ministry (25 Dec 2026). Notes: docs/ui-sources/close-ministry.md. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { HarvestLogo } from "@/components/brand/harvest-logo";
import { Illustration } from "@/components/illustration/illustration";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { personalHomePath } from "@/lib/ministry-landing";
import { CLOSING_DAYS, closingDaysLeft } from "@/lib/closing-days";
import { bigButton, ClosingSheet, fetchFresh, useDay } from "./shared";

export type ClosedMinistry = { tenantId: string; name: string; role: string; timeZone: string; closedAt: string; erasedAfter: string };

/** What a closing ministry shows instead of its screens: the owner can keep it; everyone else is told and keeps what is theirs. */
export function ClosedScreen({ ministry, hasOtherMinistry }: { ministry: ClosedMinistry; hasOtherMinistry: boolean }) {
  const t = useTranslations("MinistryClosing"), day = useDay(ministry.timeZone);
  const [sheet, setSheet] = useState<{ fresh: boolean } | null>(null), [asking, setAsking] = useState(false);
  const owner = ministry.role === "owner", left = closingDaysLeft(ministry.erasedAfter, ministry.timeZone);
  async function keep() { setAsking(true); const fresh = await fetchFresh(ministry.tenantId); setAsking(false); setSheet({ fresh }); }
  return <main className="flex min-h-dvh flex-col items-center px-6 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]" data-closed-ministry={owner ? "owner" : "member"}>
    <p className="flex items-center gap-2 font-semibold md:self-start"><HarvestLogo className="size-7" />{t("brand")}</p>
    <div className="flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
      <Illustration name={owner ? "ministryWaiting" : "ministryYours"} size="lg" />
      <h1 className="text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">{t(owner ? "closedTitle" : "memberTitle", { name: ministry.name })}</h1>
      <p className="text-muted-foreground">{owner ? t("nothingErased") : t("memberText", { date: day(ministry.erasedAfter) })}</p>
      {owner && <Card className="w-full gap-3 rounded-2xl p-4 text-start shadow-soft">
        <p className="flex flex-wrap items-baseline gap-2 text-[15px]">{t.rich("daysLeft", { days: left, n: (chunks) => <span className="text-3xl font-bold tabular-nums">{chunks}</span> })}</p>
        <Progress value={(left / CLOSING_DAYS) * 100} aria-label={t("daysLeftLabel")} className="[&>[data-slot=progress-indicator]]:bg-[var(--hv-blue)]" />
        <p className="flex justify-between gap-3 text-xs text-muted-foreground"><span>{t("closedOn", { date: day(ministry.closedAt) })}</span><span>{t("erasedOn", { date: day(ministry.erasedAfter) })}</span></p>
      </Card>}
      <div className="flex w-full flex-col gap-2">
        {owner ? <Button type="button" data-accent-action="" className={bigButton} disabled={asking} onClick={() => void keep()}>{t("keep")}</Button>
          : <Button asChild data-accent-action="" className={bigButton}><Link href="/account/learning" prefetch={false}>{t("courseLink")}</Link></Button>}
        <Button asChild variant="secondary" className={bigButton}>{owner && hasOtherMinistry ? <Link href="/" prefetch={false}>{t("switch")}</Link> : <Link href={personalHomePath} prefetch={false}>{t("home")}</Link>}</Button>
      </div>
    </div>
    {sheet && <ClosingSheet mode="keep" open onOpenChange={(open) => { if (!open) setSheet(null); }} fresh={sheet.fresh} tenantId={ministry.tenantId} name={ministry.name} erasedOn={day(ministry.erasedAfter)}
      returnTo={`/workspaces/${ministry.tenantId}/home`} onDone={() => window.location.replace(`/workspaces/${ministry.tenantId}/home?kept=1`)} />}
  </main>;
}
