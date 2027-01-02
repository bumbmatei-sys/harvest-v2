/** Derived from Shadcn UI Kit item tables16 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the transaction table's layout (entry with a muted reference line, category badge, date, signed amount on the right, an edit action) on Harvest's DataTable, without TanStack Table. Local changes: docs/ui-sources.md. */
"use client";
import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useHydrated } from "@/hooks/use-hydrated";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { Coins, Download, Ellipsis, FolderKanban, Heart, Eye, MoreHorizontal, Pencil, Plus, Search, SlidersHorizontal, Trash2, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRequest } from "@/hooks/use-request";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { QuickExpense } from "@/components/quick-create/quick-expense";
import { formatCents } from "@/lib/fundraising";
import { recallView, rememberView } from "@/lib/remembered-view";
import { ledgerFiltersSchema } from "@/lib/ledger-filters-schema";
import { justTraversed } from "@/lib/traversal";
import { dayDate, editable, leadCurrency, ledgerQuery, signedCents, type LedgerEntry, type LedgerFilters, type LedgerPage, type LedgerType } from "@/lib/ministry-ledger";
import { ChipRow } from "@/components/discover/discover-chips";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusBadge } from "@/components/status-badge";
import { ExpenseDialog } from "@/components/fundraising/giving-dialogs";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { LedgerFilterButton, LedgerFilterChips } from "./ledger-filters";
import { useCategoryName } from "./use-category-name";
import { LedgerPhoneRows } from "./ledger-phone-rows";
import { LedgerEntrySheet } from "./ledger-entry-sheet";
import { LedgerCharts, LedgerPhoneStats } from "./ledger-charts";
import { LedgerBalancePanel } from "./ledger-balance-panel";
import { useOnNewServerData } from "@/hooks/use-server-rows";
import { downloadOnClick, startDownload } from "@/lib/download";

type Tab = "all" | LedgerType;
const tabs: readonly Tab[] = ["all", "income", "expense"];

/**
 * Giving > Income and expenses: every gift, gift correction and ministry expense in one list, with the totals and charts of one currency at a
 * time (never added across currencies; ledger-charts.tsx). The type tab and the period, category and campaign filters run on the server (the totals follow them); the search narrows the loaded
 * rows (not the charts). Gifts and corrections are read-only; expenses are added, edited and voided here. The header copies the CRM list header; on a phone
 * PhoneListHead orders the search with More and add, the type pills with the filter button, the filter chips and the count, then the totals and the
 * rows by day.
 */
export function LedgerScreen({ tenantId, initial, campaigns, canCreateProject = false }: { tenantId: string; initial: LedgerPage; campaigns: { id: string; name: string; /** Named on its rows, never offered. */ archived?: boolean }[]; /** campaigns:write: "New project" is offered while there is none. */ canCreateProject?: boolean }) {
  const t = useTranslations("Ledger"), format = useFormatter(), locale = useLocale(), request = useRequest();
  const api = `/api/workspaces/${tenantId}/giving/ledger`;
  const [filters, setFilters] = useState<LedgerFilters>({});
  const [page, setPage] = useState(initial), [state, setState] = useState<"ready" | "loading" | "error">("ready"), [more, setMore] = useState(false);
  const [query, setQuery] = useRemembered<string>("search", ""), [currency, setCurrency] = useState<string | null>(null);
  const [open, setOpen] = useState<LedgerEntry | null>(null), [editing, setEditing] = useState<LedgerEntry | null>(null), [voiding, setVoiding] = useState<LedgerEntry | null>(null);
  const [creating, setCreating] = useState(false), [unfolded, setUnfolded] = useState(true);
  const seq = useRef(0), search = useRef("");
  useCreateIntent("expense", () => setCreating(true));

  const campaignNames = useMemo(() => new Map(campaigns.map((campaign) => [campaign.id, campaign.name])), [campaigns]);
  const campaignName = useCallback((entry: LedgerEntry) => (entry.campaignId && campaignNames.get(entry.campaignId)) || null, [campaignNames]);
  const categoryName = useCategoryName();
  const offered = useMemo(() => campaigns.filter((campaign) => !campaign.archived), [campaigns]);
  const title = useCallback((entry: LedgerEntry) => {
    if (entry.kind === "expense") return categoryName(entry.category);
    if (entry.reason === "refunded") return entry.donorName === undefined ? t("kinds.refund") : t("refundOf", { name: entry.donorName ?? t("anonymous") });
    return t(`kinds.${entry.kind}`);
  }, [t, categoryName]);
  const caption = useCallback((entry: LedgerEntry) => [campaignName(entry), entry.note].filter(Boolean).join(" · ") || t(`types.${entry.type}`), [campaignName, t]);
  // Categories offered by the filter: those seen in the loaded rows, plus the one filtered on.
  const categories = useMemo(() => [...new Set([...page.entries.map((entry) => entry.category), ...(filters.category ? [filters.category] : [])])].sort(), [page.entries, filters.category]);

  const load = useCallback(async (next: LedgerFilters, offset = 0, quiet = false) => {
    const mine = ++seq.current;
    if (offset) setMore(true); else if (!quiet) setState("loading");
    const result = await request<LedgerPage>(`${api}${ledgerQuery(next, { offset }, search.current)}`, { method: "GET" });
    if (mine !== seq.current) return;
    setMore(false);
    if (!result.ok) { setState("error"); return; }
    setState("ready");
    setPage((current) => offset ? { ...result.data, entries: [...current.entries, ...result.data.entries] } : result.data);
  }, [api, request]);
  const apply = (next: LedgerFilters) => { setFilters(next); rememberView(window.sessionStorage, `ledger:${tenantId}`, next); void load(next); };
  // Returning by Back or Forward brings the filters the person last chose (U01-09); a fresh visit by a link starts clean, as before. The first page then loads under them.
  useEffect(() => {
    if (!justTraversed()) return;
    const saved = recallView(window.sessionStorage, `ledger:${tenantId}`, ledgerFiltersSchema);
    if (saved) queueMicrotask(() => { setFilters(saved); void load(saved); });
  }, [tenantId, load]);
  const reload = () => { setOpen(null); void load(filters); };
  useOnNewServerData(initial, () => void load(filters, 0, true));

  // Search runs on the server over the whole ledger, a moment after typing stops.
  const needle = query.trim();
  useEffect(() => {
    if (needle === search.current) return;
    const timer = window.setTimeout(() => { search.current = needle; void load(filters); }, 300);
    return () => window.clearTimeout(timer);
  }, [needle, filters, load]);
  const shown = page.entries, count = page.count;
  const tab: Tab = filters.type ?? "all";
  const filtered = Boolean(filters.type || filters.from || filters.category || filters.campaignId || query.trim());

  const exportHref = `${api}/export${ledgerQuery(filters)}`;
  const addButton = <Button className="min-h-11 lg:min-h-9" onClick={() => setCreating(true)}><Plus aria-hidden="true" />{t("addExpense")}</Button>;

  const amount = (entry: LedgerEntry) => {
    const signed = signedCents(entry), incoming = BigInt(signed) > 0n;
    return <span className={cn("tabular-nums", incoming && !entry.voidedAt && "text-success", entry.voidedAt && "text-muted-foreground line-through")}>{incoming ? t("moneyIn", { amount: formatCents(signed, entry.currency, locale) }) : formatCents(signed, entry.currency, locale)}</span>;
  };
  const columns: DataTableColumn[] = [
    // The name takes what the other columns leave, and is cut there: a long name or note never pushes the table off the screen.
    { id: "entry", header: t("columns.entry"), card: "title", className: "w-full max-w-0" },
    { id: "type", header: t("columns.type"), showFrom: "@md" },
    { id: "campaign", header: t("campaign"), showFrom: "@lg" },
    { id: "date", header: t("columns.date") },
    { id: "amount", header: t("columns.amount"), align: "end" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const tableRows: DataTableRow[] = shown.map((entry) => ({
    id: entry.id, label: title(entry),
    cells: {
      entry: <div className="flex min-w-0 flex-col">
        <button type="button" className={cn("truncate text-start font-medium underline-offset-4 hover:underline", entry.voidedAt && "line-through")} onClick={() => setOpen(entry)}>{title(entry)}</button>
        {entry.note && <span className="text-muted-foreground truncate text-xs">{entry.note}</span>}
      </div>,
      type: <span className="flex flex-wrap gap-1"><Badge variant="outline">{t(`types.${entry.type}`)}</Badge>{entry.voidedAt && <StatusBadge tone="neutral" label={t("voided")} />}</span>,
      campaign: <span className="text-muted-foreground">{campaignName(entry) ?? t("none")}</span>,
      date: <span className="text-muted-foreground tabular-nums">{format.dateTime(printableDay(dayDate(entry.date)), { timeZone: "UTC", dateStyle: "medium" })}</span>,
      amount: <div className="text-right font-medium">{amount(entry)}</div>,
      actions: <div className="flex justify-end">
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={t("actionsFor", { name: title(entry) })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setOpen(entry)}><Eye aria-hidden="true" />{t("view")}</DropdownMenuItem>
            {editable(entry) && <>
              <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setEditing(entry)}><Pencil aria-hidden="true" />{t("edit")}</DropdownMenuItem>
              <DropdownMenuItem className="max-lg:min-h-11" variant="destructive" onSelect={() => setVoiding(entry)}><Trash2 aria-hidden="true" />{t("void")}</DropdownMenuItem>
            </>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>,
    },
  }));

  const phoneList = usePhoneList(), unified = useUnifiedPhone(), menu = useUnifiedMenu(), hydrated = useHydrated();
  // Charts show one currency at a time (never added across currencies): the chosen one while it is in the totals, else the largest.
  const currencies = page.totals.map((total) => total.currency);
  const chartCurrency = currency && currencies.includes(currency) ? currency : leadCurrency(page.totals);
  const chartTotal = page.totals.find((total) => total.currency === chartCurrency);
  const totals = chartTotal && <div data-ledger-totals="" data-ledger-currency={chartTotal.currency}>
    <div className="phone-list:hidden"><LedgerCharts aggregates={page} total={chartTotal} currencies={currencies} ranged={Boolean(filters.from || filters.to)} onCurrency={setCurrency} /></div>
    <div className="hidden phone-list:block [[data-unified-phone]_&]:hidden">{!menu && <LedgerPhoneStats aggregates={page} total={chartTotal} />}</div>
  </div>;

  const empty = filtered
    ? <EmptyState icon={Search} title={t("noMatches")} size="compact" action={<Button variant="outline" onClick={() => { setQuery(""); apply({}); }}>{t("resetFilters")}</Button>} />
    : <EmptyState illustration="emptyGiving" title={t("empty")} action={addButton} />;
  const failed = <Alert variant="destructive" role="alert"><TriangleAlert aria-hidden="true" /><AlertDescription className="flex flex-wrap items-center gap-2">{t("loadFailed")}
    <Button type="button" variant="outline" size="sm" onClick={() => void load(filters)}>{t("retry")}</Button></AlertDescription></Alert>;
  const loadMore = page.entries.length < page.count
    ? <div className="flex justify-center"><Button type="button" variant="outline" className="min-h-11" disabled={more} onClick={() => void load(filters, page.entries.length)}>{more && <Spinner decorative size="sm" />}{t("loadMore")}</Button></div> : null;
  const filterButton = <LedgerFilterButton filters={filters} categories={categories} campaigns={campaigns} onChange={(draft) => apply({ type: filters.type, ...draft })} />;
  const chips = <LedgerFilterChips filters={filters} campaigns={campaigns} onRemove={(keys) => { const next = { ...filters }; for (const key of keys) delete next[key]; apply(next); }} />;

  return <PhoneListHead className="min-w-0 space-y-4">
    {/* Header: the CRM list header (eyebrow, title with count, actions); on a phone the count line, and More (export) beside the round add button. */}
    <div {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 max-lg:flex-nowrap lg:items-end">
      <div {...phoneListFlat} className="min-w-0">
        <h1 className="flex items-center gap-2.5 text-page-title font-semibold tracking-tight">{t("title")}<Badge variant="secondary" className="rounded-md tabular-nums">{format.number(page.count, "integer")}</Badge></h1>
        <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count })}</span></p></div>
      <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1 lg:gap-2">
        <div className="hidden lg:contents">
          {/* Two buttons; everything else is under •••. */}
          <Button variant="outline" asChild><Link href={`/workspaces/${tenantId}/giving/gifts?create=gift`}><Heart aria-hidden="true" />{t("recordGift")}</Link></Button>
          {addButton}
          <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" className="size-11 lg:size-9" aria-label={t("moreActions")} data-ledger-more=""><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {offered.length > 0 && <DropdownMenuItem asChild><Link href={`/workspaces/${tenantId}/giving/ledger?view=projects`} data-ledger-projects=""><FolderKanban aria-hidden="true" />{t("byProject")}</Link></DropdownMenuItem>}
              {offered.length === 0 && canCreateProject && <DropdownMenuItem asChild><Link href={`/workspaces/${tenantId}/campaigns/new`}><FolderKanban aria-hidden="true" />{t("newProject")}</Link></DropdownMenuItem>}
              <DropdownMenuItem asChild><a href={exportHref} download onClick={downloadOnClick} data-ledger-export=""><Download aria-hidden="true" />{t("export")}</a></DropdownMenuItem>
            </DropdownMenuContent></DropdownMenu></div>
        <PhoneMoreSheet title={t("title")} label={t("moreActions")} className="[[data-unified-phone]_&]:lg:hidden" actions={[
          // The existing Record gift form, on the Gifts screen; first, beside the Add expense the sheet puts on top.
          { id: "gift", label: t("recordGift"), icon: Heart, href: `/workspaces/${tenantId}/giving/gifts?create=gift` },
          { id: "filters", label: t("filters"), icon: SlidersHorizontal, checked: Boolean(filters.from || filters.to || filters.category || filters.campaignId) || undefined, onSelect: () => document.querySelector<HTMLElement>("main [data-ledger-filters]")?.click() },
          { id: "export", label: t("export"), icon: Download, onSelect: () => void startDownload(exportHref) },
          { id: "projects", label: t("byProject"), icon: FolderKanban, href: `/workspaces/${tenantId}/giving/ledger?view=projects`, hidden: offered.length === 0 },
          ...(currencies.length > 1 && chartCurrency ? currencies.map((code) => ({ id: `currency-${code}`, label: code, icon: Coins, checked: chartCurrency === code, onSelect: () => setCurrency(code) })) : []),
        ]} />
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")} className="lg:hidden [[data-unified-phone]_&]:hidden"><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem asChild className="min-h-11"><a href={exportHref} download onClick={downloadOnClick}><Download aria-hidden="true" />{t("export")}</a></DropdownMenuItem>
            {/* The charts' currency, as a compact menu control on phones (the desktop overview has its own select). */}
            {currencies.length > 1 && chartCurrency && <><DropdownMenuSeparator /><DropdownMenuLabel className="text-xs text-muted-foreground">{t("charts.currency")}</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={chartCurrency} onValueChange={setCurrency}>
                {currencies.map((code) => <DropdownMenuRadioItem key={code} value={code} className="min-h-11">{code}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup></>}
          </DropdownMenuContent></DropdownMenu>
        <PhoneRoundButton label={t("addExpense")} className="lg:hidden" data-list-add onClick={() => setCreating(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
      </div>
    </div>

    {/* Phone: search, type pills with the filter button, filter chips (all placed by PhoneListHead); the totals and the rows follow the count. */}
    <div {...phoneListFlat} className="hidden space-y-3 phone-list:block" data-density="compact">
      <div {...phoneListSlot("lead")} className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("phoneSearch")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" /></div>
      <div {...phoneListSlot("chips")} className="[[data-unified-phone]_&]:flex [[data-unified-phone]_&]:flex-col [[data-unified-phone]_&]:gap-4">{menu && (unified || !hydrated) && chartTotal && <div className="lg:hidden"><LedgerBalancePanel total={chartTotal} /></div>}<ChipRow label={t("typeTabs")} labelHidden className="mx-0 px-0" chips={tabs.map((value) => ({ id: value, label: t(`tabs.${value}`), active: tab === value, onSelect: () => apply({ ...filters, type: value === "all" ? undefined : value }) }))} /></div>
      <div {...phoneListSlot("chips-end")}>{filterButton}</div>
      {/* Only when a filter is set, as the CRM list: an empty place would add a row gap above the count. */}
      {(filters.from || filters.to || filters.category || filters.campaignId) && <div {...phoneListSlot("filters")}>{chips}</div>}
    </div>

    {totals}

    <div className="hidden phone-list:block" data-ledger-phone="">
      {state === "error" ? failed : state === "loading" ? <div className="flex justify-center py-8"><Spinner label={t("loading")} /></div>
        : shown.length ? <div className="space-y-3"><LedgerPhoneRows entries={shown} title={title} caption={caption} label={t("listLabel")} onOpen={setOpen}
          group={{ open: unfolded, onOpenChange: setUnfolded, addLabel: t("addExpense"), onAdd: () => setCreating(true) }} />{loadMore}</div> : phoneList && empty}
    </div>

    <div className="phone-list:hidden">
      <DataTable label={t("listLabel")} columns={columns} rows={tableRows} state={state} error={failed} loadingLabel={t("loading")}
        toolbar={{
          search: <InputGroup className="w-full max-lg:min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
            <InputGroupInput type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="max-lg:min-h-11" /></InputGroup>,
          filters: <div className="flex flex-wrap items-center gap-2">{filterButton}{chips}</div>,
        }}
        tabs={{ label: t("typeTabs"), value: tab, onValueChange: (value) => apply({ ...filters, type: value === "all" ? undefined : value as LedgerType }), items: tabs.map((value) => ({ value, label: t(`tabs.${value}`) })) }}
        empty={!phoneList && empty} pagination={loadMore ?? undefined} />
    </div>

    <LedgerEntrySheet entry={open} title={title} campaignName={campaignName} onClose={() => setOpen(null)}
      onEdit={(entry) => { setOpen(null); setEditing(entry); }} onVoid={(entry) => { setOpen(null); setVoiding(entry); }} />
    {/* One short form at every width, the same as from +. */}
    {creating && <QuickExpense tenantId={tenantId} onClose={() => setCreating(false)} onSaved={reload} />}
    {editing && editing.version !== null && <ExpenseDialog key={editing.id} endpoint={`${api}/expenses`} campaigns={campaigns.filter((campaign) => !campaign.archived || campaign.id === editing.campaignId)} open onOpenChange={(value) => { if (!value) setEditing(null); }}
      entry={{ ...editing, version: editing.version }} onSaved={reload} />}
    <ConfirmDialog open={voiding !== null} onOpenChange={(value) => { if (!value) setVoiding(null); }} title={t("voidTitle")} description={t("voidDescription")}
      confirmLabel={t("void")} cancelLabel={t("cancel")} busyLabel={t("voiding")} failedLabel={t("voidFailed")}
      onConfirm={async () => {
        if (!voiding || voiding.version === null) return;
        const result = await request(`${api}/expenses/${voiding.id}`, { method: "PATCH", body: { action: "void", version: voiding.version } });
        if (!result.ok) return result.error;
        setVoiding(null); reload();
      }} />
  </PhoneListHead>;
}

