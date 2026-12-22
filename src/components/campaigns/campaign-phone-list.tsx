/** Derived from Shadcn UI Kit item list-block22 (premium), registry retrieved 2026-12-01, approved 2026-12-01 (campaign dashboard) and again 2026-12-10 (phone batch 2, M6 Ministry): the project card (title, a line under it, a status badge with a dot in the card action, the Progress row with its percentage, and a footer line with the due date). Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight, Flag, Search } from "lucide-react";


import { AppTile } from "@/components/phone-nav/app-dock";
import { phoneAppPresentation } from "@/lib/phone-apps";
import { ProjectPeek, type PeekProject } from "@/components/campaigns/project-peek";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useSheetHistory } from "@/hooks/use-sheet-history";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";

/** The checklist progress a campaign list row may carry (a server read being added separately). The bar shows only when it is present. */
export type CampaignListProgress = { done: number; total: number };
export type CampaignPhoneRow = {
  id: string; name: string; type: string; status: "draft" | "active"; mission: string | null; endDate: string | null; tasks: number;
  progress?: CampaignListProgress | null;
};

const chips = ["all", "active"] as const;
type ChipId = (typeof chips)[number];

/**
 * Campaigns on a phone (Harvest Mobile M6): the phone list header's search, chips All / Active / Completed (navigation reference) and the count (placed by PhoneListHead), then one
 * card per campaign with its name, goal, status, the checklist bar ("64% complete") when the list sends progress, and its end date. Desktop never shows it.
 */
export function CampaignPhoneList({ rows, root, total, completed = false, planning = false, writable = false }: { rows: CampaignPhoneRow[]; root: string; total: number; /** The Completed view (archived or ended campaigns), a page of its own: `?status=completed`. */ completed?: boolean; /** The Planning view from the ••• sheet (`?status=planning`), a page of its own too. */ planning?: boolean; /** campaigns:write: the project sheet offers Add task. */ writable?: boolean }) {
  const t = useTranslations("Campaigns");
  const [query, setQuery] = useState(""), [view, setView] = useState<ChipId>("all");
  const unified = useUnifiedPhone();
  const [peek, setPeek] = useState<{ project: PeekProject; open: boolean } | null>(null);
  const sheetHistory = useSheetHistory(() => setPeek((current) => current && { ...current, open: false }));
  function openPeek(event: React.MouseEvent, project: PeekProject) {
    // Modified clicks and the earlier phone menu keep the plain link to the project's page.
    if (!unified || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setPeek({ open: true, project });
    sheetHistory.opened();
  }
  const needle = query.trim().toLowerCase();
  const visible = useMemo(() => rows.filter((row) => (completed || view === "all" || row.status === view) && (!needle || row.name.toLowerCase().includes(needle))), [rows, view, needle, completed]);

  return <div {...phoneListFlat} className="hidden space-y-3 phone-list:block" data-density="compact" data-campaigns-phone="">
    <div {...phoneListSlot("lead")} className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("searchProjects")} placeholder={t("searchProjects")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" /></div>
    <div {...phoneListSlot("chips")}><ChipRow label={t("statusTabs")} labelHidden className="mx-0 px-0"
      chips={[...chips.map((key) => ({ id: key, label: key === "all" ? t("all") : t(`statuses.${key}`), active: !completed && !planning && view === key, ...(completed || planning ? { href: root } : { onSelect: () => setView(key) }) })),
        { id: "completed", label: t("statuses.completed"), active: completed, href: `${root}?status=completed` }]} /></div>
    <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("count", { count: (completed || view === "all") && !needle ? total : visible.length })}</span></p>
    {visible.length ? <ul className="grid gap-4" aria-label={t("title")}>
      {visible.map((campaign) => {
        const percent = campaign.progress && campaign.progress.total > 0 ? Math.round((campaign.progress.done / campaign.progress.total) * 100) : null;
        return <li key={campaign.id} data-campaign-card={campaign.name}>
          <Link href={`${root}/${campaign.id}`} data-no-route-skeleton={unified ? "" : undefined}
            onClick={(event) => openPeek(event, { id: campaign.id, name: campaign.name, percent, archived: completed && !campaign.progress, summary: t("listRowTasks", { type: t(`types.${campaign.type}`), count: campaign.tasks }) })} className="bg-card block rounded-[15px] border p-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span className="flex min-h-11 items-center gap-3">
              <AppTile app={phoneAppPresentation("projects")} className="size-8 rounded-[9px] [&>svg]:size-[18px]" />
              <span className="min-w-0 flex-1"><span className="block break-words text-sm font-[550]">{campaign.name}</span>
                <span className="text-muted-foreground block text-[13px]">{t("listRowTasks", { type: t(`types.${campaign.type}`), count: campaign.tasks })}</span></span>
              <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
            </span>
            {percent !== null && <span className="mt-3 flex flex-col gap-1.5">
              <Progress value={percent} aria-label={t("percentComplete", { percent })} className="h-[5px] bg-muted" />
              <span className="text-muted-foreground text-xs">{t("percentComplete", { percent })}</span>
            </span>}
          </Link>
        </li>;
      })}
    </ul> : <EmptyState icon={Flag} solid title={needle ? t("noMatch") : rows.length ? t("noneInView") : t("emptyTitle")} />}
    <ProjectPeek root={root} project={peek?.project ?? null} open={peek?.open ?? false} writable={writable} onClose={sheetHistory.close} onLeave={sheetHistory.leave} />
  </div>;
}
