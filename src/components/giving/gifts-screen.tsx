/** Harvest-owned composition, no kit code of its own: the header, DataTable columns and phone rows follow the ledger screen (tables16 layout and list-block7 rows, approved 2026-12-05), the detail is the shared LedgerEntrySheet (list-block4 rows) and the forms are form-layout8's dialogs (approved 2026-11-27). Notes: docs/ui-sources.md. */
"use client";
import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { ChipRow } from "@/components/discover/discover-chips";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { Download, Eye, FileText, MoreHorizontal, PencilLine, PiggyBank, Plus, Search, TriangleAlert, Undo2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRequest } from "@/hooks/use-request";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { formatCents } from "@/lib/fundraising";
import { dayDate, ledgerQuery, signedCents, type LedgerEntry, type LedgerPage } from "@/lib/ministry-ledger";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatusBadge } from "@/components/status-badge";
import { CorrectGiftDialog } from "@/components/fundraising/giving-dialogs";
import { QuickGift } from "@/components/quick-create/quick-gift";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { LedgerPhoneRows } from "./ledger-phone-rows";
import { LedgerEntrySheet } from "./ledger-entry-sheet";

type State = "recorded" | "reversed";
type GiftTotals = { thisMonth: { currency: string; cents: string }[]; thisYear: { currency: string; cents: string }[]; everyMonth: { currency: string; cents: string }[]; monthStart: string };

/**
 * Giving > Gifts: every gift and gift correction (the ledger's income rows, newest first, 50 at a time), with Record gift for a general gift (no
 * fundraising page). A general gift that still counts has Receipt, Correct and Refund; a fundraising campaign's gift has Receipt and a link to its
 * campaign, where it is corrected. Corrections are read-only. Desktop: the CRM list header over the shared DataTable; phone: PhoneListHead with
 * the search and the round add button, the count, then the rows by day; a row opens the entry full screen.
 */
export function GiftsScreen({ tenantId, initial, campaigns, fundraising, totals }: {
  tenantId: string; initial: LedgerPage; campaigns: { id: string; name: string }[]; fundraising: { id: string; title: string }[]; /** Above the list on a computer. */ totals: GiftTotals;
}) {
  const t = useTranslations("ManualGiving"), l = useTranslations("Ledger");
  const format = useFormatter(), locale = useLocale(), request = useRequest(), router = useRouter();
  const ledger = `/api/workspaces/${tenantId}/giving/ledger`, giving = `/api/workspaces/${tenantId}/giving`;
  const [page, setPage] = useState(initial), [state, setState] = useState<"ready" | "loading" | "error">("ready"), [more, setMore] = useState(false);
  const [recent, setRecent] = useState(false), unified = useUnifiedPhone(), menu = useUnifiedMenu();
  const [query, setQuery] = useRemembered<string>("search", ""), [open, setOpen] = useState<LedgerEntry | null>(null);
  const [creating, setCreating] = useState(false), [correcting, setCorrecting] = useState<LedgerEntry | null>(null), [refunding, setRefunding] = useState<LedgerEntry | null>(null);
  const seq = useRef(0), search = useRef(""), byRecorded = useRef(false), from = useRef<string | undefined>(undefined);
  const [month, setMonth] = useState(false);
  useCreateIntent("gift", () => setCreating(true));

  const campaignNames = useMemo(() => new Map(campaigns.map((campaign) => [campaign.id, campaign.name])), [campaigns]);
  const fundraisingTitles = useMemo(() => new Map(fundraising.map((row) => [row.id, row.title])), [fundraising]);
  // A gift is reversed when its correction is among the loaded rows (corrections are newer, so they load first); the server refuses a second one.
  const states = useMemo(() => {
    const reversed = new Set(page.entries.filter((entry) => entry.kind === "reversal" && entry.correctionOf).map((entry) => entry.correctionOf!));
    return new Map(page.entries.filter((entry) => entry.kind === "gift").map((entry) => [entry.id, (reversed.has(entry.id) ? "reversed" : "recorded") as State]));
  }, [page.entries]);
  const destination = useCallback((entry: LedgerEntry) => {
    const fund = entry.fundraisingId ? fundraisingTitles.get(entry.fundraisingId) ?? t("fundraisingGift") : null;
    return [fund, entry.campaignId ? campaignNames.get(entry.campaignId) : null, entry.note].filter(Boolean).join(" · ") || t("general");
  }, [campaignNames, fundraisingTitles, t]);
  const campaignName = useCallback((entry: LedgerEntry) => (entry.campaignId && campaignNames.get(entry.campaignId)) || null, [campaignNames]);
  const title = useCallback((entry: LedgerEntry) => entry.kind === "gift" && entry.donorName !== undefined ? entry.donorName ?? t("anonymous") : l(`kinds.${entry.kind as "gift"}`), [l, t]);
  const general = (entry: LedgerEntry) => entry.kind === "gift" && entry.fundraisingId === null && states.get(entry.id) === "recorded";
  const receiptHref = (entry: LedgerEntry) => `/workspaces/${tenantId}/giving/gifts/${entry.id}/receipt`;
  const fundraisingHref = (entry: LedgerEntry) => `/workspaces/${tenantId}/giving/fundraising/${entry.fundraisingId}`;

  const load = useCallback(async (offset = 0) => {
    const mine = ++seq.current;
    if (offset) setMore(true); else setState("loading");
    const result = await request<LedgerPage>(`${ledger}${ledgerQuery({ type: "income", from: from.current }, { offset }, search.current, byRecorded.current ? "recorded" : undefined)}`, { method: "GET" });
    if (mine !== seq.current) return;
    setMore(false);
    if (!result.ok) { setState("error"); return; }
    setState("ready");
    setPage((current) => offset ? { ...result.data, entries: [...current.entries, ...result.data.entries] } : result.data);
  }, [ledger, request]);
  const reload = () => { setOpen(null); void load(); router.refresh(); };

  // Search runs on the server over every gift, a moment after typing stops.
  const needle = query.trim();
  useEffect(() => {
    if (needle === search.current) return;
    const timer = window.setTimeout(() => { search.current = needle; void load(); }, 300);
    return () => window.clearTimeout(timer);
  }, [needle, load]);
  // Recent is the server's order over every gift (latest recorded first), not a reshuffle of the rows already here.
  useEffect(() => {
    if (recent === byRecorded.current) return;
    byRecorded.current = recent;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [recent, load]);
  // "This month" asks the server for the gifts dated in it.
  useEffect(() => {
    const wanted = month ? totals.monthStart : undefined;
    if (wanted === from.current) return;
    from.current = wanted;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [month, totals.monthStart, load]);
  const shown = page.entries;
  const count = page.count;
  const stateBadge = (entry: LedgerEntry) => {
    if (entry.kind !== "gift") return { tone: "neutral" as const, label: l("kinds.reversal") };
    return states.get(entry.id) === "reversed" ? { tone: "warning" as const, label: t("states.reversed") } : { tone: "success" as const, label: t("states.recorded") };
  };
  const amount = (entry: LedgerEntry) => {
    const signed = signedCents(entry), incoming = BigInt(signed) > 0n, reversed = states.get(entry.id) === "reversed";
    return <span className={cn("tabular-nums", incoming && !reversed && "text-success", reversed && "text-muted-foreground line-through")}>
      {incoming ? l("moneyIn", { amount: formatCents(signed, entry.currency, locale) }) : formatCents(signed, entry.currency, locale)}</span>;
  };
  // The same actions as menu items (row menu, phone detail) and as buttons (desktop detail footer).
  const menuItems = (entry: LedgerEntry) => entry.kind !== "gift" ? null : <>
    <DropdownMenuItem asChild className="max-lg:min-h-11"><Link href={receiptHref(entry)}><FileText aria-hidden="true" />{t("receiptAction")}</Link></DropdownMenuItem>
    {general(entry) && <>
      <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => { setOpen(null); setCorrecting(entry); }}><PencilLine aria-hidden="true" />{t("correct")}</DropdownMenuItem>
      <DropdownMenuItem className="max-lg:min-h-11" variant="destructive" onSelect={() => { setOpen(null); setRefunding(entry); }}><Undo2 aria-hidden="true" />{t("refund")}</DropdownMenuItem>
    </>}
    {entry.fundraisingId && <DropdownMenuItem asChild className="max-lg:min-h-11"><Link href={fundraisingHref(entry)}><PiggyBank aria-hidden="true" />{t("openFundraising")}</Link></DropdownMenuItem>}
  </>;
  const buttons = (entry: LedgerEntry) => entry.kind !== "gift" ? null : <>
    {general(entry) && <>
      <Button type="button" variant="outline" onClick={() => { setOpen(null); setRefunding(entry); }}><Undo2 aria-hidden="true" />{t("refund")}</Button>
      <Button type="button" variant="outline" onClick={() => { setOpen(null); setCorrecting(entry); }}><PencilLine aria-hidden="true" />{t("correct")}</Button>
    </>}
    {entry.fundraisingId && <Button variant="outline" asChild><Link href={fundraisingHref(entry)}><PiggyBank aria-hidden="true" />{t("openFundraising")}</Link></Button>}
    <Button asChild><Link href={receiptHref(entry)}><FileText aria-hidden="true" />{t("receiptAction")}</Link></Button>
  </>;

  const columns: DataTableColumn[] = [
    { id: "gift", header: t("columns.gift"), card: "title", className: "w-full max-w-0" },
    { id: "destination", header: t("columns.destination"), showFrom: "@md" },
    { id: "status", header: t("columns.status"), showFrom: "@lg" },
    { id: "date", header: t("columns.date") },
    { id: "method", header: t("columns.method"), showFrom: "@lg" },
    { id: "amount", header: t("columns.amount"), align: "end" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const tableRows: DataTableRow[] = shown.map((entry) => {
    const badge = stateBadge(entry);
    return {
      id: entry.id, label: title(entry),
      cells: {
        gift: <div className="flex min-w-0 flex-col">
          <button type="button" className="truncate text-start font-medium underline-offset-4 hover:underline" onClick={() => setOpen(entry)}>{title(entry)}</button>
          <span className="text-muted-foreground truncate text-xs @md:hidden">{destination(entry)}</span>
        </div>,
        destination: <span className="text-muted-foreground">{destination(entry)}</span>,
        status: <StatusBadge tone={badge.tone} label={badge.label} dot />,
        date: <span className="text-muted-foreground tabular-nums">{format.dateTime(printableDay(dayDate(entry.date)), { dateStyle: "medium" })}</span>,
        method: <span className="text-muted-foreground">{entry.method}</span>,
        amount: <div className="text-right font-medium">{amount(entry)}</div>,
        actions: <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" className="max-lg:size-11" aria-label={t("actionsFor", { name: `${title(entry)} ${format.dateTime(printableDay(dayDate(entry.date)), { dateStyle: "medium" })}` })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setOpen(entry)}><Eye aria-hidden="true" />{t("view")}</DropdownMenuItem>
              {menuItems(entry)}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>,
      },
    };
  });

  // Files for the books: the list as it is searched now, and one row per donor for a year.
  const year = new Date().getUTCFullYear();
  // The file follows the screen: its search, and the phone's Recent order.
  const asShown = new URLSearchParams({ ...(needle ? { q: needle } : {}), ...(unified && recent ? { sort: "recent" } : {}) }).toString();
  const exports = [{ id: "gifts", label: t("export.gifts"), href: `${giving}/gifts/export${asShown ? `?${asShown}` : ""}` },
    ...[year, year - 1, year - 2].map((value) => ({ id: `year-${value}`, label: t("export.year", { year: String(value) }), href: `${giving}/donor-year-export?year=${value}` }))];
  const exportMenu = <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="outline" className="min-h-11 lg:min-h-9" data-gifts-export=""><Download aria-hidden="true" />{t("export.action")}</Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      {exports.map((item) => <DropdownMenuItem key={item.id} asChild><a href={item.href} download><Download aria-hidden="true" />{item.label}</a></DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
  const addButton = <Button className="min-h-11 lg:min-h-9" onClick={() => setCreating(true)}><Plus aria-hidden="true" />{t("recordGift")}</Button>;
  const phoneList = usePhoneList();
  const empty = query.trim()
    ? <EmptyState illustration="emptySearch" title={t("noMatches")} size="compact" action={<Button variant="outline" onClick={() => setQuery("")}>{t("resetSearch")}</Button>} />
    : <EmptyState illustration="emptyGiving" title={t("empty")} size="compact" action={addButton} />;
  const failed = <Alert variant="destructive" role="alert"><TriangleAlert aria-hidden="true" /><AlertDescription className="flex flex-wrap items-center gap-2">{t("loadFailed")}
    <Button type="button" variant="outline" size="sm" onClick={() => void load()}>{t("retry")}</Button></AlertDescription></Alert>;
  const loadMore = page.entries.length < page.count
    ? <div className="flex justify-center"><Button type="button" variant="outline" className="min-h-11" disabled={more} onClick={() => void load(page.entries.length)}>{more && <Spinner decorative size="sm" />}{t("loadMore")}</Button></div> : null;

  return <PhoneListHead className="min-w-0 space-y-4" data-gifts-screen="">
    <div {...phoneListFlat} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 max-lg:flex-nowrap lg:items-end">
      <div {...phoneListFlat} className="min-w-0">
        <h1 className="flex items-center gap-2.5 text-page-title font-semibold tracking-tight">{t("title")}<Badge variant="secondary" className="rounded-md tabular-nums">{format.number(page.count, "integer")}</Badge></h1>
        <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count })}</span></p></div>
      <div data-density="compact" data-list-actions {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1 lg:gap-2">
        <div className="hidden lg:contents">{exportMenu}{addButton}</div>
        <PhoneMoreSheet title={t("title")} className="[[data-unified-phone]_&]:lg:hidden" actions={exports.map((item) => ({ ...item, icon: Download }))} />
        {/* With the earlier phone menus there is no ••• sheet: the same files from a round button. */}
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("export.action")} className="lg:hidden [[data-unified-phone]_&]:hidden"><Download aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {exports.map((item) => <DropdownMenuItem key={item.id} asChild className="min-h-11"><a href={item.href} download><Download aria-hidden="true" />{item.label}</a></DropdownMenuItem>)}
          </DropdownMenuContent></DropdownMenu>
        <PhoneRoundButton label={t("recordGift")} className="lg:hidden" data-list-add onClick={() => setCreating(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>
      </div>
    </div>

    <div {...phoneListFlat} className="hidden space-y-3 phone-list:block" data-density="compact">
      <div {...phoneListSlot("lead")} className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("phoneSearch")} className="min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" /></div>
      {menu && <div {...phoneListSlot("chips")}><ChipRow label={t("showList")} labelHidden className="mx-0 px-0" chips={[
        { id: "all", label: t("chipAll"), active: !recent, onSelect: () => setRecent(false) },
        { id: "recent", label: t("chipRecent"), active: recent, onSelect: () => setRecent(true) },
      ]} /></div>}
    </div>

    <div className="hidden phone-list:block" data-gifts-phone="">
      {state === "error" ? failed : state === "loading" ? <div className="flex justify-center py-8"><Spinner label={t("loading")} /></div>
        : shown.length ? <div className="space-y-3"><LedgerPhoneRows entries={shown} title={title} caption={destination} label={t("listLabel")} onOpen={setOpen} />{loadMore}</div> : phoneList && empty}
    </div>

    <div className="space-y-3 phone-list:hidden">
      {/* What came in, a line for each currency: they are never added together. */}
      <div className="grid gap-3 sm:grid-cols-3" data-gift-totals="">{([["thisMonth", totals.thisMonth], ["thisYear", totals.thisYear], ["everyMonth", totals.everyMonth]] as const).map(([key, amounts]) => <Card key={key} className="gap-1 p-4">
        <span className="text-sm text-muted-foreground">{t(`totals.${key}`)}</span>
        {amounts.length ? amounts.map((item) => <span key={item.currency} className="text-2xl font-bold tabular-nums">{formatCents(item.cents, item.currency, locale)}</span>) : <span className="text-2xl font-bold">{t("totals.none")}</span>}
      </Card>)}</div>
      <div data-tool-views=""><ChipRow label={t("showList")} labelHidden className="mx-0 px-0" chips={[
        { id: "all", label: t("chipAll"), active: !recent && !month, onSelect: () => { setRecent(false); setMonth(false); } },
        { id: "month", label: t("chipMonth"), active: month, onSelect: () => setMonth((value) => !value) },
        { id: "recent", label: t("chipRecent"), active: recent, onSelect: () => setRecent((value) => !value) },
        { id: "recurring", label: t("chipRecurring"), active: false, href: `/workspaces/${tenantId}/giving/recurring` },
      ]} /></div>
      <DataTable label={t("listLabel")} columns={columns} rows={tableRows} state={state} error={failed} loadingLabel={t("loading")}
        toolbar={{ search: <InputGroup className="w-full max-lg:min-h-11"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="max-lg:min-h-11" /></InputGroup> }}
        empty={!phoneList && empty} pagination={loadMore ?? undefined} />
    </div>

    <LedgerEntrySheet entry={open} title={title} campaignName={campaignName} onClose={() => setOpen(null)}
      gift={{ state: stateBadge, menu: menuItems, buttons }} />
    {creating && <QuickGift tenantId={tenantId} onSaved={reload} onClose={() => setCreating(false)} />}
    {correcting && <CorrectGiftDialog key={correcting.id} endpoint={giving} entryId={correcting.id} path={`${giving}/gifts/${correcting.id}/corrections`} currency={correcting.currency}
      open onOpenChange={(value) => { if (!value) setCorrecting(null); }} onSaved={() => { setCorrecting(null); reload(); }} />}
    <ConfirmDialog open={refunding !== null} onOpenChange={(value) => { if (!value) setRefunding(null); }} title={t("refundTitle")} description={t("refundDescription")}
      confirmLabel={t("refund")} cancelLabel={t("cancel")} busyLabel={t("refunding")} failedLabel={t("refundFailed")}
      onConfirm={async () => {
        if (!refunding) return;
        const result = await request(`${giving}/gifts/${refunding.id}/corrections`, { method: "POST", headers: { "Idempotency-Key": `refund.${refunding.id}` }, body: { reason: "refunded", confirmed: true } });
        if (!result.ok) return result.error;
        setRefunding(null); reload();
      }} />
  </PhoneListHead>;
}

