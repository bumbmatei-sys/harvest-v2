/** Derived from Shadcn UI Kit item tables15 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6). Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { usePhoneList } from "@/hooks/use-phone-list";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { CalendarDays, ChevronRight, Clock } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import type { FollowUpCaseState, FollowUpNextAction } from "@/lib/follow-up-cases";
import { caseReference, followUpTone, queueHref, type QueueTab } from "@/lib/follow-up-ui";

export type QueueRow = { id: string; state: FollowUpCaseState; contactId: string; assigneeId: string | null; stateChangedAt: string; name?: string; dueOn?: string | null; nextAction?: FollowUpNextAction | null };

const link = "inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline lg:min-h-0";

/**
 * The follow-up queue: a state filter, one row per case (cards on phones) and cursor paging. Everything shown is an id, a state or a
 * timestamp the case API returned; the person is reached through the CRM link, which enforces its own permissions. No totals: the server
 * returns none, so the tabs carry no counts. Which cases appear is decided by the database policy, never by this component.
 */
export function FollowUpQueue({ tenantId, rows, tabs, state, campaign, nextCursor, hasCursor, currentUserId, members, manage }: {
  tenantId: string; rows: QueueRow[]; tabs: QueueTab[]; state: QueueTab; campaign?: string; nextCursor: string | null; hasCursor: boolean;
  currentUserId: string; members: { id: string; name: string }[]; manage: boolean;
}) {
  const t = useTranslations("FollowUp"), ministry = useTranslations("ConnectMinistry");
  const format = useFormatter();
  const base = `/workspaces/${tenantId}/connect/follow-up`;
  const names = new Map(members.map((member) => [member.id, member.name]));
  const assignee = (id: string | null) => id === null ? t("unassigned") : id === currentUserId ? t("you") : names.get(id) ?? t("anotherMember");
  // "Call, Dec 28": a plain day, so it is printed as that day wherever the reader is.
  const planned = (row: QueueRow) => [row.nextAction ? t(`plan.actions.${row.nextAction}`) : "", row.dueOn ? format.dateTime(new Date(`${row.dueOn}T12:00:00Z`), { month: "short", day: "numeric", timeZone: "UTC" }) : ""].filter(Boolean).join(", ");
  // The person's name with the case code small under it; only the code for someone who may not open the contact.
  const titled = (row: QueueRow) => { const code = t("caseNumber", { reference: caseReference(row.id) });
    return row.name ? <><span className="block truncate">{row.name}</span><span className="block truncate text-xs font-normal text-muted-foreground">{code}</span></> : <span className="block truncate">{code}</span>; };
  const label = (row: QueueRow) => [row.name, t("caseNumber", { reference: caseReference(row.id) })].filter(Boolean).join(", ");
  const columns: DataTableColumn[] = [
    { id: "case", header: t("columns.case"), card: "title" },
    { id: "state", header: t("columns.state") },
    { id: "contact", header: t("columns.contact"), showFrom: "@md" },
    { id: "assignee", header: t("columns.assignee"), showFrom: "@lg" },
    { id: "next", header: t("plan.title"), showFrom: "@lg" },
    { id: "updated", header: t("columns.updated"), showFrom: "@lg" },
  ];
  const tableRows: DataTableRow[] = rows.map((row) => ({ id: row.id, label: label(row), cells: {
    case: <Link className={link} href={`${base}/${row.id}`}><span className="min-w-0">{titled(row)}</span></Link>,
    state: <StatusBadge tone={followUpTone(row.state)} label={t(`states.${row.state}`)} dot />,
    contact: <Link className={link} href={`/workspaces/${tenantId}/crm/people/${row.contactId}`}>{t("openContact")}</Link>,
    assignee: assignee(row.assigneeId),
    next: planned(row) || "—",
    updated: <time dateTime={row.stateChangedAt}>{format.dateTime(new Date(row.stateChangedAt), "date")}</time>,
  } }));
  const filtered = state !== "all" || campaign !== undefined;
  const phoneList = usePhoneList();
  const empty = <EmptyState icon={Clock} title={filtered ? t("emptyFiltered") : manage ? t("emptyManage") : t("emptyMember")}
    description={filtered ? undefined : manage ? t("emptyManageHelp") : undefined}
    action={filtered ? <Button asChild variant="outline" size="responsive"><Link href={base}>{t("showAll")}</Link></Button> : undefined} />;
  const pagination = nextCursor || hasCursor ? <nav aria-label={t("pages")} className="flex flex-wrap items-center justify-between gap-2">
    {hasCursor ? <Button asChild variant="outline" size="responsive"><Link href={queueHref(base, { state, campaign })}>{t("firstPage")}</Link></Button> : <span />}
    {nextCursor ? <Button asChild variant="outline" size="responsive"><Link href={queueHref(base, { state, campaign, cursor: nextCursor })}>{t("nextPage")}</Link></Button> : null}
  </nav> : undefined;
  // Phone list (prototype "Follow-up", todo-app6 rows as in crm/tasks/task-rows.tsx): the state chips and the count line in PhoneListHead, then one row per
  // case with its state and owner and the date. No completion checkbox: a case closes through its own reviewed state moves on the case page.
  const chips = tabs.map((value) => ({ id: value, label: t(value === "all" ? "tabs.all" : `states.${value}`), active: state === value, href: queueHref(base, { state: value, campaign }) }));
  const phone = <div {...phoneListFlat} data-density="compact" className="hidden space-y-3 phone-list:block">
    {/* No search on this list: the state chips take its place, so the header's button shares their row. */}
    <div {...phoneListSlot("lead")} className="min-w-0"><ChipRow label={t("filterByState")} labelHidden className="mx-0 px-0" chips={chips} /></div>
    <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground">{nextCursor ? ministry("followUpCountMore", { count: rows.length }) : ministry("followUpCount", { count: rows.length })}</p>
    {rows.length ? <ul aria-label={t("queueLabel")} className="divide-y" data-phone-rows data-follow-up-rows="">{rows.map((row) => <li key={row.id}>
      {/* The link is named by the case number alone (as on desktop); the owner, date and state are its description. */}
      <Link href={`${base}/${row.id}`} aria-label={label(row)} aria-describedby={`case-${row.id}-owner case-${row.id}-date case-${row.id}-state`} className="flex min-h-16 items-center gap-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 flex-1 space-y-0.5"><span className="block text-sm font-medium">{titled(row)}</span>
          <span id={`case-${row.id}-owner`} className="block truncate text-xs text-muted-foreground">{[assignee(row.assigneeId), planned(row)].filter(Boolean).join(" · ")}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays aria-hidden="true" className="size-3.5" /><time id={`case-${row.id}-date`} dateTime={row.stateChangedAt}>{format.dateTime(new Date(row.stateChangedAt), "date")}</time></span></span>
        <span id={`case-${row.id}-state`} className="contents"><StatusBadge tone={followUpTone(row.state)} label={t(`states.${row.state}`)} dot /></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </Link></li>)}</ul> : phoneList && empty}
    {pagination}
  </div>;
  const table = <DataTable label={t("queueLabel")} columns={columns} rows={tableRows} empty={!phoneList && empty} pagination={pagination}
    toolbar={{ filters: <ChipRow label={t("filterByState")} labelHidden className="mx-0 px-0" chips={chips} /> }} />;
  return <div {...phoneListFlat} className="space-y-3">
    {campaign && <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-muted-foreground">{t("campaignFilter")}</span>
      <Button asChild variant="outline" size="responsive"><Link href={queueHref(base, { state })}>{t("allCampaigns")}</Link></Button></div>}
    {phone}
    <div className="phone-list:hidden">{table}</div>
  </div>;
}
