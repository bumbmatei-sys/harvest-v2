/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/product-list.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useNarrow } from "@/components/phone-nav/narrow";
import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight, ExternalLink, Pencil, Plus, Search } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { ToolRows } from "@/components/phone-nav/tool-rows";
import { toolView, useToolChips, type ToolView } from "@/components/phone-nav/tool-chips";
import { ToolViewChips, useOneRowChips } from "@/components/phone-nav/tool-view-chips";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useRequest } from "@/hooks/use-request";
import { editorCoverSrc, publicPath, stateTone, type CatalogKind, type CatalogRow } from "@/lib/catalog";
import { useOnNewServerData, useServerRows } from "@/hooks/use-server-rows";

type KindFilter = "all" | CatalogKind;
const pageSize = 50;

/**
 * The ministry's courses and products on the shared DataTable: a type tab (when the list is not already one type), a search over the loaded rows, a
 * status badge, and the editor and the public page as row actions. The server pages by item id (50 at a time), so "Load more" follows its cursor.
 * Members and viewers see the same rows and no create or edit control.
 */
export function CatalogList({ tenantId, kind, initial, canManage, add, start }: { tenantId: string; kind: KindFilter; initial: CatalogRow[]; canManage: boolean; /** The header's round add button. */ add?: React.ReactNode; /** The start steps, shown on phones while there is nothing to list. */ start?: React.ReactNode }) {
  const t = useTranslations("Catalog"), request = useRequest(), format = useFormatter(), phoneList = usePhoneList(), menu = useUnifiedMenu(), narrow = useNarrow();
  const firstPage = useMemo(() => ({ rows: initial, more: initial.length === pageSize }), [initial]);
  const [page, setPage] = useServerRows(firstPage);
  const { rows, more } = page;
  const [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [tab, setTab] = useRemembered<KindFilter>("tab", kind, ["all", "course", "download"]), [query, setQuery] = useRemembered<string>("search", "");
  const phoneSearch = t(kind === "course" ? "phoneSearchCourses" : "phoneSearchStore");
  const root = `/workspaces/${tenantId}/products`;
  // "New product" opens the builder at once; a course starts from Courses, the create menu or the "What do you want to create" page.
  const newHref = `${root}/new/${kind === "all" ? "download" : kind}`;

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((row) => (tab === "all" || row.kind === tab) && (!needle || `${row.title} ${row.slug}`.toLowerCase().includes(needle)));
  }, [rows, tab, query]);

  // The unified phone (founder's navigation reference): All and Recent chips; in the Store the kind is a ••• filter.
  const [view, setView] = useRemembered<ToolView>("view", "all", ["all", "recent", "favorites"]);
  const tool = useToolChips<CatalogKind>({ view, onView: setView, filter: kind === "all" && tab !== "all" ? tab : null, onFilter: (value) => setTab(value ?? "all"),
    filters: kind === "all" ? (["course", "download"] as const).map((value) => ({ id: value, label: t(`tabs.${value}`) })) : [] });
  // With more pages unloaded, the loaded rows cannot say what was edited last: Recent asks the server.
  // The computer's one row for Products: the kinds, then Recent after a thin line.
  const kindChips = useOneRowChips((["all", "course", "download"] as const).map((value) => ({ id: value, label: t(`tabs.${value}`), active: tab === value, onSelect: () => setTab(value) })), view, setView, ["recent"]);
  const [latest, setLatest] = useState<{ tab: KindFilter; rows: CatalogRow[] } | null>(null);
  const recent = view === "recent";
  // The page was read again (something was saved): take the new first page, and ask for Recent again.
  useOnNewServerData(initial, () => setLatest(null));
  useEffect(() => {
    if (!recent || !more) return;
    let stale = false;
    void request<CatalogRow[]>(`/api/workspaces/${tenantId}/catalog?order=recent${tab === "all" ? "" : `&kind=${tab}`}`, { method: "GET" })
      .then((result) => { if (stale) return; if (result.ok) setLatest({ tab, rows: result.data }); else setError(result.error); });
    return () => { stale = true; };
    // `request` is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recent, more, tab, tenantId, initial]);
  const source = recent && latest?.tab === tab ? latest.rows.filter((row) => !query.trim() || `${row.title} ${row.slug}`.toLowerCase().includes(query.trim().toLowerCase())) : shown;
  const phoneRows = toolView(source, view, (row) => row.updatedAt);
  /** "Digital resource · $9" or "Free resource": the price is the configured one; nothing here offers a payment. */
  const offer = (row: CatalogRow) => row.kind === "course"
    ? row.paid ? [t("offer.course"), row.priceLabel] : [t("offer.freeCourse")]
    : row.paid ? [t("offer.resource"), row.priceLabel] : [t("offer.freeResource")];
  const actions = <div {...phoneListSlot("actions")} className="hidden shrink-0 items-center gap-1 phone-list:flex">
    <PhoneMoreSheet pin={kind === "course" ? "courses" : "store"} title={t(kind === "course" ? "coursesTitle" : "productsTitle")} actions={tool.actions} />
    {add}
  </div>;

  async function loadMore() {
    setLoading(true); setError("");
    const result = await request<CatalogRow[]>(`/api/workspaces/${tenantId}/catalog?after=${rows.at(-1)?.id ?? ""}${kind === "all" ? "" : `&kind=${kind}`}`, { method: "GET" });
    setLoading(false);
    if (!result.ok) { setError(result.error); return; }
    setPage((current) => current === page
      ? { rows: [...current.rows, ...result.data], more: result.data.length === pageSize }
      : current);
  }

  const columns: DataTableColumn[] = [
    { id: "title", header: t("columns.title"), card: "title" },
    { id: "kind", header: t("columns.kind"), showFrom: "@md" },
    { id: "state", header: t("columns.status") },
    { id: "visibility", header: t("columns.visibility"), showFrom: "@lg" },
    { id: "updated", header: t("columns.updated"), showFrom: "@3xl" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const tableRows: DataTableRow[] = phoneRows.map((row) => ({
    id: row.id, label: row.title,
    cells: {
      // A long title or address gives way, so "Open page" and "Edit" stay inside the table at 1280.
      title: <span className="flex w-max max-w-[14rem] min-w-0 items-center gap-3 whitespace-normal min-[1440px]:max-w-[24rem]">
        <CatalogCover src={canManage && row.coverFileId ? editorCoverSrc(tenantId, row.id, row.coverFileId) : null} kind={row.kind} seed={row.slug} className="size-10 shrink-0 rounded-lg border" />
        <span className="min-w-0"><Link href={`${root}/${row.id}`} className="line-clamp-2 font-medium wrap-anywhere underline-offset-4 hover:underline">{row.title}</Link>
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
  const loadMoreButton = more && !recent ? <div className="flex justify-center"><Button type="button" variant="outline" className="min-h-11" disabled={loading} onClick={() => void loadMore()}>{loading && <Spinner decorative size="sm" />}{t("loadMore")}</Button></div> : null;
  const none = rows.length === 0;
  const searchLead = (className: string) => <div {...phoneListSlot("lead")} className={className}><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={menu && narrow ? phoneSearch : t("search")} placeholder={menu && narrow ? phoneSearch : t("search")} className="min-h-11 rounded-[12px] border-border bg-card ps-10 dark:bg-card" /></div>;
  return <div {...phoneListFlat} className="min-w-0 space-y-4">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {(canManage || kind === "all") && actions}
    {!none && <div className="max-lg:hidden" data-catalog-chips="">{kind === "all" ? <ChipRow label={t("kindTabs")} labelHidden className="mx-0 px-0" chips={kindChips} /> : <ToolViewChips view={view} onView={setView} label={t("kindTabs")} />}</div>}
    {/* The search stays on phones with nothing listed yet, as in the other tools. */}
    {none && searchLead("relative hidden phone-list:block")}
    {none && start && <div className="hidden pb-4 phone-list:block">{start}</div>}
    {none
      ? <EmptyState illustration={kind === "course" ? "emptyCourses" : "emptyProducts"} title={t(kind === "course" ? "emptyCourses" : "emptyProducts")} description={canManage ? t(kind === "course" ? "emptyCoursesDescription" : "emptyDescription") : undefined} action={create ?? undefined} solid />
      : <><div {...phoneListFlat} data-density="compact" className="hidden space-y-3 phone-list:block">
        {/* Phone list (prototype, founder 3 Dec 2026): the search (with the page's round add button on its right), the type chips, the page's
            count line (PhoneListHead, founder 5 Dec 2026), then plain rows with the cover, name, caption, status and a chevron. */}
        {searchLead("relative")}
        {(menu || kind === "all") && <div {...phoneListSlot("chips")}><ChipRow label={t("kindTabs")} labelHidden className="mx-0 px-0" chips={menu ? tool.chips : (["all", "course", "download"] as const).map((value) => ({ id: value, label: t(`tabs.${value}`), active: tab === value, onSelect: () => setTab(value) }))} /></div>}
        {phoneRows.length ? menu
          ? <><ToolRows app={kind === "course" ? "courses" : "store"} label={t(kind === "course" ? "coursesLabel" : "productsLabel")} data-catalog-phone-unified="" rows={phoneRows.map((row) => ({
              id: row.id, title: row.title, href: `${root}/${row.id}`, data: { "data-product-row": row.id },
              subtitle: [row.state !== "published" && t(`states.${row.state}`), ...offer(row), row.visibility !== "listed" && t(`visibilities.${row.visibility}`)],
            }))} />{loadMoreButton}</>
          : <ul aria-label={t(kind === "course" ? "coursesLabel" : "productsLabel")} data-phone-rows>{shown.map((row) => <li key={row.id} className="border-b last:border-b-0">
          <Link href={`${root}/${row.id}`} className="flex min-h-16 items-center gap-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <CatalogCover src={canManage && row.coverFileId ? editorCoverSrc(tenantId, row.id, row.coverFileId) : null} kind={row.kind} seed={row.slug} className="size-12 shrink-0 rounded-lg border" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{row.title}</span>
              <span className="block truncate text-xs text-muted-foreground">{t("phoneCaption", { kind: t(`kinds.${row.kind}`), visibility: t(`visibilities.${row.visibility}`) })}</span>
              <span className="mt-1 block"><StatusBadge tone={stateTone(row.state)} label={t(`states.${row.state}`)} dot /></span></span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link></li>)}</ul> : phoneList && <><EmptyState icon={Search} title={t("noMatches")} size="compact" />{loadMoreButton}</>}
      </div>
      <div className="lg:hidden"><ToolViewChips view={view} onView={setView} label={t("kindTabs")} /></div>
      <div className="phone-list:hidden"><DataTable label={t(kind === "course" ? "coursesLabel" : "productsLabel")} columns={columns} rows={tableRows}
        toolbar={{
          search: <div className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 ps-9 lg:min-h-9" /></div>,
          actions: create,
        }}
        empty={!phoneList && <EmptyState icon={Search} title={t("noMatches")} size="compact" />}
        pagination={loadMoreButton ?? undefined} /></div></>}
  </div>;
}
