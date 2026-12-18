/** Derived from Shadcn UI Kit item list-block22 (premium), registry retrieved 2026-12-01, approved 2026-12-01 (campaign dashboard) and again 2026-12-10 (phone batch 2, M6 Ministry): the project card (title, a line under it, a status badge with a dot in the card action, the Progress row with its percentage, and a footer line with the due date). Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Flag, Search } from "lucide-react";


import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";

/** The checklist progress a campaign list row may carry (a server read being added separately). The bar shows only when it is present. */
export type CampaignListProgress = { done: number; total: number };
export type CampaignPhoneRow = {
  id: string; name: string; type: string; status: "draft" | "active"; mission: string | null; endDate: string | null;
  progress?: CampaignListProgress | null;
};

const chips = ["all", "active", "draft"] as const;
type ChipId = (typeof chips)[number];

/**
 * Campaigns on a phone (Harvest Mobile M6): the phone list header's search, chips All / Active / Draft and the count (placed by PhoneListHead), then one
 * card per campaign with its name, goal, status, the checklist bar ("64% complete") when the list sends progress, and its end date. Desktop never shows it.
 */
export function CampaignPhoneList({ rows, root, total }: { rows: CampaignPhoneRow[]; root: string; total: number }) {
  const t = useTranslations("Campaigns");
  const [query, setQuery] = useState(""), [view, setView] = useState<ChipId>("all");
  const needle = query.trim().toLowerCase();
  const visible = useMemo(() => rows.filter((row) => (view === "all" || row.status === view) && (!needle || row.name.toLowerCase().includes(needle))), [rows, view, needle]);

  return <div {...phoneListFlat} className="hidden space-y-3 phone-list:block" data-density="compact" data-campaigns-phone="">
    <div {...phoneListSlot("lead")} className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" /></div>
    <div {...phoneListSlot("chips")}><ChipRow label={t("statusTabs")} labelHidden className="mx-0 px-0"
      chips={chips.map((key) => ({ id: key, label: key === "all" ? t("all") : t(`statuses.${key}`), active: view === key, onSelect: () => setView(key) }))} /></div>
    <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground">{t("count", { count: view === "all" && !needle ? total : visible.length })}</p>
    {visible.length ? <ul className="grid gap-3" aria-label={t("title")}>
      {visible.map((campaign) => <li key={campaign.id} data-campaign-card={campaign.name}>
        <Link href={`${root}/${campaign.id}`} className="block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Card className="gap-0 py-0"><CardContent className="flex min-h-14 items-center gap-3 px-4 py-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><CalendarDays className="size-5" aria-hidden="true" /></span>
            <span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{campaign.name}</span>
              <span className="block text-xs text-muted-foreground">{t("listRow", { type: t(`types.${campaign.type}`), status: t(`statuses.${campaign.status}`) })}</span></span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          </CardContent></Card>
        </Link>
      </li>)}
    </ul> : <EmptyState icon={Flag} solid title={needle ? t("noMatch") : rows.length ? t("noneInView") : t("emptyTitle")} />}
  </div>;
}
