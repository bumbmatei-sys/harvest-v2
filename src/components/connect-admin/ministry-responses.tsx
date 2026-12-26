/** Harvest-owned composition of approved kit-derived parts (M4b, approved 10 Dec 2026): response rows in the list-block16 layout (avatar, title, caption, status), StatusBadge (badge1), PhoneListHead (tables12 search, product-list5 ChipRow), the shared DataTable on desktop, and the response detail as a full-screen phone sheet (dashboard-modal19 through phoneFormDialog) with a profile-block2 header and list-block4 rows. No new kit code. Notes: docs/ui-sources.md. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useMoment } from "@/components/reader-zone";
import { ChevronRight, ClipboardList, Lock, Search, UserRound } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useRequest } from "@/hooks/use-request";
import { responseChips, responseTone, type ResponseChip } from "@/lib/connect-ministry-ui";
import { phoneFormDialog } from "@/lib/phone-form";

export type MinistryResponseRow = { id: string; campaignId: string; campaignName: string | null; linkId: string; linkLabel: string | null; formVersionId: string;
  formName: string | null; formVersion: number | null; status: "pending" | "associated"; submittedAt: string; expiresAt: string | null; activePurposes: string[] };

/**
 * Response metadata across every campaign (owners and admins; each page the server returns is audited with a count). There is no name, contact
 * method or answer here: the server never returns them, so the rows name the form and the campaign. The detail opens full screen on a phone.
 */
export function MinistryResponses({ tenantId, chip, initial, nextCursor }: { tenantId: string; chip: ResponseChip; initial: MinistryResponseRow[]; nextCursor: string | null }) {
  const t = useTranslations("ConnectMinistry"), format = useFormatter(), moment = useMoment(), request = useRequest();
  const [rows, setRows] = useState(initial), [cursor, setCursor] = useState(nextCursor), [loading, setLoading] = useState(false), [error, setError] = useState("");
  const [query, setQuery] = useRemembered<string>("search", ""), [open, setOpen] = useState<MinistryResponseRow | null>(null);
  const base = `/workspaces/${tenantId}/connect/responses`;
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? rows.filter((row) => `${row.formName ?? ""} ${row.campaignName ?? ""} ${row.linkLabel ?? ""}`.toLowerCase().includes(needle)) : rows;
  }, [rows, query]);

  async function loadMore() {
    if (!cursor) return;
    setLoading(true); setError("");
    const params = new URLSearchParams({ cursor });
    if (chip !== "all") params.set("status", chip);
    const result = await request<{ items: MinistryResponseRow[]; nextCursor: string | null }>(`/api/workspaces/${tenantId}/connect/responses?${params}`, { method: "GET" });
    setLoading(false);
    if (!result.ok) { setError(result.error); return; }
    setRows((current) => [...current, ...result.data.items]); setCursor(result.data.nextCursor);
  }

  const form = (row: MinistryResponseRow) => row.formName ?? t("responseForm");
  const date = (value: string) => moment(new Date(value), { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const status = (row: MinistryResponseRow) => <StatusBadge tone={responseTone(row.status)} label={t(`responseStatuses.${row.status}`)} dot />;
  const purpose = (value: string) => t.has(`purposeNames.${value}`) ? t(`purposeNames.${value}` as "purposeNames.newsletter") : value;
  const chips = responseChips.map((value) => ({ id: value, label: t(`responseChips.${value}`), active: chip === value, href: value === "all" ? base : `${base}?status=${value}` }));
  const count = query.trim() ? t("responseCount", { count: shown.length }) : cursor ? t("responseCountMore", { count: rows.length }) : t("responseCount", { count: rows.length });
  const searchBox = (phone: boolean) => <div className="relative" {...(phone ? phoneListSlot("lead") : {})}>
    <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
    <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("searchResponses")} placeholder={t("searchResponses")}
      className={phone ? "min-h-11 rounded-[12px] border-border bg-card ps-9 dark:bg-card" : "min-h-11 ps-9 lg:min-h-9"} /></div>;
  const more = cursor ? <div className="flex justify-center"><Button type="button" variant="outline" className="min-h-11" disabled={loading} onClick={() => void loadMore()}>
    {loading && <Spinner decorative size="sm" />}{t("loadMore")}</Button></div> : undefined;
  const phoneList = usePhoneList();
  const empty = rows.length === 0 && chip === "all" // Answers arrive through a QR code or link, so the empty screen leads there.
    ? <EmptyState icon={ClipboardList} title={t("emptyResponses")} size="compact" action={<Button asChild className="min-h-11" data-button=""><Link href={`/workspaces/${tenantId}/connect/links`}>{t("linksTitle")}</Link></Button>} /> : <EmptyState icon={Search} title={t("noResponseMatches")} size="compact" />;
  const avatar = (size: string) => <Avatar className={size}><AvatarFallback><UserRound aria-hidden="true" className="size-1/2" /></AvatarFallback></Avatar>;

  const columns: DataTableColumn[] = [
    { id: "form", header: t("columns.form"), card: "title" },
    { id: "status", header: t("columns.status") },
    { id: "campaign", header: t("columns.campaign"), showFrom: "@md" },
    { id: "submitted", header: t("columns.submitted"), showFrom: "@lg" },
  ];
  const tableRows: DataTableRow[] = shown.map((row) => ({ id: row.id, label: form(row), cells: {
    form: <button type="button" className="text-start font-medium underline-offset-4 hover:underline" onClick={() => setOpen(row)} aria-label={t("openResponse", { date: date(row.submittedAt) })}>{form(row)}</button>,
    status: status(row), campaign: row.campaignName ?? "",
    submitted: <time dateTime={row.submittedAt}>{date(row.submittedAt)}</time>,
  } }));

  const detail: [string, React.ReactNode][] = open ? [
    [t("form"), form(open)],
    [t("formVersion"), open.formVersion ?? ""],
    [t("campaign"), open.campaignName ?? ""],
    [t("link"), open.linkLabel ?? t("untitled")],
    [t("purposes"), open.activePurposes.length ? open.activePurposes.map(purpose).join(", ") : t("noPurposes")],
    [t("keepsUntil"), open.expiresAt ? format.dateTime(new Date(open.expiresAt), { dateStyle: "medium" }) : t("never")],
  ] : [];

  return <div {...phoneListFlat} className="min-w-0 space-y-4">
    {error && <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert>}
    <div {...phoneListFlat} data-density="compact" className="hidden space-y-3 phone-list:block">
      {searchBox(true)}
      <div {...phoneListSlot("chips")}><ChipRow label={t("responseStatusLabel")} labelHidden className="mx-0 px-0" chips={chips} /></div>
      <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground">{count}</p>
      {shown.length ? <ul aria-label={t("responsesLabel")} data-phone-rows data-connect-responses="">{shown.map((row) => <li key={row.id} className="border-b last:border-b-0">
        <button type="button" onClick={() => setOpen(row)} className="flex min-h-16 w-full items-center gap-3 py-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring" data-response-row={row.id}>
          {avatar("size-10")}
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{form(row)}</span>
            <span className="block truncate text-xs text-muted-foreground">{t("responseCaption", { form: row.campaignName ?? "", date: date(row.submittedAt) })}</span></span>
          {status(row)}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </button></li>)}</ul> : phoneList && empty}
      {more}
    </div>
    <div className="phone-list:hidden">
      <DataTable label={t("responsesLabel")} columns={columns} rows={tableRows} empty={!phoneList && empty} pagination={more}
        toolbar={{ search: searchBox(false), filters: <ChipRow label={t("responseStatusLabel")} labelHidden className="mx-0 px-0" chips={chips} /> }} />
    </div>
    <Dialog open={open !== null} onOpenChange={(value) => { if (!value) setOpen(null); }}>
      <DialogContent data-phone-form="" className={`max-h-[90dvh] overflow-y-auto rounded-xl sm:max-w-[480px] ${phoneFormDialog}`} data-response-detail="">
        {open && <>
          <DialogHeader className="items-center text-center">
            {avatar("size-16")}
            <DialogTitle>{t("responseTitle")}</DialogTitle>
            <DialogDescription><time dateTime={open.submittedAt}>{moment(new Date(open.submittedAt), { dateStyle: "medium", timeStyle: "short" })}</time></DialogDescription>
            {status(open)}
          </DialogHeader>
          <dl className="divide-y rounded-2xl border bg-card px-4 shadow-soft">
            {detail.map(([label, value]) => <div key={label} className="flex min-h-11 flex-col justify-center gap-0.5 py-2"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm">{value}</dd></div>)}
          </dl>
          <p className="flex items-start gap-2 text-xs text-muted-foreground"><Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />{t("privateNote")}</p>
          <Button asChild variant="outline" className="min-h-11 w-full"><Link href={`/workspaces/${tenantId}/campaigns/${open.campaignId}/connect`}>{t("openCampaign")}</Link></Button>
        </>}
      </DialogContent>
    </Dialog>
  </div>;
}
