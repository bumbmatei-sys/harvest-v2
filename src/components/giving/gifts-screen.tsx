/** Harvest-owned composition, no kit code of its own: the header and phone rows follow the ledger screen (tables16 layout and list-block7 rows, approved 2026-12-05), the detail is the shared LedgerEntrySheet (list-block4 rows) and the forms are form-layout8's dialogs (approved 2026-11-27). Notes: docs/ui-sources.md. */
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
import { ArrowUpDown, Download, Eye, FileText, MoreHorizontal, PencilLine, PiggyBank, Plus, Search, TriangleAlert, Undo2, User, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { useRequest } from "@/hooks/use-request";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { shortCents } from "@/lib/fundraising";
import { dayDate, ledgerQuery, signedCents, type LedgerEntry, type LedgerPage } from "@/lib/ministry-ledger";
import { InitialsCircle } from "@/components/initials-circle";
import { line, rowClass } from "./giving-people-parts";
import { EmptyState } from "@/components/empty-state";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { CorrectGiftDialog } from "@/components/fundraising/giving-dialogs";
import { QuickGift } from "@/components/quick-create/quick-gift";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { LedgerPhoneRows } from "./ledger-phone-rows";
import { LedgerEntrySheet } from "./ledger-entry-sheet";
import { useOnNewServerData } from "@/hooks/use-server-rows";
import { downloadOnClick, startDownload } from "@/lib/download";

type State = "recorded" | "reversed";
type GiftTotals = { thisMonth: { currency: string; cents: string }[]; thisYear: { currency: string; cents: string }[]; everyMonth: { currency: string; cents: string }[]; monthStart: string; monthEnd: string; currency: string };

/**
 * Giving > Gifts: every gift and gift correction (the ledger's income rows, newest first, 50 at a time), with Record gift for a general gift (no
 * fundraising page). A general gift that still counts has Receipt, Correct and Refund; a fundraising campaign's gift has Receipt and a link to its
 * campaign, where it is corrected. Corrections are read-only. Computer: totals, then search and chips over one card of rows (missing screens `money`); phone: PhoneListHead with
 * the search and the round add button, the count, then the rows by day; a row opens the entry full screen.
 */
export function GiftsScreen({ tenantId, initial, campaigns, fundraising, totals, canSeeGivers }: {
  canSeeGivers: boolean; tenantId: string; initial: LedgerPage; campaigns: { id: string; name: string; /** Named on its rows, never offered. */ archived?: boolean }[]; fundraising: { id: string; title: string }[]; /** Above the list on a computer. */ totals: GiftTotals;
}) {
  const t = useTranslations("ManualGiving"), l = useTranslations("Ledger");
  const format = useFormatter(), locale = useLocale(), request = useRequest(), router = useRouter();
  const ledger = `/api/workspaces/${tenantId}/giving/ledger`, giving = `/api/workspaces/${tenantId}/giving`;
  const [page, setPage] = useState(initial), [state, setState] = useState<"ready" | "loading" | "error">("ready"), [more, setMore] = useState(false);
  const [recent, setRecent] = useState(false), unified = useUnifiedPhone(), menu = useUnifiedMenu();
  const [query, setQuery] = useRemembered<string>("search", ""), [open, setOpen] = useState<LedgerEntry | null>(null);
  const [creating, setCreating] = useState(false), [correcting, setCorrecting] = useState<LedgerEntry | null>(null), [refunding, setRefunding] = useState<LedgerEntry | null>(null);
  const seq = useRef(0), search = useRef(""), byRecorded = useRef(false), from = useRef<string | undefined>(undefined), to = useRef<string | undefined>(undefined);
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
  // A refund is named as one, with the giver; "Gift correction" stays for corrections.
  const title = useCallback((entry: LedgerEntry) => {
    const giver = entry.donorName === undefined ? null : entry.donorName ?? t("anonymous");
    if (entry.reason === "refunded") return giver === null ? l("kinds.refund") : l("refundOf", { name: giver });
    return entry.kind === "gift" && giver !== null ? giver : l(`kinds.${entry.kind as "gift"}`);
  }, [l, t]);
  const general = (entry: LedgerEntry) => entry.kind === "gift" && entry.fundraisingId === null && states.get(entry.id) === "recorded";
  const receiptHref = (entry: LedgerEntry) => `/workspaces/${tenantId}/giving/gifts/${entry.id}/receipt`;
  const fundraisingHref = (entry: LedgerEntry) => `/workspaces/${tenantId}/giving/fundraising/${entry.fundraisingId}`;

  const load = useCallback(async (offset = 0, quiet = false) => {
    const mine = ++seq.current;
    if (offset) setMore(true); else if (!quiet) setState("loading");
    const result = await request<LedgerPage>(`${ledger}${ledgerQuery({ type: "income", from: from.current, to: to.current }, { offset }, search.current, byRecorded.current ? "recorded" : undefined)}`, { method: "GET" });
    if (mine !== seq.current) return;
    setMore(false);
    if (!result.ok) { setState("error"); return; }
    setState("ready");
    setPage((current) => offset ? { ...result.data, entries: [...current.entries, ...result.data.entries] } : result.data);
  }, [ledger, request]);
  const reload = () => { setOpen(null); router.refresh(); };
  // Read again after a save (here or from Create): ask for this search and these dates once more, without blanking the list.
  useOnNewServerData(initial, () => void load(0, true));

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
    to.current = month ? totals.monthEnd : undefined;
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [month, totals.monthStart, totals.monthEnd, load]);
  const shown = page.entries;
  const count = page.count;
  const stateBadge = (entry: LedgerEntry) => {
    if (entry.kind !== "gift") return { tone: "neutral" as const, label: l(entry.reason === "refunded" ? "kinds.refund" : "kinds.reversal") };
    return states.get(entry.id) === "reversed" ? { tone: "warning" as const, label: t("states.reversed") } : { tone: "success" as const, label: t("states.recorded") };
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

  // The computer's rows (missing screens `money`): the giver, the fund under the name, the date in words, the method, the amount, then •••.
  const thisYear = new Date().getUTCFullYear();
  const inWords = (value: Date) => format.dateTime(printableDay(value), { timeZone: "UTC", month: "long", day: "numeric", ...(value.getFullYear() === thisYear ? {} : { year: "numeric" as const }) });
  const rows = <Card className="@container gap-0 overflow-hidden p-0"><ul aria-label={t("listLabel")}>{shown.map((entry) => {
    const voided = states.get(entry.id) === "reversed", name = title(entry), when = dayDate(entry.date);
    return <li key={entry.id} className={cn(line, "flex items-center")}>
      <button type="button" className={cn(rowClass, "flex-1 hover:bg-accent/40")} onClick={() => setOpen(entry)}>
        <InitialsCircle name={name}>{entry.kind !== "gift" ? <Undo2 aria-hidden="true" className="size-4" /> : entry.donorName === null ? <User aria-hidden="true" className="size-4" /> : undefined}</InitialsCircle>
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{name}</span><span className="block truncate text-sm text-muted-foreground">{destination(entry)}</span></span>
        <span className="hidden w-36 shrink-0 text-sm text-muted-foreground @xl:block">{inWords(when)}</span>
        <span className="hidden w-32 shrink-0 truncate text-sm text-muted-foreground @2xl:block">{entry.method}</span>
        <span className="w-24 shrink-0 text-end"><span className={cn("block text-[15px] font-semibold tabular-nums", voided && "text-muted-foreground")}>{shortCents(signedCents(entry), entry.currency, locale)}</span>
          {voided && <span className="block text-xs text-muted-foreground">{t("voided")}</span>}</span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="me-2 size-11 shrink-0" aria-label={t("actionsFor", { name: `${name} ${format.dateTime(printableDay(when), { timeZone: "UTC", dateStyle: "medium" })}` })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setOpen(entry)}><Eye aria-hidden="true" />{t("view")}</DropdownMenuItem>
          {menuItems(entry)}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>;
  })}</ul></Card>;

  // Files for the books: the list as it is searched now, and one row per donor for a year.
  const year = new Date().getUTCFullYear();
  // The file follows the screen: its search, and the phone's Recent order.
  const asShown = new URLSearchParams({ ...(needle ? { q: needle } : {}), ...(unified && recent ? { sort: "recent" } : {}) }).toString();
  const exports = [{ id: "gifts", label: t("export.gifts"), href: `${giving}/gifts/export${asShown ? `?${asShown}` : ""}` },
    ...[year, year - 1, year - 2].map((value) => ({ id: `year-${value}`, label: t("export.year", { year: String(value) }), href: `${giving}/donor-year-export?year=${value}` }))];
  const exportMenu = <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="outline" size="icon" data-round="" className="size-11 rounded-full bg-card" aria-label={t("export.action")} data-gifts-export=""><Download aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-56">
      {exports.map((item) => <DropdownMenuItem key={item.id} asChild><a href={item.href} download onClick={downloadOnClick}><Download aria-hidden="true" />{item.label}</a></DropdownMenuItem>)}
    </DropdownMenuContent>
  </DropdownMenu>;
  const addButton = <Button data-round="" className="min-h-11 rounded-full px-5" onClick={() => setCreating(true)}><Plus aria-hidden="true" />{t("recordGift")}</Button>;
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
        <div className="hidden lg:contents">
          {canSeeGivers && <Button asChild variant="ghost" data-round="" className="min-h-11 rounded-full" data-gifts-givers=""><Link href={`/workspaces/${tenantId}/giving/donors`} prefetch={false}><Users aria-hidden="true" />{t("givers")}</Link></Button>}
          {exportMenu}{addButton}</div>
        <PhoneMoreSheet title={t("title")} className="[[data-unified-phone]_&]:lg:hidden" actions={exports.map((item) => ({ id: item.id, label: item.label, icon: Download, onSelect: () => void startDownload(item.href) }))} />
        {/* With the earlier phone menus there is no ••• sheet: the same files from a round button. */}
        <DropdownMenu><DropdownMenuTrigger asChild><PhoneRoundButton label={t("export.action")} className="lg:hidden [[data-unified-phone]_&]:hidden"><Download aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            {exports.map((item) => <DropdownMenuItem key={item.id} asChild className="min-h-11"><a href={item.href} download onClick={downloadOnClick}><Download aria-hidden="true" />{item.label}</a></DropdownMenuItem>)}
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
        {(amounts.length ? amounts : [{ currency: totals.currency, cents: "0" }]).map((item) => <span key={item.currency} className="text-2xl font-bold tabular-nums">{shortCents(item.cents, item.currency, locale)}</span>)}
      </Card>)}</div>
      <div className="flex flex-wrap items-center gap-2" data-tool-views="">
        <InputGroup className="w-full max-lg:min-h-11 sm:w-64 lg:min-h-11 lg:rounded-full lg:bg-card"><InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("search")} placeholder={t("search")} className="max-lg:min-h-11" /></InputGroup>
        <ChipRow label={t("showList")} labelHidden className="mx-0 min-w-0 px-0" chips={[
          { id: "all", label: t("chipAll"), active: !month, onSelect: () => setMonth(false) },
          { id: "month", label: t("chipMonth"), active: month, onSelect: () => setMonth(true) },
          { id: "recurring", label: t("chipRecurring"), active: false, href: `/workspaces/${tenantId}/giving/recurring` },
        ]} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" data-round="" className="ms-auto size-11 rounded-full" aria-label={t("sort")}><ArrowUpDown aria-hidden="true" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuRadioGroup value={recent ? "added" : "date"} onValueChange={(value) => setRecent(value === "added")}>
              <DropdownMenuRadioItem value="date">{t("sortDate")}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="added">{t("sortAdded")}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {state === "error" ? failed : state === "loading" ? <div className="flex justify-center py-8"><Spinner label={t("loading")} /></div>
        : shown.length ? <div className="space-y-3">{rows}{loadMore}</div> : !phoneList && empty}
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

