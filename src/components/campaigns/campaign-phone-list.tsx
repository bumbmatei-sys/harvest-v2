/** Derived from Shadcn UI Kit item list-block22 (premium), registry retrieved 2026-12-01, approved 2026-12-01 (campaign dashboard) and again 2026-12-10 (phone batch 2, M6 Ministry): the project card (title, a line under it, a status badge with a dot in the card action, the Progress row with its percentage, and a footer line with the due date). Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";

import { useRemembered } from "@/hooks/use-remembered";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check, ChevronRight, Flag, LayoutGrid, List, Search, SlidersHorizontal } from "lucide-react";
import { z } from "zod";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { TypePicture } from "@/components/campaigns/type-picture";
import { SidePaneButton } from "@/components/side-pane/side-pane-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { recallView, rememberView } from "@/lib/remembered-view";
import { cn } from "@/lib/utils";
import { taskPercent, type campaignTypes } from "@/lib/campaigns";

/** Task completion progress a campaign list row may carry (null when a project has no tasks). The bar shows only when it is present. */
export type CampaignListProgress = { done: number; total: number };
export type CampaignPhoneRow = {
  id: string; name: string; type: (typeof campaignTypes)[number]; status: "draft" | "active"; mission: string | null; endDate: string | null; tasks: number;
  progress?: CampaignListProgress | null;
};

const chips = ["all", "active"] as const;
type ChipId = (typeof chips)[number];

const layout = z.enum(["list", "cards"]);
const percentOf = (row: CampaignPhoneRow) => row.progress ? taskPercent(row.progress.done, row.progress.total) : null;

/**
 * The project list: search, the chips All / Active / Completed and the count, then the projects. A phone shows one card each (Harvest Mobile M6, navigation
 * reference; the header places come from PhoneListHead). A wide screen has the same filters, adds Planning as a chip (a phone has it in its ••• sheet) and shows
 * the projects as rows or as the same cards, whichever the person chose last.
 */
export function CampaignPhoneList({ rows, root, total, completed = false, archived = false, create = null }: { /** Where a new project starts, for people who may start one. */ create?: { href: string; label: string } | null; rows: CampaignPhoneRow[]; root: string; total: number; /** The Completed view (archived or ended campaigns), a page of its own: `?status=completed`. */ completed?: boolean; /** The Archived view, `?status=archived`. */ archived?: boolean; }) {
  const t = useTranslations("Campaigns"), project = useTranslations("CampaignProject"), crm = useTranslations("Crm");
  const [query, setQuery] = useRemembered<string>("search", ""), [view, setView] = useRemembered<ChipId>("view", "all", chips);
  const needle = query.trim().toLowerCase();
  const [shape, setShape] = useState<z.infer<typeof layout>>("list");
  useEffect(() => { const saved = recallView(window.sessionStorage, "projects:layout", layout); if (saved) queueMicrotask(() => setShape(saved)); }, []);
  const chooseShape = (value: string) => { const next = layout.safeParse(value); if (next.success) { setShape(next.data); rememberView(window.sessionStorage, "projects:layout", next.data); } };
  const visible = useMemo(() => rows.filter((row) => (completed || archived || view === "all" || row.status === view) && (!needle || row.name.toLowerCase().includes(needle))), [rows, view, needle, completed, archived]);
  const filterItems = [...chips.map((key) => ({ id: key, label: key === "all" ? t("all") : t(`statuses.${key}`), active: !completed && !archived && view === key, ...(completed || archived ? { href: root } : { onSelect: () => setView(key) }) })),
    { id: "completed", label: t("statuses.completed"), active: completed, href: `${root}?status=completed` },
    { id: "archived", label: project("archived"), active: archived, href: `${root}?status=archived` }];

  return <div {...phoneListFlat} className="space-y-3" data-density="compact" data-campaigns-list="">
    <div {...phoneListFlat} className="flex flex-wrap items-center gap-2 lg:flex-nowrap">
      <div {...phoneListSlot("chips")} className="min-w-0 lg:flex-1"><ChipRow label={t("statusTabs")} labelHidden className="mx-0 px-0 lg:flex-nowrap" chips={filterItems} /></div>
      <div {...phoneListSlot("lead")} className="relative lg:w-64 lg:shrink-0"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("searchProjects")} placeholder={t("searchProjects")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 lg:h-9 lg:min-h-9 lg:rounded-md dark:bg-card" /></div>
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="icon" aria-label={crm("filters")} title={crm("filters")} className="size-9 shrink-0 max-lg:hidden"><SlidersHorizontal className="size-4" aria-hidden="true" /></Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-48 p-1.5">
          <div className="flex flex-col gap-0.5">
            {filterItems.map((item) => "href" in item
              ? <Button key={item.id} variant="ghost" size="sm" asChild className="justify-between font-normal"><Link href={item.href}>{item.label}{item.active && <Check className="size-4" aria-hidden="true" />}</Link></Button>
              : <Button key={item.id} type="button" variant="ghost" size="sm" className="justify-between font-normal" onClick={item.onSelect}>{item.label}{item.active && <Check className="size-4" aria-hidden="true" />}</Button>)}
          </div>
        </PopoverContent>
      </Popover>
      <ToggleGroup type="single" variant="outline" value={shape} aria-label={t("layout")} onValueChange={chooseShape} className="shrink-0 max-lg:hidden">
        <ToggleGroupItem value="list" aria-label={t("layoutList")}><List aria-hidden="true" /></ToggleGroupItem>
        <ToggleGroupItem value="cards" aria-label={t("layoutCards")}><LayoutGrid aria-hidden="true" /></ToggleGroupItem>
      </ToggleGroup>
    </div>
    <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground lg:hidden"><span className="[[data-unified-phone]_&]:sr-only">{t("count", { count: (completed || archived || view === "all") && !needle ? total : visible.length })}</span></p>
    {visible.length ? <>
    {shape === "list" && <ItemGroup aria-label={t("title")} className="gap-2 max-lg:hidden">
      {visible.map((campaign) => { const percent = percentOf(campaign); return <div key={campaign.id} role="listitem" className="flex items-center gap-1" data-campaign-row={campaign.name}><Item variant="outline" asChild>
        <Link href={`${root}/${campaign.id}`} className="min-w-0 flex-1 bg-card">
          <ItemMedia><TypePicture type={campaign.type} className="aspect-[4/3] w-20 rounded-md" /></ItemMedia>
          <ItemContent className="min-w-0"><ItemTitle className="max-w-full break-words">{campaign.name}</ItemTitle>
            <ItemDescription>{t("listRowTasks", { type: t(`types.${campaign.type}`), count: campaign.tasks })}</ItemDescription></ItemContent>
          {percent !== null && <span className="flex w-40 flex-col gap-1.5"><Progress value={percent} aria-label={t("percentComplete", { percent })} className="h-[5px] bg-muted" />
            <span className="text-muted-foreground text-xs">{t("percentComplete", { percent })}</span></span>}
          <Badge variant="secondary">{archived ? project("archived") : t(`statuses.${campaign.status}`)}</Badge><ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      </Item>
        {/* Phase 0 S5: the campaign summary in the shared side pane, beside the list. */}
        <SidePaneButton target={{ view: "campaign", id: campaign.id }} name={campaign.name} /></div>; })}
    </ItemGroup>}
    <ul className={cn("grid gap-4 lg:grid-cols-2 2xl:grid-cols-3", shape === "list" && "lg:hidden")} aria-label={t("title")}>
      {visible.map((campaign) => {
        const percent = percentOf(campaign);
        return <li key={campaign.id} data-campaign-card={campaign.name}>
          <Link href={`${root}/${campaign.id}`} className="bg-card block rounded-[15px] border p-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <span className="flex min-h-11 items-center gap-3">
              <TypePicture type={campaign.type} className="h-11 w-14 shrink-0 rounded-[10px]" />
              <span className="min-w-0 flex-1"><span className="block break-words text-sm font-[550]">{campaign.name}</span>
                <span className="text-muted-foreground block text-[13px]">{t("listRowTasks", { type: t(`types.${campaign.type}`), count: campaign.tasks })}</span></span>
              {archived ? <Badge variant="secondary">{project("archived")}</Badge> : <Badge variant="secondary" className="max-lg:hidden">{t(`statuses.${campaign.status}`)}</Badge>}
              <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
            </span>
            {percent !== null && <span className="mt-3 flex flex-col gap-1.5">
              <Progress value={percent} aria-label={t("percentComplete", { percent })} className="h-[5px] bg-muted" />
              <span className="text-muted-foreground text-xs">{t("percentComplete", { percent })}</span>
            </span>}
          </Link>
        </li>;
      })}
    </ul></> : <EmptyState illustration={needle || rows.length ? undefined : "emptyList"} icon={Flag} solid title={needle ? t("noMatch") : rows.length ? t("noneInView") : t(total ? "emptyPage" : archived ? "emptyArchived" : completed ? "emptyCompleted" : "phoneEmptyTitle")}
      action={create && !needle && !rows.length && !total && !archived && !completed ? <Button asChild size="responsive" data-round="" className="rounded-full px-5 lg:hidden"><Link href={create.href}>{create.label}</Link></Button> : undefined} />}
  </div>;
}
