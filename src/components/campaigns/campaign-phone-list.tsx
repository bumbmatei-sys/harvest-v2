/** Derived from Shadcn UI Kit item list-block22 (premium), registry retrieved 2026-12-01, approved 2026-12-01 (campaign dashboard) and again 2026-12-10 (phone batch 2, M6 Ministry): the project card (title, a line under it, a status badge with a dot in the card action, the Progress row with its percentage, and a footer line with the due date). Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, Flag, Search } from "lucide-react";

import { cn } from "@/lib/utils";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  CardAction,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";

/** The checklist progress a campaign list row may carry (a server read being added separately). The bar shows only when it is present. */
export type CampaignListProgress = { done: number; total: number };
export type CampaignPhoneRow = {
  id: string; name: string; type: string; status: "draft" | "active"; mission: string | null; endDate: string | null;
  progress?: CampaignListProgress | null;
};

const statusMeta = {
  active: { dot: "bg-success" },
  draft: { dot: "bg-muted-foreground" },
};
const chips = ["all", "active", "draft"] as const;
type ChipId = (typeof chips)[number];

/**
 * Campaigns on a phone (Harvest Mobile M6): the phone list header's search, chips All / Active / Draft and the count (placed by PhoneListHead), then one
 * card per campaign with its name, goal, status, the checklist bar ("64% complete") when the list sends progress, and its end date. Desktop never shows it.
 */
export function CampaignPhoneList({ rows, root, total }: { rows: CampaignPhoneRow[]; root: string; total: number }) {
  const t = useTranslations("Campaigns"), format = useFormatter();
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
      {visible.map((campaign) => {
        const percent = campaign.progress && campaign.progress.total > 0 ? Math.round((campaign.progress.done / campaign.progress.total) * 100) : null;
        return <li key={campaign.id} data-campaign-card={campaign.name}>
          <Link href={`${root}/${campaign.id}`} className="block rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <Card className="h-full gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="break-words">{campaign.name}</CardTitle>
                <CardDescription className="line-clamp-2 text-xs">
                  {campaign.mission?.trim() || t(`types.${campaign.type}`)}
                </CardDescription>
                <CardAction>
                  <Badge variant="outline">
                    <span
                      className={cn(
                        "size-1.5 rounded-full",
                        statusMeta[campaign.status].dot,
                      )}
                    />
                    {t(`statuses.${campaign.status}`)}
                  </Badge>
                </CardAction>
              </CardHeader>
              {percent !== null && <CardContent className="flex flex-col gap-2 px-4" data-campaign-progress="">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">{t("progress")}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {t("percentComplete", { percent })}
                  </span>
                </div>
                <Progress
                  value={percent}
                  className="h-1.5"
                  aria-label={t("progressOf", { name: campaign.name })}
                />
              </CardContent>}
              {campaign.endDate && <CardFooter className="text-muted-foreground px-4 text-xs">
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <CalendarDays className="size-3.5" aria-hidden="true" />
                  {t("until", { date: format.dateTime(new Date(`${campaign.endDate}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) })}
                </span>
              </CardFooter>}
            </Card>
          </Link>
        </li>;
      })}
    </ul> : <EmptyState icon={Flag} solid title={needle ? t("noMatch") : rows.length ? t("noneInView") : t("emptyTitle")} />}
  </div>;
}
