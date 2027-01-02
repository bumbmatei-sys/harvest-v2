/** Layout reference: Shadcn UI Kit item tables8 (premium, founder-approved 27 Nov 2026), used as a layout reference only; built on the shared DataTable, StatusBadge, EmptyState and ConfirmDialog. Notes: docs/ui-sources.md. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import Link from "next/link";
import { useMemo, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useBlogConnect } from "@/components/blog/use-blog-connect";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarX2, Ellipsis, ExternalLink, FolderKanban, Images, Link2, MoreHorizontal, Newspaper, Pencil, PenLine, Plus, Search, Settings2, Trash2, Undo2 } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ChipRow } from "@/components/discover/discover-chips";
import { PhoneItemList, type PhoneItem } from "@/components/phone-nav/phone-item-list";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PhoneMoreSheet, type PhoneAction } from "@/components/phone-nav/phone-more-sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { ResponsivePanel } from "@/components/responsive-panel";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { ToolRows } from "@/components/phone-nav/tool-rows";
import { toolView, useToolChips, type ToolView } from "@/components/phone-nav/tool-chips";
import { BlogSettingsDialog } from "@/components/blog/blog-settings-dialog";
import { useRequest } from "@/hooks/use-request";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { useIsMobile } from "@/hooks/use-mobile";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { blogPath, type BlogStatus } from "@/lib/blog";
import { formatScheduled } from "@/lib/newsletter-schedule";
import type { StatusTone } from "@/lib/status-tone";
import { notify } from "@/lib/toast";
import type { BlogListRow, BlogOwnerPost, BlogOwnerSettings } from "@/server/blog";
import { useServerRows } from "@/hooks/use-server-rows";

type Tab = "all" | BlogStatus;
const tone: Record<BlogStatus, StatusTone> = { draft: "pending", scheduled: "info", published: "success" };
type Pending = { kind: "delete" | "unpublish"; row: BlogListRow } | null;

/**
 * The ministry's articles: status tabs with counts, a search over titles and addresses, and Edit plus a menu (View, Copy link, Unschedule, Unpublish, Delete).
 * Phones (prototype publish.js `articles()` in the shared phone list header): the search with More (Blog settings, View blog) and the round add
 * button, the All, Published, Draft and Scheduled chips, the count, then one card of article rows (list-block13 rows: icon, title, status and date,
 * the same menu). The whole row opens the phone article editor.
 */
export function BlogList({ origin, tenantId, initial }: { origin: string; tenantId: string; initial: { settings: BlogOwnerSettings; posts: BlogListRow[] } }) {
  const t = useTranslations("Blog"), format = useFormatter(), request = useRequest(), router = useRouter(), phone = useIsMobile(), unified = useUnifiedPhone();
  const [settings, setSettings] = useServerRows(initial.settings), [rows, setRows] = useServerRows(initial.posts);
  const [tab, setTab] = useRemembered<Tab>("tab", "all"), [query, setQuery] = useRemembered<string>("search", ""), [creating, setCreating] = useState(false), [error, setError] = useState("");
  const [pending, setPending] = useState<Pending>(null), [settingsOpen, setSettingsOpen] = useState(false);
  // The phone create menu (`?create=article`) brings the New article button into focus; creating the draft stays the person's own tap (no draft from an address).
  const newRef = useRef<HTMLButtonElement>(null);
  useCreateIntent("article", () => { newRef.current?.scrollIntoView({ block: "center" }); newRef.current?.focus(); });
  const api = `/api/workspaces/${tenantId}/blog`, root = `/workspaces/${tenantId}/blog`;
  // A blog's sign-in page sends the person back here: finish the connection and return them to their article.
  useBlogConnect(tenantId, useCallback((back: string) => { if (back.startsWith(`${root}/`)) router.push(back); }, [root, router]));
  const counts = useMemo(() => ({ all: rows.length, draft: rows.filter((r) => r.status === "draft").length, scheduled: rows.filter((r) => r.status === "scheduled").length, published: rows.filter((r) => r.status === "published").length }), [rows]);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return rows.filter((r) => (tab === "all" || r.status === tab) && (!needle || `${r.title} ${r.slug}`.toLowerCase().includes(needle)));
  }, [rows, tab, query]);
  // The unified phone (founder's navigation reference): All and Recent chips, the status as a ••• filter.
  const [view, setView] = useRemembered<ToolView>("view", "all", ["all", "recent", "favorites"]);
  const tool = useToolChips<Exclude<Tab, "all">>({ view, onView: setView, filter: tab === "all" ? null : tab, onFilter: (value) => setTab(value ?? "all"),
    filters: (["published", "draft", "scheduled"] as const).map((id) => ({ id, label: t(`tabs.${id}`) })) });
  const shownRows = unified ? toolView(shown, view, (row) => row.updatedAt) : shown;

  async function create() {
    setCreating(true); setError("");
    const result = await request<BlogOwnerPost>(`${api}/posts`, { method: "POST", body: {} });
    if (!result.ok) { setCreating(false); setError(result.error); return; }
    router.push(`${root}/${result.data.id}`);
  }
  /** "New" asks which kind. "Mission report" starts with the trip: trips first, then the other projects. */
  const [trips, setTrips] = useState<{ id: string; name: string; type: string }[] | null>(null), [adding, setAdding] = useState<"kind" | "trip" | null>(null);
  async function report() {
    setAdding("trip"); setError("");
    const result = await request<{ campaigns: { id: string; name: string; type: string }[] }>(`/api/workspaces/${tenantId}/campaigns`, { method: "GET" });
    if (!result.ok) { setAdding(null); setError(result.error); return; }
    setTrips([...result.data.campaigns].sort((a, b) => Number(b.type === "mission_trip") - Number(a.type === "mission_trip")));
  }
  async function start(campaignId: string) {
    setAdding(null); setCreating(true); setError("");
    const result = await request<BlogOwnerPost>(`${api}/posts`, { method: "POST", body: { campaignId } });
    if (!result.ok) { setCreating(false); setError(result.error); return; }
    router.push(`${root}/${result.data.id}`);
  }
  async function change(row: BlogListRow, action: "unschedule" | "unpublish") {
    const current = await request<{ post: BlogOwnerPost }>(`${api}/posts/${row.id}`, { method: "GET" });
    if (!current.ok) { setError(current.error); return false; }
    const result = await request<BlogOwnerPost>(`${api}/posts/${row.id}/state`, { method: "POST", body: { action, version: current.data.post.version } });
    if (!result.ok) { setError(result.error); return false; }
    setRows((list) => list.map((r) => r.id === row.id ? { ...r, status: result.data.status, publishAt: result.data.publishAt, publishedAt: result.data.publishedAt, updatedAt: result.data.updatedAt } : r));
    notify.success(t(action === "unpublish" ? "unpublished" : "unscheduled"));
    return true;
  }
  async function remove(row: BlogListRow) {
    const current = await request<{ post: BlogOwnerPost }>(`${api}/posts/${row.id}`, { method: "GET" });
    if (!current.ok) return false;
    const result = await request(`${api}/posts/${row.id}?version=${current.data.post.version}`, { method: "DELETE" });
    if (!result.ok) return false;
    setRows((list) => list.filter((r) => r.id !== row.id)); notify.success(t("deleted"));
    return true;
  }
  const copy = async (row: BlogListRow) => { try { await navigator.clipboard.writeText(new URL(blogPath(settings.handle, row.slug), origin).href); notify.success(t("linkCopied")); } catch { /* the browser refused; nothing to do */ } };
  const when = (row: BlogListRow) => row.status === "scheduled" && row.publishAt ? formatScheduled(row.publishAt, settings.timeZone)
    : row.status === "published" && row.publishedAt ? format.dateTime(new Date(row.publishedAt), { dateStyle: "medium" })
    : t("when.draft", { date: format.dateTime(new Date(row.updatedAt), { dateStyle: "medium" }) });

  const columns: DataTableColumn[] = [
    { id: "title", header: t("columns.title"), card: "title", className: "w-full max-w-0" },
    { id: "status", header: t("columns.status") },
    { id: "date", header: t("columns.date"), showFrom: "@md" },
    { id: "author", header: t("columns.author"), showFrom: "@lg" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const tableRows: DataTableRow[] = shown.map((row) => {
    const title = row.title || t("untitled");
    return { id: row.id, label: title, cells: {
      title: <span className="block min-w-0"><Link href={`${root}/${row.id}`} className="block truncate font-medium underline-offset-4 hover:underline">{title}</Link>
        <span className="block truncate text-xs text-muted-foreground" dir="ltr">{blogPath(settings.handle, row.slug)}</span></span>,
      status: <StatusBadge tone={tone[row.status]} label={t(`status.${row.status}`)} dot />,
      date: <span className="text-sm">{when(row)}</span>,
      author: <span className="text-sm text-muted-foreground">{row.author ?? ""}</span>,
      actions: <div className="flex items-center justify-end gap-1">
        <Button asChild variant="outline" size="sm" className="phone-list:hidden"><Link href={`${root}/${row.id}`}><Pencil aria-hidden="true" />{t("edit")}<span className="sr-only"> {title}</span></Link></Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 lg:size-8" aria-label={t("more", { title })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {row.status === "published" && <DropdownMenuItem asChild className="min-h-11 lg:min-h-8"><Link href={blogPath(settings.handle, row.slug)} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("view")}</Link></DropdownMenuItem>}
            {row.status === "published" && <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void copy(row)}><Link2 aria-hidden="true" />{t("copyLink")}</DropdownMenuItem>}
            {row.status === "scheduled" && <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void change(row, "unschedule")}><CalendarX2 aria-hidden="true" />{t("unschedule")}</DropdownMenuItem>}
            {row.status === "published" && <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setPending({ kind: "unpublish", row })}><Undo2 aria-hidden="true" />{t("unpublish")}</DropdownMenuItem>}
            {row.status !== "draft" && <DropdownMenuSeparator />}
            <DropdownMenuItem variant="destructive" className="min-h-11 lg:min-h-8" onSelect={() => setPending({ kind: "delete", row })}><Trash2 aria-hidden="true" />{t("delete")}</DropdownMenuItem>
          </DropdownMenuContent></DropdownMenu>
      </div>,
    } };
  });

  const optionsFor = (row: BlogListRow): PhoneAction[] => [
    { id: "view", label: t("view"), icon: ExternalLink, href: blogPath(settings.handle, row.slug), external: true, hidden: row.status !== "published" },
    { id: "copy", label: t("copyLink"), icon: Link2, hidden: row.status !== "published", onSelect: () => void copy(row) },
    { id: "unschedule", label: t("unschedule"), icon: CalendarX2, hidden: row.status !== "scheduled", onSelect: () => void change(row, "unschedule") },
    { id: "unpublish", label: t("unpublish"), icon: Undo2, hidden: row.status !== "published", onSelect: () => setPending({ kind: "unpublish", row }) },
    { id: "delete", label: t("delete"), icon: Trash2, destructive: true, onSelect: () => setPending({ kind: "delete", row }) },
  ];
  const menuFor = (row: BlogListRow) => tableRows.find((item) => item.id === row.id)?.cells.actions;
  const phoneItems: PhoneItem[] = shown.map((row) => ({ id: row.id, icon: <Newspaper aria-hidden="true" />, title: row.title || t("untitled"), href: `${root}/${row.id}`, data: { "data-article-row": row.id },
    badge: <StatusBadge tone={tone[row.status]} label={t(`status.${row.status}`)} dot />, meta: when(row), actions: menuFor(row) }));
  const phoneHead = <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
    <h1 className="sr-only">{t("title")}</h1>
    <div {...phoneListSlot("lead")}><InputGroup className="w-full min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
      <InputGroupInput type="search" className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={unified ? t("phoneSearch") : t("search")} aria-label={unified ? t("phoneSearch") : t("search")} /></InputGroup></div>
    <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
      <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("phoneMore")} data-blog-more="" className="[[data-unified-phone]_&]:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem className="min-h-11" onSelect={() => setSettingsOpen(true)}><Settings2 aria-hidden="true" />{t("settings")}</DropdownMenuItem>
          {counts.published > 0 && <DropdownMenuItem asChild className="min-h-11"><Link href={blogPath(settings.handle)} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("viewBlog")}</Link></DropdownMenuItem>}
        </DropdownMenuContent></DropdownMenu>
      <PhoneMoreSheet pin="website" title={t("title")} actions={[...tool.actions, { id: "settings", label: t("settings"), icon: Settings2, onSelect: () => setSettingsOpen(true) }, { id: "view", label: t("viewBlog"), icon: ExternalLink, href: blogPath(settings.handle), external: true, hidden: counts.published === 0 }]} />
      {rows.length > 0 && <PhoneRoundButton label={t("new")} data-list-add="" disabled={creating} onClick={() => setAdding("kind")}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>}
    </div>
    {rows.length > 0 && <div {...phoneListSlot("chips")}><ChipRow label={t("tabsLabel")} labelHidden className="mx-0 px-0" chips={unified ? tool.chips : (["all", "published", "draft", "scheduled"] as const).map((value) => ({ id: value, label: t(`tabs.${value}`), active: tab === value, onSelect: () => setTab(value) }))} /></div>}
    {rows.length > 0 && <p data-phone-count {...phoneListSlot("count")} className="text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count: shownRows.length })}</span></p>}
  </div>;
  const newButton = <Button ref={newRef} type="button" data-create-intent-target className="min-h-11 lg:min-h-9" disabled={creating} onClick={() => setAdding("kind")}>{creating ? <Spinner decorative size="sm" /> : <Plus aria-hidden="true" />}{creating ? t("creating") : t("new")}</Button>;
  return <PhoneListHead className="min-w-0 space-y-6 phone-list:space-y-4">
    {phoneHead}
    <div className="flex flex-wrap items-center justify-between gap-3 phone-list:hidden">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setSettingsOpen(true)}><Settings2 aria-hidden="true" />{t("settings")}</Button>
        {counts.published > 0 && <Button asChild variant="outline" className="min-h-11 lg:min-h-9"><Link href={blogPath(settings.handle)} target="_blank" rel="noopener"><ExternalLink aria-hidden="true" />{t("viewBlog")}</Link></Button>}
        {rows.length > 0 && newButton}
      </div>
    </div>
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    {rows.length === 0
      ? <EmptyState illustration="emptyFiles" title={t("empty")} description={t("emptyDescription")} action={newButton} solid />
      : <>{phone && <div className="hidden phone-list:block">{shownRows.length ? (unified
          ? <ToolRows app="website" label={t("listLabel")} data-blog-phone-rows="" rows={shownRows.map((row) => ({ id: row.id, title: row.title || t("untitled"), href: `${root}/${row.id}`,
              subtitle: [t(`status.${row.status}`), when(row)], data: { "data-article-row": row.id }, optionsLabel: t("more", { title: row.title || t("untitled") }), options: optionsFor(row) }))} />
          : <PhoneItemList label={t("listLabel")} items={phoneItems} />)
        : <EmptyState icon={Search} title={t("noMatches")} size="compact" />}</div>}
      <div className="phone-list:hidden"><DataTable label={t("listLabel")} columns={columns} rows={tableRows}
        toolbar={{ search: <div className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="min-h-11 ps-9 lg:min-h-9" /></div> }}
        tabs={{ label: t("tabsLabel"), value: tab, onValueChange: (value) => setTab(value as Tab), items: (["all", "draft", "scheduled", "published"] as const).map((value) => ({ value, label: t(`tabs.${value}`), count: counts[value] })) }}
        empty={<EmptyState icon={Search} title={t("noMatches")} size="compact" />} /></div></>}
    <ResponsivePanel open={adding !== null} onOpenChange={(open) => { if (!open) setAdding(null); }} title={adding === "trip" ? t("chooseTrip") : t("new")} name="data-blog-new">
      {adding === "kind" ? <ul className="m-0 list-none divide-y p-0">
        {([["article", PenLine, t("writeArticle"), () => { setAdding(null); void create(); }], ["report", Images, t("missionReport"), () => void report()]] as const).map(([id, Icon, label, run]) => <li key={id}>
          <button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-lg text-start font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" {...{ [`data-new-${id}`]: "" }} onClick={run}>
            <Icon aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />{label}</button></li>)}
      </ul> : trips === null ? <p className="flex justify-center py-6"><Spinner decorative size="sm" /></p> : trips.length === 0
        ? <div className="space-y-3 pt-2 text-center text-sm text-muted-foreground"><p>{t("noTrips")}</p><Button asChild variant="secondary" className="h-12 w-full rounded-full"><Link href={`/workspaces/${tenantId}/campaigns`}>{t("toProjects")}</Link></Button></div>
        : <ul className="m-0 list-none divide-y p-0">{trips.map((trip) => <li key={trip.id}><button type="button" className="flex min-h-14 w-full items-center gap-3 rounded-lg text-start font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50" data-blog-trip="" onClick={() => void start(trip.id)}>
          <FolderKanban aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" /><span className="min-w-0 truncate">{trip.name}</span></button></li>)}</ul>}
    </ResponsivePanel>
    <ConfirmDialog open={pending !== null} onOpenChange={(open) => { if (!open) setPending(null); }} tone={pending?.kind === "delete" ? "destructive" : "neutral"}
      title={t(pending?.kind === "unpublish" ? "unpublishTitle" : "deleteTitle")} description={t(pending?.kind === "unpublish" ? "unpublishBody" : "deleteBody")}
      confirmLabel={t(pending?.kind === "unpublish" ? "unpublishConfirm" : "deleteConfirm")} cancelLabel={t("cancel")} busyLabel={t("saving")}
      onConfirm={async () => { if (!pending) return; const ok = pending.kind === "delete" ? await remove(pending.row) : await change(pending.row, "unpublish"); if (!ok) return t("deleteFailed"); setPending(null); }} />
    <BlogSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} tenantId={tenantId} settings={settings} onSaved={setSettings} />
  </PhoneListHead>;
}

