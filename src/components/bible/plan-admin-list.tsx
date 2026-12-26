/** Harvest-owned composition, no kit code of its own: PhoneListHead, PhoneMoreSheet, PhoneRoundButton, the shared Home rows (HomeLine, HomeTile) and EmptyState. Notes: docs/ui-sources.md. */
"use client";
import { cn } from "@/lib/utils";
import { BuilderHeader } from "@/components/builder/builder-phone";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BookOpenCheck, Plus, Search } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { HomeLine, HomeTile } from "@/components/home/home-group";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const planStatusKey = { draft: "statusDraft", submitted: "statusSubmitted", approved: "statusApproved", rejected: "statusRejected", suspended: "statusSuspended" } as const;

export function PlanAdminList({ base, plans }: { base: string; plans: { id: string; title: string; days: number; status: keyof typeof planStatusKey }[] }) {
  const t = useTranslations("ReadingPlanEditor");
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase(), shown = plans.filter((plan) => !needle || plan.title.toLowerCase().includes(needle));
  // With no plan yet there is nothing to search or count: the phone draws Back, the title and More in one header row, as Ads and Waiting do.
  const none = plans.length === 0;
  return <PhoneListHead data-density="comfortable" className="mx-auto w-full max-w-3xl min-w-0 space-y-4" {...(none ? { "data-phone-fullscreen": "", "data-builder-screen": "", "data-tablet-screen": "list", "data-phone-list-head": undefined } : {})}>
    {none && <div className="contents lg:hidden"><BuilderHeader title={t("title")} backHref={`${base.split("/").slice(0, 3).join("/")}/home`} menu={<PhoneMoreSheet title={t("title")} />} /></div>}
    <div {...phoneListFlat} className={cn("flex items-center justify-between gap-3", none && "max-lg:hidden")}>
      <div {...phoneListFlat} className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
        <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden">{t("count", { count: plans.length })}</p></div>
      <div {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1">
        {!none && <PhoneMoreSheet title={t("title")} />}
        <PhoneRoundButton asChild label={t("newPlan")} data-list-add className="hidden phone-list:inline-flex"><Link href={`${base}/new`} prefetch={false}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton>
        <Button asChild className="min-h-11 max-lg:hidden"><Link href={`${base}/new`} prefetch={false}><Plus aria-hidden="true" />{t("newPlan")}</Link></Button>
      </div>
    </div>
    {plans.length === 0 ? <EmptyState illustration="emptyReading" icon={BookOpenCheck} headingLevel={2} title={t("empty")}
      action={<Button asChild className="h-12 rounded-xl px-6"><Link href={`${base}/new`} prefetch={false}>{t("newPlan")}</Link></Button>} />
      : <>
        <div {...phoneListSlot("lead")} className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" /></div>
        {shown.length ? <ul data-phone-rows="">{shown.map((plan) => <li key={plan.id}><HomeLine href={`${base}/${plan.id}`} title={plan.title} subtitle={t("listLine", { days: plan.days, status: t(planStatusKey[plan.status]) })} left={<HomeTile app="readingPlans" />} /></li>)}</ul>
          : <EmptyState icon={Search} title={t("noMatches")} size="compact" />}
      </>}
  </PhoneListHead>;
}
