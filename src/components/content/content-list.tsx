/** Harvest-owned composition of shared pieces (PhoneListHead, ToolRows, ChipRow, PhoneSheet, DataTable, StatusBadge); no kit code of its own. Notes: docs/ui-sources.md. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { FileText, Mail, Plus, Search, Send } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { PhoneSheet, PhoneSheetContent, phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { ToolRows } from "@/components/phone-nav/tool-rows";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { contentHref, contentStatuses, type ContentItem, type ContentPage, type ContentSource, type ContentState, type ContentStatus } from "@/lib/content-list";
import { phoneAppPresentation } from "@/lib/phone-apps";
import type { StatusTone } from "@/lib/status-tone";
import { useHydrated } from "@/hooks/use-hydrated";
import { useIsMobile } from "@/hooks/use-mobile";
import { useOnNewServerData } from "@/hooks/use-server-rows";

const tones: Record<ContentState, StatusTone> = { draft: "neutral", scheduled: "info", missed: "danger", sending: "pending", published: "success", partial: "warning", failed: "danger", cancelled: "neutral" };
const apps: Record<ContentSource, string> = { post: "social", email: "newsletter", article: "website" };

export function ContentList({ tenantId, timeZone, initial }: { tenantId: string; /** The ministry's, as in the editors. */ timeZone: string; initial: ContentPage }) {
  const t = useTranslations("ContentList"), format = useFormatter(), mobile = useIsMobile(), hydrated = useHydrated();
  const [status, setStatus] = useRemembered<ContentStatus>("status", "all", contentStatuses), [query, setQuery] = useRemembered<string>("search", ""), [search, setSearch] = useState("");
  const [data, setData] = useState(initial), [busy, setBusy] = useState(false), [error, setError] = useState(false), [creating, setCreating] = useState(false), [attempt, setAttempt] = useState(0);
  const root = `/workspaces/${tenantId}`, served = useRef(true), asked = useRef(0);
  useEffect(() => { const timer = window.setTimeout(() => setSearch(query.trim()), 300); return () => window.clearTimeout(timer); }, [query]);

  async function load(cursor: string | null) {
    const turn = ++asked.current;
    setBusy(true); setError(false);
    const params = new URLSearchParams({ status, q: search, ...(cursor ? { cursor } : {}) });
    const next = await fetch(`/api/workspaces/${tenantId}/content?${params}`, { cache: "no-store" }).then((response) => response.ok ? response.json() as Promise<ContentPage> : null, () => null);
    // An answer to an older question is dropped.
    if (turn !== asked.current) return;
    setBusy(false);
    if (!next) { setError(true); return; }
    setData((current) => cursor ? { ...next, items: [...current.items, ...next.items] } : next);
  }
  useEffect(() => {
    if (served.current && status === "all" && !search) return;
    served.current = false;
    void load(null);
    // `load` reads the current status and search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, search, attempt]);

  useOnNewServerData(initial, () => {
    if (status !== "all" || search) { void load(null); return; }
    asked.current++;
    setData(initial);
    setBusy(false);
    setError(false);
  });

  const can = (source: ContentSource) => data.readable.includes(source) || data.failed.includes(source);
  const creates = [
    { id: "post" as const, label: t("newPost"), icon: Send, href: `${root}/social/compose` },
    { id: "email" as const, label: t("newEmail"), icon: Mail, href: `${root}/newsletter/campaigns?create=newsletter` },
    { id: "article" as const, label: t("newArticle"), icon: FileText, href: `${root}/blog?create=article` },
  ].filter((entry) => can(entry.id));
  const title = (item: ContentItem) => item.title.trim() || t("untitled");
  // The reader's own time zone: written once the page is theirs.
  const when = (item: ContentItem) => hydrated ? format.dateTime(new Date(item.at), { month: "short", day: "numeric", year: "numeric", timeZone }) : "";
  const badge = (item: ContentItem) => <StatusBadge tone={tones[item.state]} label={t(`states.${item.state}`)} dot />;
  const chips = contentStatuses.map((value) => ({ id: value, label: t(`status.${value}`), active: status === value, onSelect: () => setStatus(value) }));
  const searchInput = (className: string) => <div className="relative min-w-0"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
    <Input type="search" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className={className} /></div>;
  const problems = <>
    {data.failed.map((source) => <Alert key={source} variant="destructive" role="alert" data-content-failed={source}><AlertDescription className="flex flex-wrap items-center gap-3">{t(`failed.${source}`)}
      <Button type="button" variant="outline" size="responsive" onClick={() => { served.current = false; setAttempt((value) => value + 1); }}>{t("retry")}</Button></AlertDescription></Alert>)}
    {error && <Alert variant="destructive" role="alert"><AlertDescription className="flex flex-wrap items-center gap-3">{t("loadFailed")}
      <Button type="button" variant="outline" size="responsive" onClick={() => { served.current = false; setAttempt((value) => value + 1); }}>{t("retry")}</Button></AlertDescription></Alert>}
  </>;
  const none = !data.items.length && !data.failed.length && !busy && !error;
  const empty = status === "all" && !search ? <EmptyState illustration="emptyList" title={t("empty")} action={creates.length > 0 && <Button type="button" className="lg:hidden" onClick={() => setCreating(true)}><Plus aria-hidden="true" />{t("create")}</Button>} /> : <EmptyState icon={Search} size="compact" title={t("noMatch")} />;
  const more = data.nextCursor ? <div className="flex justify-center"><Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void load(data.nextCursor)}>{busy && <Spinner decorative size="sm" />}{t("loadMore")}</Button></div> : null;

  return <PhoneListHead className="min-w-0 space-y-4" data-content-list="" aria-busy={busy || undefined}>
    <h1 className="text-page-title font-semibold tracking-tight phone-list:sr-only">{t("title")}</h1>
    {(mobile || !hydrated) && <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
      <div {...phoneListSlot("lead")}>{searchInput("min-h-11 rounded-[13px] ps-10")}</div>
      {creates.length > 0 && <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
        <PhoneRoundButton label={t("create")} data-list-add="" onClick={() => setCreating(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
        <PhoneMoreSheet title={t("title")} />
      </div>}
      <div {...phoneListSlot("chips")}><ChipRow label={t("filter")} labelHidden className="mx-0 px-0" chips={chips} /></div>
    </div>}
    <div className="min-w-0 space-y-4">
      {problems}
      {mobile
        ? data.items.length > 0 && <ToolRows app="social" label={t("title")} data-content-rows="" rows={data.items.map((item) => ({ id: `${item.source}-${item.id}`, title: title(item), href: contentHref(tenantId, item),
          media: <AppTile app={phoneAppPresentation(apps[item.source])} className="size-6 rounded-[7px] [&>svg]:size-[15px]" />,
          subtitle: [t(`sources.${item.source}`), item.state === "failed" || item.state === "missed" ? <span key={item.state} className="font-semibold text-destructive">{t(`states.${item.state}`)}</span> : t(`states.${item.state}`), when(item)],
          data: { "data-content-row": item.source } }))} />
        : <div className="phone-list:hidden"><DataTable label={t("title")}
          toolbar={{ search: searchInput("min-h-9 ps-10"), actions: creates.length > 0 ? <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" size="responsive"><Plus aria-hidden="true" />{t("create")}</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">{creates.map((entry) => <DropdownMenuItem key={entry.id} asChild className="min-h-11 lg:min-h-8"><Link href={entry.href}><entry.icon aria-hidden="true" />{entry.label}</Link></DropdownMenuItem>)}</DropdownMenuContent></DropdownMenu> : undefined }}
          tabs={{ label: t("filter"), value: status, onValueChange: (value) => setStatus(value as ContentStatus), items: contentStatuses.map((value) => ({ value, label: t(`status.${value}`) })) }}
          columns={[{ id: "title", header: t("columns.title"), card: "title" }, { id: "source", header: t("columns.type") }, { id: "state", header: t("columns.status") }, { id: "date", header: t("columns.date") }]}
          rows={data.items.map((item) => ({ id: `${item.source}-${item.id}`, label: title(item), cells: {
            title: <Link href={contentHref(tenantId, item)} prefetch={false} className="line-clamp-1 max-w-xl font-medium underline-offset-4 hover:underline">{title(item)}</Link>,
            source: t(`sources.${item.source}`), state: badge(item), date: when(item) } }))}
          empty={empty} /></div>}
      {mobile && none && empty}
      {more}
    </div>
    <PhoneSheet open={creating} onOpenChange={setCreating}>
      <PhoneSheetContent title={t("create")} closeLabel={t("back")}>
        <div className="flex flex-col">{creates.map((entry) => <Link key={entry.id} href={entry.href} className={phoneSheetOption} onClick={() => setCreating(false)}><entry.icon aria-hidden="true" />{entry.label}</Link>)}</div>
      </PhoneSheetContent>
    </PhoneSheet>
  </PhoneListHead>;
}
