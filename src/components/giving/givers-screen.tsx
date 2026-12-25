/** Harvest-owned: the year's givers (missing screens `givers`). No kit code; the shared screen frame, chips, search and rows. One row for each person; a second currency is a second amount under the first. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Plus, Search, User, Users } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { InitialsCircle } from "@/components/initials-circle";
import { QuickGift } from "@/components/quick-create/quick-gift";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { shortCents } from "@/lib/fundraising";
import { cn } from "@/lib/utils";
import { line, MoneyScreen, rowClass } from "./giving-people-parts";

export type GiverItem = { key: string; contactId: string | null; name: string | null; amounts: { currency: string; cents: string }[]; /** "Every month", "3 gifts, last on November 8", worded by the server. */ about: string; recurring: boolean; first: boolean };

export function GiversScreen({ tenantId, year, givers, canRecord }: { tenantId: string; year: number; givers: GiverItem[]; canRecord: boolean }) {
  const t = useTranslations("GivingPeople.givers"), locale = useLocale();
  const router = useRouter(), [recording, setRecording] = useState(false);
  const [query, setQuery] = useState(""), [tab, setTab] = useState<"all" | "recurring" | "first">("all");
  const needle = query.trim().toLocaleLowerCase();
  const shown = givers.filter((giver) => (tab === "all" || (tab === "recurring" ? giver.recurring : giver.first)) && (!needle || (giver.name ?? "").toLocaleLowerCase().includes(needle)));
  return <MoneyScreen title={t("title")} status={String(year)} back={`/workspaces/${tenantId}/giving/gifts`} backLabel={t("back")} data-givers="">
    {recording && <QuickGift tenantId={tenantId} onSaved={() => router.refresh()} onClose={() => setRecording(false)} />}
    {givers.length === 0 ? <EmptyState icon={Users} illustration="emptyGiving" title={t("empty")}
      action={canRecord ? <Button type="button" data-round="" className="min-h-11 rounded-full px-5 max-lg:min-h-12 max-lg:w-full" onClick={() => setRecording(true)}><Plus aria-hidden="true" />{t("recordGift")}</Button> : undefined} /> : <>
      <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(event) => setQuery(event.target.value)} className="h-12 rounded-full bg-card ps-11 shadow-soft" /></div>
      <ChipRow label={t("show")} labelHidden className="mx-0 px-0" chips={(["all", "recurring", "first"] as const).map((id) => ({ id, label: t(id), active: tab === id, onSelect: () => setTab(id) }))} />
      {shown.length === 0 ? <EmptyState icon={Search} size="compact" title={t("noMatch")} /> : <Card className="gap-0 overflow-hidden p-0"><ul>{shown.map((giver) => {
        const inside = <>
          <InitialsCircle name={giver.name ?? "?"}>{giver.name ? undefined : <User aria-hidden="true" className="size-4" />}</InitialsCircle>
          <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{giver.name ?? t("noName")}</span><span className="block truncate text-sm text-muted-foreground">{giver.about}</span></span>
          <span className="flex shrink-0 flex-col items-end text-[15px] font-semibold tabular-nums">{giver.amounts.map((amount) => <span key={amount.currency}>{shortCents(amount.cents, amount.currency, locale)}</span>)}</span>
        </>;
        return <li key={giver.key} className={line} data-giver={giver.name ?? ""}>{giver.contactId
          ? <Link href={`/workspaces/${tenantId}/crm/people/${giver.contactId}`} prefetch={false} className={cn(rowClass, "hover:bg-accent/40")}>{inside}</Link>
          : <div className={rowClass}>{inside}</div>}</li>;
      })}</ul></Card>}
    </>}
  </MoneyScreen>;
}
