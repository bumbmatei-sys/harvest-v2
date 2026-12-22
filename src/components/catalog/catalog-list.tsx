/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/product-list.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { BookOpen, ChevronRight, ExternalLink, FileDown, Pencil, Plus, Search } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { AppTile } from "@/components/phone-nav/app-dock";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useRequest } from "@/hooks/use-request";
import { editorCoverSrc, publicPath, stateTone, type CatalogKind, type CatalogRow } from "@/lib/catalog";

type KindFilter = "all" | CatalogKind;
const pageSize = 50;

/**
 * The ministry's courses and products on the shared DataTable: a type tab (when the list is not already one type), a search over the loaded rows, a
 * status badge, and the editor and the public page as row actions. The server pages by item id (50 at a time), so "Load more" follows its cursor.
 * Members and viewers see the same rows and no create or edit control.
 */
export function CatalogList({ tenantId, kind, initial, canManage }: { tenantId: string; kind: KindFilter; initial: CatalogRow[]; canManage: boolean }) {
  const t = useTranslations("Catalog"), request = useRequest(), format = useFormatter(), phoneList = usePhoneList(), unifiedPhone = useUnifiedPhone();
  const [rows, setRows] = useState(initial), [more, setMore] = useState(initial.length === pageSize), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [tab, setTab] = useState<KindFilter>(kind), [query, setQuery] = useState("");
  const root = `/workspaces/${tenantId}/products`;
  const newHref = kind === "all" ? `${root}/new` : `${root}/new/${kind}`;

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => (tab === "all" || row.kind === tab) && (!needle || `${row.title} ${row.slug}`.toLowerCase().includes(needle)));
  }, [rows, tab, query]);

  async function loadMore() {
    setLoading(true); setError("");
    const result = await request<CatalogRow[]>(`/api/workspaces/${tenantId}/catalog?after=${rows.at(-1)?.id ?? ""}`, { method: "GET" });
    setLoading(false);
    if (!result.ok) { setError(result.error); return; }
    setRows((current) => [...current, ...result.data]); setMore(result.data.length === pageSize);
  }

  const columns: DataTableColumn[] = [
    { id: "title", header: t("columns.title"), card: "title" },
    { id: "kind", header: t("columns.kind"), showFrom: "@md" },
    { id: "state", header: t("columns.status") },
    { id: "visibility", header: t("columns.visibility"), showFrom: "@lg" },
    { id: "updated", header: t("columns.updated"), showFrom: "@3xl" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const tableRows: DataTableRow[] = shown.map((row) => ({
    id: row.id, label: row.title,
    cells: {
      title: <span className="flex min-w-0 items-center gap-3">
        <CatalogCover src={canManage && row.coverFileId ? editorCoverSrc(tenantId, row.id, row.coverFileId) : null} kind={row.kind} className="size-10 shrink-0 rounded-lg border" />
        <span className="min-w-0"><Link href={`${root}/${row.id}`} className="block truncate font-medium underline-offset-4 hover:underline">{row.title}</Link>
          <span className="block truncate text-xs text-muted-foreground" dir="ltr">{publicPath(row.kind, row.slug)}</span></span></span>,
      kind: t(`kinds.${row.kind}`),
      state: <StatusBadge tone={stateTone(row.state)} label={t(`states.${row.state}`)} dot />,
      visibility: t(`visibilities.${row.visibility}`),
      updated: format.dateTime(new Date(row.updatedAt), { dateStyle: "medium" }),
      actions: <>
        <Button asChild variant="outline" size="sm"><Link href={`${root}/${row.id}`}><Pencil aria-hidden="true" />{t(canManage ? "edit" : "view")}<span className="sr-only"> {row.title}</span></Link></Button>
        {row.state === "published" && <Button asChild variant="ghost" size="sm"><Link href={publicPath(row.kind, row.slug)} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("openPage")}<span className="sr-only"> {row.title}</span></Link></Button>}
      </>,
    },
  }));

  const create = canManage ? <Button asChild className="min-h-11 lg:min-h-9"><Link href={newHref}><Plus aria-hidden="true" />{t(kind === "course" ? "newCourse" : "newProduct")}</Link></Button> : null;
  const loadMoreButton = more ? <div className="flex justify-center"><Button type="button" variant="outline" className="min-h-11" disabled={loading} onClick={() => void loadMore()}>{loading && <Spinner decorative size="sm" />}{t("loadMore")}</Button></div> : null;
  const none = rows.length === 0;
  return <div {...phoneListFlat} className="min-w-0 space-y-4">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {none
      ? <EmptyState illustration="emptyCourses" title={t(kind === "course" ? "emptyCourses" : "emptyProducts")} description={canManage ? t(kind === "course" ? "emptyCoursesDescription" : "emptyDescription") : undefined} action={create ?? undefined} solid />
      : <><div {...phoneListFlat} data-density="compact" className="hidden space-y-3 phone-list:block">
        {/* Phone list (prototype, founder 3 Dec 2026): the search (with the page's round add button on its right), the type chips, the page's
            count line (PhoneListHead, founder 5 Dec 2026), then plain rows with the cover, name, caption, status and a chevron. */}
        <div {...phoneListSlot("lead")} className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" /></div>
        {kind === "all" && <div {...phoneListSlot("chips")}><ChipRow label={t("kindTabs")} labelHidden className="mx-0 px-0" chips={(["all", "course", "download"] as const).map((value) => ({ id: value, label: t(`tabs.${value}`), active: tab === value, onSelect: () => setTab(value) }))} /></div>}
        {shown.length ? unifiedPhone
          ? <><ItemGroup aria-label={t(kind === "course" ? "coursesLabel" : "productsLabel")} data-phone-rows="" data-catalog-phone-unified="" className="gap-0 divide-y divide-[var(--hv-row-line)] has-data-[size=sm]:gap-0">
            {shown.map((row) => <div key={row.id} role="listitem" data-product-row={row.id}>
              <Item size="sm" asChild className="min-h-14 flex-nowrap rounded-none border-0 px-0 py-3">
                <Link href={`${root}/${row.id}`}>
                  <ItemMedia className="size-10 shrink-0 self-center translate-y-0 group-has-[[data-slot=item-description]]/item:self-center group-has-[[data-slot=item-description]]/item:translate-y-0">
                    <CatalogCover src={canManage && row.coverFileId ? editorCoverSrc(tenantId, row.id, row.coverFileId) : null} kind={row.kind} className="size-10 shrink-0 rounded-[10px] border"
                      fallback={<AppTile app={{ icon: row.kind === "course" ? BookOpen : FileDown, tone: row.kind === "course" ? "blue" : "teal" }} className="size-10 rounded-[10px] [&>svg]:size-[18px]" />} />
                  </ItemMedia>
                  <ItemContent className="min-w-0 gap-0.5">
                    <ItemTitle className="w-full min-w-0 truncate text-sm font-medium">{row.title}</ItemTitle>
                    <ItemDescription className="flex min-w-0 items-center gap-2 text-xs line-clamp-none">
                      <StatusBadge tone={stateTone(row.state)} label={t(`states.${row.state}`)} dot className="shrink-0" />
                      <span className="min-w-0 truncate">{t("phoneCaption", { kind: t(`kinds.${row.kind}`), visibility: t(`visibilities.${row.visibility}`) })}</span>
                    </ItemDescription>
                  </ItemContent>
                  <ItemActions className="shrink-0">
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </ItemActions>
                </Link>
              </Item>
            </div>)}
          </ItemGroup>{loadMoreButton}</>
          : <ul aria-label={t(kind === "course" ? "coursesLabel" : "productsLabel")} data-phone-rows>{shown.map((row) => <li key={row.id} className="border-b last:border-b-0">
          <Link href={`${root}/${row.id}`} className="flex min-h-16 items-center gap-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <CatalogCover src={canManage && row.coverFileId ? editorCoverSrc(tenantId, row.id, row.coverFileId) : null} kind={row.kind} className="size-12 shrink-0 rounded-lg border" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{t("phoneCaption", { kind: t(`kinds.${row.kind}`), visibility: t(`visibilities.${row.visibility}`) })}</span>
              <span className="mt-1 block"><StatusBadge tone={stateTone(row.state)} label={t(`states.${row.state}`)} dot /></span></span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link></li>)}</ul> : phoneList && <EmptyState icon={Search} title={t("noMatches")} size="compact" />}
      </div>
      <div className="phone-list:hidden"><DataTable label={t(kind === "course" ? "coursesLabel" : "productsLabel")} columns={columns} rows={tableRows}
        toolbar={{
          search: <div className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 ps-9 lg:min-h-9" /></div>,
          actions: create,
        }}
        tabs={kind === "all" ? { label: t("kindTabs"), value: tab, onValueChange: (value) => setTab(value as KindFilter),
          items: [{ value: "all", label: t("tabs.all") }, { value: "course", label: t("tabs.course") }, { value: "download", label: t("tabs.download") }] } : undefined}
        empty={!phoneList && <EmptyState icon={Search} title={t("noMatches")} size="compact" />}
        pagination={loadMoreButton ?? undefined} /></div></>}
  </div>;
}
