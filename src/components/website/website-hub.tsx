/** Harvest-owned composition of the shared phone list header, and ToolRows (founder's navigation reference, Website screen). No kit code; notes in docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink, Search } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { toolView, useToolChips, type ToolView } from "@/components/phone-nav/tool-chips";
import { ToolRows } from "@/components/phone-nav/tool-rows";
import { Input } from "@/components/ui/input";

export type WebsiteRow = { id: string; title: string; detail: string; href: string; editedAt?: string | null };

export function WebsiteHub({ rows, publicPage }: { rows: readonly WebsiteRow[]; publicPage: string | null }) {
  const t = useTranslations("WebsiteHub");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ToolView>("all");
  const tool = useToolChips<never>({ view, onView: setView, filters: [], filter: null, onFilter: () => undefined });
  const needle = query.trim().toLowerCase();
  const found = rows.filter((row) => !needle || row.title.toLowerCase().includes(needle));
  // The ministry page keeps no edit time, so Recent puts it last, also behind a part with nothing edited yet.
  const shown = view === "recent" ? toolView([...found].sort((a, b) => Number(a.id === "page") - Number(b.id === "page")), view, (row) => row.editedAt) : found;
  return <PhoneListHead className="min-w-0 space-y-4" data-website-hub="">
    <h1 className="text-page-title font-semibold tracking-tight phone-list:sr-only">{t("title")}</h1>
    <div {...phoneListSlot("lead")} className="relative min-w-0">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 rounded-[13px] ps-10" />
    </div>
    <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
      <PhoneMoreSheet pin="website" title={t("title")} actions={publicPage ? [{ id: "view", label: t("viewPage"), icon: ExternalLink, href: publicPage, external: true }] : []} />
    </div>
    <div {...phoneListSlot("chips")}><ChipRow label={t("views")} labelHidden className="mx-0 px-0" chips={tool.chips} /></div>
    {shown.length
      ? <ToolRows app="website" label={t("title")} rows={shown.map((row) => ({ id: row.id, title: row.title, subtitle: [row.detail], href: row.href, data: { "data-website-row": row.id } }))} />
      : <EmptyState icon={Search} size="compact" title={t("noMatch")} />}
  </PhoneListHead>;
}
