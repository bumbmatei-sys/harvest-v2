/** Harvest-owned composition of approved kit-derived parts (M4b, approved 10 Dec 2026): rows in the list-block29 layout (the `Item` parts as in ways-to-give-manager.tsx), StatusBadge (badge1), PhoneListHead (tables12 search, product-list5 ChipRow, button-group15 round button) and the shared DataTable on desktop. No new kit code. Notes: docs/ui-sources.md. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight, QrCode, Search } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import { effectiveStatus, shortLinkDisplay, type LinkStatus } from "@/lib/connect-links";
import { linkChips, linkTone, type LinkChip } from "@/lib/connect-ministry-ui";

export type MinistryLinkRow = { id: string; campaignId: string; campaignName: string; label: string | null; publicTitle: string | null; status: LinkStatus;
  shortCode: string; expiresAt: string | null; createdAt: string; formName: string | null; formVersion: number | null };

/**
 * Every QR code and link in the ministry. Phones (prototype "QR & links"): the search, the status chips and the count line in PhoneListHead, then
 * one row per link that opens its full-screen detail. Desktop: the shared DataTable. The status chips are links (the server filters and counts);
 * the search narrows the rows already loaded. Viewers read the list; only organizers open a link (its detail is the organizer read).
 */
export function MinistryLinks({ tenantId, origin, chip, initial, total, nextCursor, canOpen, create }: {
  tenantId: string; origin: string; chip: LinkChip; initial: MinistryLinkRow[]; total: number; nextCursor: string | null; canOpen: boolean; create?: React.ReactNode;
}) {
  const t = useTranslations("ConnectMinistry"), links = useTranslations("ConnectLinks"), format = useFormatter(), request = useRequest();
  const [rows, setRows] = useState(initial), [cursor, setCursor] = useState(nextCursor), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [query, setQuery] = useRemembered<string>("search", "");
  // A link made from this page arrives with the page read again: show the new list, not the one it opened with.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) { setSeen(initial); setRows(initial); setCursor(nextCursor); }
  const base = `/workspaces/${tenantId}/connect/links`;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? rows.filter((row) => `${row.label ?? ""} ${row.publicTitle ?? ""} ${row.campaignName} ${row.shortCode}`.toLowerCase().includes(needle)) : rows;
  }, [rows, query]);

  async function loadMore() {
    if (!cursor) return;
    setLoading(true); setError("");
    const params = new URLSearchParams({ cursor });
    if (chip !== "all") params.set("status", chip);
    const result = await request<{ items: MinistryLinkRow[]; nextCursor: string | null }>(`/api/workspaces/${tenantId}/connect/links?${params}`, { method: "GET" });
    setLoading(false);
    if (!result.ok) { setError(result.error); return; }
    setRows((current) => [...current, ...result.data.items]); setCursor(result.data.nextCursor);
  }

  const name = (row: MinistryLinkRow) => row.label ?? row.publicTitle ?? t("untitled");
  const status = (row: MinistryLinkRow) => { const value = effectiveStatus(row.status, row.expiresAt); return <StatusBadge tone={linkTone(value)} label={links(`statuses.${value}`)} dot />; };
  const href = (row: MinistryLinkRow) => `${base}/${row.id}`;
  const chips = linkChips.map((value) => ({ id: value, label: t(`chips.${value}`), active: chip === value, href: value === "all" ? base : `${base}?status=${value}` }));
  const searchBox = (phone: boolean) => <div className="relative" {...(phone ? phoneListSlot("lead") : {})}>
    <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
    <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("searchLinks")} placeholder={t("searchLinks")}
      className={phone ? "min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" : "min-h-11 ps-9 lg:min-h-9"} /></div>;
  const more = cursor ? <div className="flex justify-center"><Button type="button" variant="outline" className="min-h-11" disabled={loading} onClick={() => void loadMore()}>
    {loading && <Spinner decorative size="sm" />}{t("loadMore")}</Button></div> : undefined;
  const phoneList = usePhoneList();
  const empty = rows.length === 0 && chip === "all"
    ? <EmptyState icon={QrCode} title={t("emptyLinks")} action={create} size="compact" />
    : <EmptyState icon={Search} title={t("noLinkMatches")} size="compact" />;

  const columns: DataTableColumn[] = [
    { id: "name", header: t("columns.name"), card: "title" },
    { id: "status", header: t("columns.status") },
    { id: "campaign", header: t("columns.campaign"), showFrom: "@md" },
    { id: "address", header: t("columns.address"), showFrom: "@lg" },
    { id: "created", header: t("columns.created"), showFrom: "@3xl" },
  ];
  const tableRows: DataTableRow[] = shown.map((row) => ({ id: row.id, label: name(row), cells: {
    name: canOpen ? <Link href={href(row)} className="font-medium underline-offset-4 hover:underline">{name(row)}</Link> : <span className="font-medium">{name(row)}</span>,
    status: status(row),
    campaign: <Link href={`/workspaces/${tenantId}/campaigns/${row.campaignId}/connect`} className="underline-offset-4 hover:underline">{row.campaignName}</Link>,
    address: <span className="font-mono text-xs" dir="ltr">{shortLinkDisplay(origin, row.shortCode)}</span>,
    created: format.dateTime(new Date(row.createdAt), { dateStyle: "medium" }),
  } }));

  return <div {...phoneListFlat} className="min-w-0 space-y-4">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div {...phoneListFlat} data-density="compact" className="hidden space-y-3 phone-list:block">
      {searchBox(true)}
      <div {...phoneListSlot("chips")}><ChipRow label={t("statusLabel")} labelHidden className="mx-0 px-0" chips={chips} /></div>
      <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground">{t("linkCount", { count: query.trim() ? shown.length : total })}</p>
      {shown.length ? <ItemGroup className="gap-3" aria-label={t("linksLabel")} data-connect-links="">
        {shown.map((row) => {
          const body = <>
            <ItemMedia className="size-10 self-start rounded-[10px] border bg-muted"><QrCode aria-hidden="true" className="size-5" /></ItemMedia>
            <ItemContent className="min-w-0 gap-1">
              <ItemTitle className="w-full min-w-0 flex-nowrap justify-between gap-2"><span className="min-w-0 truncate">{name(row)}</span><span className="shrink-0">{status(row)}</span></ItemTitle>
              <ItemDescription className="line-clamp-none flex min-w-0 text-xs" dir="ltr"><span className="truncate">{shortLinkDisplay(origin, row.shortCode).slice(0, -10)}</span><span className="shrink-0">{shortLinkDisplay(origin, row.shortCode).slice(-10)}</span></ItemDescription>
              <ItemDescription className="truncate text-xs" dir="auto">{row.campaignName}</ItemDescription>
            </ItemContent>
            {canOpen && <ItemActions><ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" /></ItemActions>}
          </>;
          return <div key={row.id} role="listitem" data-link-row={row.id}>{canOpen
            ? <Item asChild variant="outline" className="min-h-16 rounded-2xl bg-card shadow-soft"><Link href={href(row)}>{body}</Link></Item>
            : <Item variant="outline" className="min-h-16 rounded-2xl bg-card shadow-soft">{body}</Item>}</div>;
        })}
      </ItemGroup> : phoneList && empty}
      {more}
    </div>
    <div className="phone-list:hidden">
      <DataTable label={t("linksLabel")} columns={columns} rows={tableRows} empty={!phoneList && empty} pagination={more}
        toolbar={{ search: searchBox(false), filters: <ChipRow label={t("statusLabel")} labelHidden className="mx-0 px-0" chips={chips} />, actions: create }} />
    </div>
  </div>;
}
