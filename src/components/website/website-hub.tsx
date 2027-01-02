/** Harvest-owned composition of the shared phone list header, and ToolRows (founder's navigation reference, Website screen). No kit code; notes in docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Church, Ellipsis, ExternalLink, Globe, HandCoins, Heart, Link2, Newspaper, QrCode, Search } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { phoneAppPresentation } from "@/lib/phone-apps";
import type { AppIcon } from "@/lib/phone-icons";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { StatusBadge } from "@/components/status-badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { StatusTone } from "@/lib/status-tone";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { toolView, useToolChips, type ToolView } from "@/components/phone-nav/tool-chips";
import { ToolRows } from "@/components/phone-nav/tool-rows";
import { Input } from "@/components/ui/input";

export type WebsiteRow = { id: string; title: string; detail: string; href: string; editedAt?: string | null; state?: { label: string; tone: StatusTone } };

/** Each row's own picture in the tool's colour. */
const rowIcons: Record<string, AppIcon> = { bio: Link2, page: Church, directory: phoneAppPresentation("churches").icon, domains: Globe, journal: Newspaper, givePage: Heart, givingPages: HandCoins, eventPages: CalendarDays, qrPages: QrCode };

export function WebsiteHub({ title, searchLabel, rows, publicPage }: { title: string; searchLabel: string; rows: readonly WebsiteRow[]; publicPage: string | null }) {
  const t = useTranslations("WebsiteHub");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ToolView>("all");
  const tool = useToolChips<never>({ view, onView: setView, filters: [], filter: null, onFilter: () => undefined });
  const needle = query.trim().toLowerCase();
  const found = rows.filter((row) => !needle || row.title.toLowerCase().includes(needle));
  // Parts that keep no edit time come last under Recent, also behind a part with nothing edited yet.
  const shown = view === "recent" ? toolView([...found].sort((a, b) => Number(!("editedAt" in a)) - Number(!("editedAt" in b))), view, (row) => row.editedAt) : found;
  const actions = publicPage ? [{ id: "view", label: t("viewPage"), icon: ExternalLink, href: publicPage, external: true }] : [];
  return <PhoneListHead className="mx-auto w-full min-w-0 space-y-4 lg:max-w-2xl" data-website-hub="">
    <div {...phoneListFlat} className="flex items-center justify-between gap-3">
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{title}</h1>
      {actions.length > 0 && <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("more")} className="max-lg:hidden" data-website-more=""><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">{actions.map((action) => <DropdownMenuItem key={action.id} asChild className="min-h-11"><a href={action.href} target="_blank" rel="noopener"><action.icon aria-hidden="true" />{action.label}</a></DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu>}
    </div>
    <div {...phoneListSlot("lead")} className="relative min-w-0">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={searchLabel} placeholder={searchLabel} className="min-h-11 rounded-[13px] ps-10" />
    </div>
    <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1 lg:hidden">
      <PhoneMoreSheet pin="website" title={t("title")} actions={actions} />
    </div>
    <div {...phoneListSlot("chips")}><ChipRow label={t("views")} labelHidden className="mx-0 px-0" chips={tool.chips} /></div>
    {shown.length
      ? <ToolRows app="website" label={title} rows={shown.map((row) => ({ id: row.id, title: row.title, subtitle: [row.detail && <bdi key="detail">{row.detail}</bdi>], href: row.href, media: <AppTile app={{ icon: rowIcons[row.id] ?? Globe, tone: phoneAppPresentation("website").tone }} className="size-6 rounded-[7px] [&>svg]:size-[15px]" />, data: { "data-website-row": row.id },
        end: row.state && <><StatusBadge tone={row.state.tone} label={row.state.label} dot /><ChevronRight aria-hidden="true" className="size-[15px] rtl:rotate-180" /></> }))} />
      : <EmptyState icon={Search} size="compact" title={t("noMatch")} />}
  </PhoneListHead>;
}
