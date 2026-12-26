/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/file-manager/page.tsx and app/dashboard/(auth)/apps/file-manager/components/file-manager.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
"use client";
import { useNarrow } from "@/components/phone-nav/narrow";
import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useBackLayer } from "@/hooks/use-back-layer";
import { useRemembered } from "@/hooks/use-remembered";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Cable, FolderOpen, LayoutGrid, List, RotateCw, Search, TriangleAlert, X, Upload } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { Spinner } from "@/components/ui/spinner";
import { EmptyState } from "@/components/empty-state";
import { SourceLogo } from "@/components/office/provider-logo";
import { FolderCards, type FolderCard } from "@/components/files/folder-cards";
import { DeleteFileDialog } from "@/components/files/delete-file-dialog";
import { FilesTable, useFilesPhoneView } from "@/components/files/files-table";
import { SourceFilter } from "@/components/files/source-filter";
import { ChipRow } from "@/components/discover/discover-chips";
import { ViewToggle } from "@/components/discover/catalog-view-bar";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useToolChips } from "@/components/phone-nav/tool-chips";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { SourcesDialog } from "@/components/files/sources-dialog";
import { StorageOverview } from "@/components/files/storage-overview";
import { UploadDialog } from "@/components/files/upload-dialog";
import { EarlyTap } from "@/components/early-tap";
import { useListings, type ListingRequest } from "@/components/files/use-listings";
import { requestError } from "@/i18n/errors";
import { filesApi, type DriveItem } from "@/lib/office/files";
import { OfficeApiError, type OfficeOverview } from "@/lib/office/mail";
import { driveEntry, driveSource, groupStats, harvestEntry, harvestFolderEntry, harvestGroups, harvestSource, matchesSearch, orderFolders, orderListing, orderRecent, safeUrl, shownSources, showMarks, toggleSource, type FileEntry, type HarvestFile, type Selection, type Source } from "@/lib/files-screen";
import { notify } from "@/lib/toast";

const HARVEST_LIMIT = 100, RECENT = 8, FILES_GRANT = 4;
type Crumb = { ref: string; name: string };
type Nav = { source: Source; path: Crumb[] };
const none: Selection = new Set();

function useDebounced(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setSettled(value), ms); return () => clearTimeout(timer); }, [value, ms]);
  return settled;
}

/**
 * The one Files screen. Harvest's own uploads are always a source; the person's own connected drives (Google Drive, OneDrive) join them through the Office routes,
 * listed live with no bytes stored. A source filter picks one, any combination or all (only connected sources are offered); while more than one is shown each icon
 * carries a small source mark and a name that includes its source. Home shows the folder cards, recent files and the Harvest storage overview; opening a folder, searching or
 * "all files" switches to the list view, named after where the person is, with one step back. Everything that leaves the ministry (provider downloads, sharing, uploads, deletes) is hard-off and absent.
 */
export function FilesScreen({ tenantId, files, canUpload, officeEnabled, initialSearch = "" }: { initialSearch?: string; tenantId: string; files: readonly (Omit<HarvestFile, "createdAt"> & { createdAt: string | Date })[]; canUpload: boolean; officeEnabled: boolean }) {
  const t = useTranslations("FilesScreen");
  const notice = useTranslations("Office");
  const h = useTranslations("ComponentsFilesFileList");
  const router = useRouter();
  const api = useMemo(() => filesApi(tenantId), [tenantId]);

  const [overview, setOverview] = useState<OfficeOverview | null>(null);
  const refreshOverview = useCallback(async () => {
    if (!officeEnabled) return;
    try { setOverview(await api.overview()); } catch (error) { if (error instanceof OfficeApiError) setOverview(null); }
  }, [api, officeEnabled]);
  useEffect(() => { void Promise.resolve().then(refreshOverview); }, [refreshOverview]);

  const connections = useMemo(() => overview?.connections.filter((connection) => connection.kind === "files") ?? [], [overview]);
  const unhealthy = connections.filter((connection) => !(connection.health === "healthy" && connection.platform !== null && (connection.grants & FILES_GRANT) === FILES_GRANT));
  const drives = useMemo(() => connections.filter((connection) => connection.health === "healthy" && connection.platform !== null && (connection.grants & FILES_GRANT) === FILES_GRANT)
    .map((connection) => driveSource({ id: connection.id, platform: connection.platform! })), [connections]);
  const sources = useMemo(() => [harvestSource, ...drives], [drives]);

  const [selection, setSelection] = useState<Selection>(none);
  // A search the address asks for wins over one remembered from a plain visit, so each keeps its own.
  const [query, setQuery] = useRemembered<string>(initialSearch ? `search:${initialSearch}` : "search", initialSearch), search = useDebounced(query.trim(), 300);
  const [nav, setNav] = useState<Nav | null>(null), [browseAll, setBrowseAll] = useState(false);
  const shown = shownSources(sources, selection), marked = showMarks(shown);
  const harvestShown = shown.some((source) => source.kind === "harvest");
  const shownDrives = shown.filter((source) => source.kind !== "harvest");
  const explorer = nav !== null || search !== "" || browseAll;

  const [uploadOpen, setUploadOpen] = useState(false);
  const harvestFiles = useMemo<HarvestFile[]>(() => files.map((file) => ({ ...file, canConfirm: file.canConfirm && canUpload })), [files, canUpload]);
  const harvestEntries = useMemo(() => harvestFiles.map((file) => harvestEntry(file)), [harvestFiles]);

  const scoped = nav && nav.source.kind !== "harvest" ? nav : null;
  const requests = useMemo<ListingRequest[]>(() => {
    if (scoped) return [{ key: scoped.source.id, connectionId: scoped.source.id, ...(scoped.path.length ? { folderRef: scoped.path[scoped.path.length - 1].ref } : {}), ...(search ? { search } : {}) }];
    if (nav) return [];
    return shownDrives.map((source) => ({ key: source.id, connectionId: source.id, ...(search ? { search } : {}) }));
  }, [scoped, nav, shownDrives, search]);
  const { listings, loadMore, retry } = useListings(api, requests);

  const providerEntries = useCallback((source: Source): FileEntry[] => (listings[source.id]?.items ?? []).map((item: DriveItem) => driveEntry(source, item)), [listings]);
  const activeDrives = scoped ? [scoped.source] : nav ? [] : shownDrives;

  const harvestFolders = useMemo(() => {
    const stats = groupStats(harvestFiles);
    return harvestGroups.filter((group) => stats[group].count > 0).map((group) => harvestFolderEntry(group, t(`groups.${group}`), stats[group].count, stats[group].size));
  }, [harvestFiles, t]);

  // Entries of the current view.
  const homeFolders: FolderCard[] = [...(harvestShown ? harvestFolders : []), ...orderFolders(shownDrives.flatMap(providerEntries), sources)];
  const recent = orderRecent([...(harvestShown ? harvestEntries : []), ...shownDrives.flatMap(providerEntries)], sources).slice(0, RECENT);
  const explorerEntries = useMemo<FileEntry[]>(() => {
    if (nav?.source.kind === "harvest") {
      const group = nav.path[0]?.ref;
      return orderListing(harvestEntries.filter((entry) => (!group || entry.group === group) && (!search || matchesSearch(entry.name, search))), sources);
    }
    if (scoped) return orderListing(providerEntries(scoped.source), sources);
    const harvestPart = !harvestShown ? [] : search ? harvestEntries.filter((entry) => matchesSearch(entry.name, search)) : [...harvestFolders, ...harvestEntries];
    return orderListing([...harvestPart, ...shownDrives.flatMap(providerEntries)], sources);
  }, [nav, scoped, harvestEntries, harvestFolders, harvestShown, search, shownDrives, providerEntries, sources]);

  const listingBusy = activeDrives.some((source) => (listings[source.id]?.status ?? "loading") === "loading");
  const [busyId, setBusyId] = useState<string | null>(null), [actionError, setActionError] = useState("");
  const [deleting, setDeleting] = useState<HarvestFile | null>(null);

  async function harvestAction(entry: FileEntry, action: "download" | "confirm") {
    const file = entry.harvest;
    if (!file) return;
    setBusyId(file.id); setActionError("");
    try {
      const response = await fetch(`/api/workspaces/${tenantId}/files/${file.id}/${action}`, { method: action === "confirm" ? "POST" : "GET" });
      const data = await response.json();
      if (!response.ok) throw new Error(requestError(data.error));
      if (action === "download") window.location.assign(data.url); else router.refresh();
    } catch (error) { setActionError(error instanceof Error ? error.message : h("couldNotOpenFilePleaseTryAgain")); }
    finally { setBusyId(null); }
  }
  async function preview(entry: FileEntry) {
    try {
      const result = await api.preview(entry.source.id, entry.ref);
      const url = result.state === "available" ? safeUrl(result.data.url) : null;
      if (url) window.open(url, "_blank", "noopener,noreferrer"); else notify.info(t("previewUnavailable"));
    } catch { notify.error(t("previewFailed")); }
  }

  function openFolder(entry: FileEntry) {
    const crumb = { ref: entry.ref, name: entry.name };
    setQuery("");
    setBrowseAll(false);
    setNav((current) => current && current.source.id === entry.source.id && entry.source.kind !== "harvest" ? { source: current.source, path: [...current.path, crumb] } : { source: entry.source, path: [crumb] });
  }
  const home = () => { setNav(null); setBrowseAll(false); setQuery(""); };
  const toggle = (id: string) => { setSelection((current) => toggleSource(current, id, sources.map((source) => source.id))); home(); };

  // The unified phone drops the "only ready files can be downloaded" line (the status column says it); the 25-file cap note stays, it is a constraint.
  const unifiedPhone = useUnifiedPhone(), menu = useUnifiedMenu(), narrow = useNarrow();
  const [phoneView, setPhoneView] = useFilesPhoneView();
  // Below 1024px (where the table becomes rows); the desktop keeps the folder cards, table and storage card.
  const flatPhone = useIsMobile() && unifiedPhone;
  // All and Recent (no file carries a star); the connected sources open from •••. Storage use is in Settings, Plan and usage.
  const [phoneChip, setPhoneChip] = useRemembered<"all" | "recent">("chip", "all", ["all", "recent"]), [sourcesOpen, setSourcesOpen] = useState(false);
  const tool = useToolChips<never>({ view: phoneChip, onView: (next) => { if (next !== "favorites") { setPhoneChip(next); home(); } }, filters: [], filter: null, onFilter: () => {} });
  const allFiles = orderRecent([...(harvestShown ? harvestEntries : []), ...shownDrives.flatMap(providerEntries)], sources);
  // The unified phone draws one flat list (the reference's Files screen): no card frame around it.
  // What stands above the list on a phone is chosen by the stylesheet, so nothing moves under a finger when the page becomes ready.
  const flatCard = "gap-0 py-0 [[data-unified-phone]_&]:max-lg:rounded-none [[data-unified-phone]_&]:max-lg:border-0 [[data-unified-phone]_&]:max-lg:bg-transparent [[data-unified-phone]_&]:max-lg:shadow-none!";
  const harvestNote = harvestShown && harvestFiles.length > 0 ? (harvestFiles.length >= HARVEST_LIMIT ? t("latest", { count: HARVEST_LIMIT }) : t("readyOnly")) : undefined;
  const sourceAlerts = activeDrives.map((source) => {
    const listing = listings[source.id];
    if (!listing || listing.status === "loading" || listing.status === "ready") return null;
    const text = listing.status === "error" ? t("sourceError", { source: source.name }) : t(`sourceState.${listing.status}`, { source: source.name });
    return <Alert key={source.id} variant={listing.status === "error" ? "attention" : "default"} role={listing.status === "error" ? "alert" : "status"} data-testid="source-alert"><TriangleAlert aria-hidden="true" />
      <AlertDescription className="flex flex-wrap items-center gap-2">{text}<Button type="button" variant="outline" size="responsive" onClick={retry}><RotateCw aria-hidden="true" />{t("retry")}</Button></AlertDescription></Alert>;
  });
  const partial = activeDrives.some((source) => listings[source.id]?.partial);
  const moreButtons = activeDrives.map((source) => {
    const listing = listings[source.id];
    if (!listing?.nextCursor) return null;
    return <div key={source.id} className="flex flex-wrap items-center gap-2 p-3">
      <Button type="button" variant="outline" size="responsive" disabled={listing.loadingMore} onClick={() => void loadMore(source.id)} data-testid="load-more">{listing.loadingMore ? <Spinner /> : null}{marked ? t("loadMoreFrom", { source: source.name }) : t("loadMore")}</Button>
      {listing.moreFailed && <span role="alert" className="text-sm text-destructive">{t("loadMoreFailed")}</span>}
    </div>;
  });

  const noneYet = <EmptyState illustration="emptyFiles" className="border-0" title={h("noFilesYet")} description={canUpload ? t("uploadYourFirstFile") : h("filesUploadedByWorkspaceMembersWillAppearHere")}
    action={canUpload ? <EarlyTap><Button type="button" className="min-h-11 lg:hidden" onClick={() => setUploadOpen(true)}><Upload aria-hidden="true" />{t("upload.open")}</Button></EarlyTap> : undefined} />;
  const tableProps = { marked, busyId, onOpenFolder: openFolder, onHarvestAction: (entry: FileEntry, action: "download" | "confirm") => void harvestAction(entry, action), onPreview: (entry: FileEntry) => void preview(entry), onDelete: (entry: FileEntry) => setDeleting(entry.harvest ?? null) };

  // No breadcrumbs (U03-11): the list is named after where the person is, with one step back up (folder, then the drive's top, then Files).
  const place = search ? t("searchResults") : nav ? nav.path.at(-1)?.name ?? nav.source.name : t("allFiles");
  const up = () => {
    if (search) setQuery("");
    else if (nav && (nav.path.length > 1 || (marked && nav.path.length === 1))) setNav({ source: nav.source, path: nav.path.slice(0, -1) });
    else home();
  };
  // Inside a folder, browser or Android Back goes one level up, like the button.
  useBackLayer({ open: nav !== null, onOpenChange: (next) => { if (!next) up(); } });

  // Phone list header (founder rule, 5 Dec 2026): PhoneListHead puts the search with the sources and round upload buttons on its row, then the Recent
  // and All files pills (with the source chips when a drive is connected), then the count.
  return <PhoneListHead className="space-y-4 lg:space-y-6" data-testid="files-screen" data-marked={marked ? "true" : "false"}>
    <div {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <div data-list-actions {...phoneListSlot("actions")} className="flex flex-wrap items-center gap-2 phone-list:flex-nowrap phone-list:gap-1">
        {officeEnabled && overview && <SourcesDialog api={api} connections={connections} notice={notice("personalConnectionNotice")} noticeVersion={overview.notice.version} onChanged={() => void refreshOverview()} open={sourcesOpen} onOpenChange={setSourcesOpen} hideTrigger={flatPhone} />}
        <UploadDialog tenantId={tenantId} canUpload={canUpload} open={uploadOpen} onOpenChange={setUploadOpen} />
        <PhoneMoreSheet pin="files" title={t("title")} actions={[
          { id: "sources", label: t("sources.open"), icon: Cable, hidden: !(flatPhone && officeEnabled && overview), onSelect: () => setSourcesOpen(true) },
          { id: "list", label: t("detail.list"), icon: List, checked: phoneView === "list", hidden: !flatPhone, onSelect: () => setPhoneView("list") },
          { id: "grid", label: t("detail.grid"), icon: LayoutGrid, checked: phoneView === "grid", hidden: !flatPhone, onSelect: () => setPhoneView("grid") }]} />
      </div>
    </div>

    <div {...phoneListFlat} className="flex flex-wrap items-center gap-3">
      <div {...phoneListSlot("lead")} className="relative min-w-0 flex-1 sm:max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} maxLength={300} aria-label={t("search")} placeholder={menu && narrow ? t("phoneSearch") : t("searchPlaceholder")} className="h-11 ps-10 lg:h-9 lg:ps-9" data-testid="files-search" />
      </div>
      <div {...phoneListSlot("chips")} className="flex min-w-0 items-center gap-3 phone-list:block"><ChipRow label={t("views")} labelHidden className="mx-0 px-0" chips={menu && narrow ? [...tool.chips, ...(nav ? [{ id: "folder", label: nav.path.at(-1)?.name ?? nav.source.name, icon: X, active: true, removable: true, testId: "tool-filter",
        // One level up from a nested folder, else back to the list.
        onSelect: () => nav.path.length > 1 ? setNav({ source: nav.source, path: nav.path.slice(0, -1) }) : home() }] : [])] : [
        { id: "home", label: t("recent"), active: !explorer, onSelect: home },
        { id: "all", label: t("allFiles"), active: explorer && !nav && !search, onSelect: () => { setNav(null); setQuery(""); setBrowseAll(true); } }]} />
        {!flatPhone && <ViewToggle view={phoneView} onView={setPhoneView} label={t("detail.view")} listLabel={t("detail.list")} gridLabel={t("detail.grid")} className="phone-list:hidden" />}</div>
      {drives.length > 0 && <div {...phoneListSlot("filters")}><SourceFilter sources={sources} selection={selection} onToggle={toggle} onAll={() => { setSelection(none); home(); }} /></div>}
      <p data-phone-count {...phoneListSlot("count")} className="hidden text-muted-foreground phone-list:block"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count: explorer ? explorerEntries.length : harvestFiles.length })}</span></p>
    </div>

    {unhealthy.length > 0 && <Alert variant="attention" role="status" data-testid="source-attention"><TriangleAlert aria-hidden="true" /><AlertDescription>{t("sourceAttention")}</AlertDescription></Alert>}
    {actionError && <Alert variant="destructive"><AlertDescription>{actionError}</AlertDescription></Alert>}
    {sourceAlerts}
    {partial && <Alert role="status" data-testid="partial-notice"><AlertDescription>{t("partial")}</AlertDescription></Alert>}

    {explorer
      ? <Card className={flatCard} data-testid="files-explorer">
        <CardHeader className="border-b py-4 [[data-unified-phone]_&]:max-lg:hidden"><CardTitle className="flex min-w-0 items-center gap-2" data-testid="files-location">
          <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 lg:size-8" aria-label={t("up")} onClick={up} data-testid="files-up"><ArrowLeft aria-hidden="true" /></Button>
          {marked && nav && !search && <SourceLogo source={nav.source.kind} className="size-4 shrink-0" />}
          <h2 className="min-w-0 truncate">{place}</h2>
        </CardTitle></CardHeader>
        <CardContent className="p-0">
          <FilesTable {...tableProps} entries={explorerEntries} label={t("listLabel")} note={unifiedPhone && harvestFiles.length < HARVEST_LIMIT ? undefined : harvestNote} phoneNote={harvestFiles.length >= HARVEST_LIMIT} state={listingBusy && explorerEntries.length === 0 ? "loading" : "ready"}
            empty={<EmptyState icon={FolderOpen} size="compact" title={search ? t("noMatches") : t("emptyFolder")} />} pagination={<>{moreButtons}</>} />
        </CardContent>
      </Card>
      : <>
        {listingBusy && homeFolders.length === 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-busy="true" aria-label={t("loading")}>{[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-20 rounded-xl" />)}</div>}
        {/* Gone on a phone: hidden by the stylesheet until the page is ready, then not drawn at all (the list holds the folders). */}
        {!flatPhone && homeFolders.length > 0 && <section aria-label={t("folders")} className="[[data-unified-phone]_&]:max-lg:hidden"><FolderCards folders={homeFolders} marked={marked} onOpen={openFolder} /></section>}
        <Card className={flatCard} data-testid="recent-files">
          <h2 className="sr-only hidden [[data-unified-phone]_&]:max-lg:block">{t("recent")}</h2>
          <CardHeader className="border-b py-4 [[data-unified-phone]_&]:max-lg:hidden"><CardTitle><h2>{t("recent")}</h2></CardTitle><CardAction><Button type="button" variant="outline" size="responsive" onClick={() => setBrowseAll(true)} data-testid="view-all">{t("viewAll")}</Button></CardAction></CardHeader>
          <CardContent className="p-0">
            <FilesTable {...tableProps} entries={flatPhone && phoneChip === "all" ? [...homeFolders, ...allFiles] : recent} label={t("recent")} note={unifiedPhone && harvestFiles.length < HARVEST_LIMIT ? undefined : harvestNote} phoneNote={harvestFiles.length >= HARVEST_LIMIT} state={listingBusy && recent.length === 0 ? "loading" : "ready"} empty={noneYet}
              // The phone's All list is the only way to a drive's later pages, as the explorer is on the desktop.
              pagination={flatPhone && phoneChip === "all" ? <>{moreButtons}</> : undefined} />
          </CardContent>
        </Card>
        {!flatPhone && harvestShown && <div className="[[data-unified-phone]_&]:max-lg:hidden"><StorageOverview files={harvestFiles} limit={HARVEST_LIMIT} /></div>}
      </>}
    {deleting && <DeleteFileDialog tenantId={tenantId} file={deleting} onClose={() => setDeleting(null)} onDeleted={() => { setDeleting(null); notify.success(t("delete.done")); router.refresh(); }} />}
  </PhoneListHead>;
}
