/** Derived from Shadcn UI Kit item tables12 (premium), registry retrieved 2026-12-10, approved 2026-11-27 (Giving screens; reused for manual giving 2026-12-10). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import {
  CalendarClock,
  CalendarX,
  HandCoins,
  Coins,
  SkipForward,
  Heart,
  ListFilter,
  MoreHorizontal,
  Plus,
  Search,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { useRequest } from "@/hooks/use-request";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { ChipRow } from "@/components/discover/discover-chips";
import { AppTile } from "@/components/phone-nav/app-dock";
import { recordDetail, recordRow, recordTile, recordTitle } from "@/components/phone-nav/record-row";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { GeneralGiftDialog, RecurrenceDialog, RecurrenceEndDialog, RecurrenceTermsDialog, type GiftDefaults } from "@/components/fundraising/giving-dialogs";
import { formatCents } from "@/lib/fundraising";
import { joinParts } from "@/lib/social/join";
import { dayDate } from "@/lib/ministry-ledger";
import { recurrenceActive, recurrenceSummary, type RecurrenceList, type RecurrenceOccurrence, type RecurrenceSchedule } from "@/lib/manual-giving";

type Status = "expected" | "settled" | "ended";
const statusOptions: Status[] = ["expected", "settled", "ended"];

const statusDot: Record<Status | "due" | "upcoming", string> = {
  expected: "bg-destructive",
  due: "bg-warning",
  settled: "bg-success",
  ended: "bg-muted-foreground",
  upcoming: "bg-muted-foreground",
};

const statusTone: Record<Status, "danger" | "success" | "neutral"> = {
  expected: "danger",
  settled: "success",
  ended: "neutral",
};

/**
 * Giving > Recurring gifts (the kit's receivables table): what each recurring giver is expected to give, which due dates are settled by a recorded
 * gift (the server matches the donor, currency and amount within seven days) and which are not recorded yet, with Add, Change end date and End.
 * Recording the gift for a due date (prefilled) settles it. The bell lists the same "not recorded yet" dates. On a phone the shared PhoneListHead
 * orders the search with the round add button, the status pills (All, Not recorded yet, Settled, Ended) and the count; the card frame, totals and the
 * desktop toolbar are dropped and the rows are the DataTable's phone cards.
 */
export function RecurringGivers({ tenantId, list, names, campaigns, today }: {
  tenantId: string; list: RecurrenceList; names: Record<string, string>; campaigns: { id: string; name: string }[]; today: string;
}) {
  const t = useTranslations("ManualGiving"), g = useTranslations("ComponentsAppShell"), format = useFormatter(), locale = useLocale();
  const router = useRouter(), request = useRequest(), unifiedPhone = useUnifiedPhone();
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<Status[]>([]);
  const [creating, setCreating] = React.useState(false), [ending, setEnding] = React.useState<RecurrenceSchedule | null>(null);
  const [changing, setChanging] = React.useState<RecurrenceSchedule | null>(null), [recording, setRecording] = React.useState<GiftDefaults | null>(null);
  const [terms, setTerms] = React.useState<RecurrenceSchedule | null>(null), [skipping, setSkipping] = React.useState<{ recurrenceId: string; dueOn: string } | null>(null);
  useCreateIntent("recurring", () => setCreating(true));
  const endpoint = `/api/workspaces/${tenantId}/giving/recurrences`;
  const summary = React.useMemo(() => recurrenceSummary(list), [list]);
  const refresh = () => router.refresh();

  const donor = (schedule: RecurrenceSchedule) => schedule.contactId ? names[schedule.contactId] ?? t("recurring.notNamed") : schedule.supporterName ?? t("recurring.notNamed");
  const getStatus = (schedule: RecurrenceSchedule): Status => summary.get(schedule.id)!.expected.length ? "expected" : recurrenceActive(schedule, today) ? "settled" : "ended";
  const day = (value: string) => format.dateTime(dayDate(value), { dateStyle: "medium" });
  const record = (schedule: RecurrenceSchedule, due: RecurrenceOccurrence | null) => setRecording({
    person: schedule.contactId ? { id: schedule.contactId, label: donor(schedule) } : null, supporterName: schedule.supporterName,
    amountCents: schedule.amountCents, currency: schedule.currency, giftDate: due?.dueOn,
  });

  const toggleStatus = (status: Status) =>
    setStatusFilter((prev) =>
      prev.includes(status)
        ? prev.filter((s) => s !== status)
        : [...prev, status],
    );

  const rows = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    return list.schedules.filter((schedule) =>
      (!statusFilter.length || statusFilter.includes(getStatus(schedule))) &&
      (!needle || donor(schedule).toLowerCase().includes(needle)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- donor and getStatus read the same list, names and summary
  }, [list, names, query, statusFilter, summary]);
  const expected = list.occurrences.filter((occurrence) => occurrence.status === "expected");
  const skipped = list.occurrences.filter((occurrence) => occurrence.status === "skipped").reverse();
  const schedules = new Map(list.schedules.map((schedule) => [schedule.id, schedule]));
  const totals = {
    active: list.schedules.filter((schedule) => recurrenceActive(schedule, today)).length,
    expected: expected.length,
    settled: list.occurrences.filter((occurrence) => occurrence.status === "settled").length,
  };

  const columns: DataTableColumn[] = [
    { id: "donor", header: t("recurring.columns.donor"), card: "title" },
    { id: "amount", header: t("recurring.columns.amount"), align: "end" },
    { id: "schedule", header: t("recurring.columns.schedule"), showFrom: "@md" },
    { id: "next", header: t("recurring.columns.next"), showFrom: "@lg" },
    { id: "status", header: t("recurring.columns.status") },
    { id: "actions", header: t("recurring.columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const tableRows: DataTableRow[] = rows.map((schedule) => {
    const row = summary.get(schedule.id)!, status = getStatus(schedule), name = donor(schedule);
    const next = row.due ?? row.expected[0] ?? null;
    return {
      id: schedule.id,
      label: name,
      cells: {
        donor: (
          <div className="flex min-w-0 flex-col">
            {schedule.contactId ? <Link href={`/workspaces/${tenantId}/crm/people/${schedule.contactId}`} className="truncate font-medium underline-offset-4 hover:underline max-lg:flex max-lg:min-h-11 max-lg:items-center">{name}</Link>
              : <span className="truncate font-medium">{name}</span>}
            <span className="text-muted-foreground truncate text-xs">
              {t("recurring.scheduleLine", { frequency: t(`recurring.frequencies.${schedule.frequency}`), since: t("recurring.since", { date: day(schedule.startsOn) }) })}
            </span>
          </div>
        ),
        amount: (
          <div className="text-right tabular-nums">
            {formatCents(schedule.amountCents, schedule.currency, locale)}
          </div>
        ),
        schedule: <span className="text-muted-foreground text-xs">{schedule.endsOn ? t("recurring.until", { date: day(schedule.endsOn) }) : t("recurring.noEnd")}</span>,
        next: <span className="text-muted-foreground text-xs tabular-nums">{next ? day(next.dueOn) : t("recurring.noNext")}</span>,
        status: (
          <div className="flex flex-wrap gap-1">
            <Badge variant="outline" data-recurring-status={status}>
              <span className={cn("size-1.5 rounded-full", statusDot[status])} />
              {status === "expected" ? t("recurring.expectedCount", { count: row.expected.length }) : t(`recurring.statuses.${status}`)}
            </Badge>
            {row.settled > 0 && <Badge variant="outline" data-recurring-settled={row.settled}>
              <span className={cn("size-1.5 rounded-full", statusDot.settled)} />
              {t("recurring.settledCount", { count: row.settled })}
            </Badge>}
          </div>
        ),
        actions: (
          <div className="flex justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="max-lg:size-11"
                  aria-label={t("actionsFor", { name })}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => record(schedule, row.expected[0] ?? row.due)}>
                  <HandCoins />
                  {t("recordGift")}
                </DropdownMenuItem>
                <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setTerms(schedule)}>
                  <Coins />
                  {t("recurring.terms")}
                </DropdownMenuItem>
                <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setChanging(schedule)}>
                  <CalendarClock />
                  {t("recurring.endChange")}
                </DropdownMenuItem>
                {recurrenceActive(schedule, today) && <DropdownMenuItem className="max-lg:min-h-11" variant="destructive" onSelect={() => setEnding(schedule)}>
                  <CalendarX />
                  {t("recurring.end")}
                </DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    };
  });

  const skipMenu = (name: string, due: { recurrenceId: string; dueOn: string }) => <DropdownMenu>
    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" className="size-11 lg:size-9" aria-label={t("recurring.moreFor", { name, date: day(due.dueOn) })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-44"><DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setSkipping(due)}><SkipForward aria-hidden="true" />{t("recurring.skip")}</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>;

  const add = <Button className="max-lg:min-h-11" onClick={() => setCreating(true)}><Plus />{t("recurring.add")}</Button>;

  const phoneChips = (["all", ...statusOptions] as const).map((value) => ({
    id: value, label: value === "all" ? t("recurring.all") : t(`recurring.statuses.${value}`),
    active: value === "all" ? statusFilter.length === 0 : statusFilter.length === 1 && statusFilter[0] === value,
    onSelect: () => setStatusFilter(value === "all" ? [] : [value]),
  }));

  return (
    <PhoneListHead className="space-y-4" data-recurring-list="">
      <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
        <div {...phoneListSlot("lead")}>
          <InputGroup className="w-full min-h-11"><InputGroupAddon><Search /></InputGroupAddon>
            <InputGroupInput type="search" className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("phoneSearch")} aria-label={t("recurring.search")} /></InputGroup>
        </div>
        <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
          <PhoneMoreSheet title={t("recurring.title")} actions={statusOptions.map((status) => ({ id: status, label: t(`recurring.statuses.${status}`), checked: statusFilter.includes(status), onSelect: () => toggleStatus(status) }))} />
          <PhoneRoundButton label={t("recurring.add")} data-list-add onClick={() => setCreating(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton></div>
        {(!unifiedPhone || statusFilter.length > 0) && <div {...phoneListSlot("chips")}><ChipRow label={t("recurring.filter")} labelHidden className="mx-0 px-0" chips={unifiedPhone ? [
          { id: "all", label: t("recurring.all"), active: !statusFilter.length, onSelect: () => setStatusFilter([]) },
          ...statusFilter.map((status) => ({ id: status, label: t(`recurring.statuses.${status}`), active: true, onSelect: () => toggleStatus(status) })),
        ] : phoneChips} /></div>}
        <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("recurring.phoneCount", { count: rows.length })}</span></p>
      </div>
      <Card className="w-full phone-list:gap-0 phone-list:border-0 phone-list:bg-transparent phone-list:py-0 phone-list:shadow-none">
        <CardHeader className="max-sm:flex max-sm:flex-col phone-list:p-0">
          <div className="mb-0.5 flex items-center gap-2 text-xs text-muted-foreground max-lg:hidden"><HandCoins className="size-3.5" aria-hidden="true" />{g("giving")}</div>
          <CardTitle><h1 className="text-2xl font-semibold tracking-tight">{t("recurring.title")}</h1></CardTitle>
          <CardAction className="flex items-center gap-2 phone-list:hidden">
            {add}
          </CardAction>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 px-0">
          <dl className="grid grid-cols-3 gap-4 px-4 phone-list:hidden" data-recurring-summary="">
            {(["active", "expected", "settled"] as const).map((key) => (
              <div key={key} className="flex min-w-0 flex-col gap-1">
                <dt className="text-muted-foreground truncate text-xs">
                  {t(`recurring.summary.${key}`)}
                </dt>
                <dd
                  className={cn(
                    "truncate font-medium tabular-nums sm:text-lg",
                    key === "expected" && totals.expected > 0 && "text-destructive",
                  )}
                  data-recurring-total={key}
                >
                  {format.number(totals[key])}
                </dd>
              </div>
            ))}
          </dl>

          <div className="flex flex-wrap items-center gap-2 px-4 phone-list:hidden">
            <InputGroup className="w-full max-lg:min-h-11 sm:w-64">
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput
                type="search"
                className="max-lg:min-h-11"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("recurring.search")}
                aria-label={t("recurring.search")}
              />
            </InputGroup>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="max-lg:min-h-11">
                  <ListFilter />
                  {t("recurring.filter")}
                  {statusFilter.length > 0 && (
                    <span className="text-muted-foreground tabular-nums">
                      {statusFilter.length}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                <DropdownMenuLabel>{t("recurring.filter")}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {statusOptions.map((option) => (
                  <DropdownMenuCheckboxItem
                    key={option}
                    className="max-lg:min-h-11"
                    checked={statusFilter.includes(option)}
                    onCheckedChange={() => toggleStatus(option)}
                    onSelect={(event) => event.preventDefault()}
                  >
                    {t(`recurring.statuses.${option}`)}
                    <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                      {
                        list.schedules.filter(
                          (schedule) => getStatus(schedule) === option,
                        ).length
                      }
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {unifiedPhone ? (
            rows.length ? (
              <ItemGroup className="gap-0 divide-y divide-[var(--hv-row-line)]" role="list" aria-label={t("recurring.listLabel")} data-recurring-phone-rows="">
                {rows.map((schedule) => {
                  const row = summary.get(schedule.id)!, status = getStatus(schedule), name = donor(schedule);
                  const subtitle = joinParts([t(`recurring.frequencies.${schedule.frequency}`), formatCents(schedule.amountCents, schedule.currency, locale)]);
                  return (
                    <div key={schedule.id} role="listitem" data-recurring-row={schedule.id}>
                      <Item size="sm" variant="outline" className={recordRow}>
                        <AppTile app={{ icon: Heart, tone: "rose" }} className={recordTile} />
                        <ItemContent className="min-w-0 flex-1 gap-0.5">
                          <ItemTitle className={recordTitle}>
                            {schedule.contactId ? (
                              <Link href={`/workspaces/${tenantId}/crm/people/${schedule.contactId}`} className="-my-3 inline-flex min-h-11 max-w-full items-center truncate underline-offset-4 hover:underline">
                                {name}
                              </Link>
                            ) : (
                              name
                            )}
                          </ItemTitle>
                          <ItemDescription className={recordDetail}>{subtitle}</ItemDescription>
                        </ItemContent>
                        <ItemActions className="shrink-0 items-center gap-1.5">
                          <StatusBadge
                            tone={statusTone[status]}
                            label={status === "expected" ? t("recurring.expectedCount", { count: row.expected.length }) : t(`recurring.statuses.${status}`)}
                            dot
                          />
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="size-11 shrink-0"
                                aria-label={t("actionsFor", { name })}
                              >
                                <MoreHorizontal aria-hidden="true" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-52">
                              <DropdownMenuItem className="min-h-11" onSelect={() => record(schedule, row.expected[0] ?? row.due)}>
                                <HandCoins aria-hidden="true" />
                                {t("recordGift")}
                              </DropdownMenuItem>
                              <DropdownMenuItem className="min-h-11" onSelect={() => setTerms(schedule)}>
                                <Coins aria-hidden="true" />
                                {t("recurring.terms")}
                              </DropdownMenuItem>
                              <DropdownMenuItem className="min-h-11" onSelect={() => setChanging(schedule)}>
                                <CalendarClock aria-hidden="true" />
                                {t("recurring.endChange")}
                              </DropdownMenuItem>
                              {recurrenceActive(schedule, today) && (
                                <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => setEnding(schedule)}>
                                  <CalendarX aria-hidden="true" />
                                  {t("recurring.end")}
                                </DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </ItemActions>
                      </Item>
                    </div>
                  );
                })}
              </ItemGroup>
            ) : (
              <EmptyState icon={CalendarClock} title={t("recurring.empty")} size="compact" action={list.schedules.length ? undefined : add} />
            )
          ) : (
            <DataTable label={t("recurring.listLabel")} columns={columns} rows={tableRows} bordered={false}
              empty={<EmptyState icon={CalendarClock} title={t("recurring.empty")} size="compact" action={list.schedules.length ? undefined : add} />} />
          )}
        </CardContent>
      </Card>

      {unifiedPhone ? (
        <section className="flex flex-col gap-1" data-recurring-expected="" aria-label={t("recurring.expectedTitle")}>
          <h2 className="text-muted-foreground flex min-h-11 items-center border-t border-[var(--hv-row-line)] text-[13px] font-[550]">{t("recurring.expectedTitle")}</h2>
          {expected.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("recurring.expectedEmpty")}</p>
          ) : (
            <ItemGroup className="gap-0 divide-y divide-[var(--hv-row-line)]" role="list">
              {expected.map((due) => {
                const schedule = schedules.get(due.recurrenceId)!;
                const name = donor(schedule);
                return (
                  <div key={`${due.recurrenceId}:${due.dueOn}`} role="listitem" data-expected-row={due.dueOn}>
                    <Item size="sm" variant="outline" className={recordRow}>
                      <AppTile app={{ icon: Heart, tone: "rose" }} className={recordTile} />
                      <ItemContent className="min-w-0 flex-1 gap-0.5">
                        <ItemTitle className={recordTitle}>{name}</ItemTitle>
                        <ItemDescription className={recordDetail}>{t("recurring.dueLine", { date: day(due.dueOn), amount: formatCents(schedule.amountCents, schedule.currency, locale) })}</ItemDescription>
                      </ItemContent>
                      <ItemActions className="shrink-0 gap-1">
                        <Button size="sm" variant="outline" className="min-h-11" aria-label={t("recurring.recordFor", { name, date: day(due.dueOn) })}
                          onClick={() => record(schedule, due)}>
                          <HandCoins aria-hidden="true" />
                          {t("recordGift")}
                        </Button>
                        {skipMenu(name, due)}
                      </ItemActions>
                    </Item>
                  </div>
                );
              })}
            </ItemGroup>
          )}
        </section>
      ) : (
        <Card className="w-full" data-recurring-expected="">
          <CardHeader>
            <CardTitle><h2>{t("recurring.expectedTitle")}</h2></CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {expected.length === 0 ? <p className="text-muted-foreground px-4 text-sm">{t("recurring.expectedEmpty")}</p> :
            <ul className="divide-y">
              {expected.map((due) => {
                const schedule = schedules.get(due.recurrenceId)!;
                return (
                  <li key={`${due.recurrenceId}:${due.dueOn}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2" data-expected-row={due.dueOn}>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{donor(schedule)}</p>
                      <p className="text-muted-foreground text-xs">{t("recurring.dueLine", { date: day(due.dueOn), amount: formatCents(schedule.amountCents, schedule.currency, locale) })}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="outline" className="max-lg:min-h-11" aria-label={t("recurring.recordFor", { name: donor(schedule), date: day(due.dueOn) })}
                        onClick={() => record(schedule, due)}>
                        <HandCoins />
                        {t("recordGift")}
                      </Button>
                      {skipMenu(donor(schedule), due)}
                    </div>
                  </li>
                );
              })}
            </ul>}
          </CardContent>
        </Card>
      )}

      <RecurrenceDialog endpoint={endpoint} tenantId={tenantId} open={creating} onOpenChange={setCreating} onSaved={refresh} />
      {changing && <RecurrenceEndDialog key={changing.id} endpoint={`${endpoint}/${changing.id}`} endsOn={changing.endsOn} open
        onOpenChange={(value) => { if (!value) setChanging(null); }} onSaved={() => { setChanging(null); refresh(); }} />}
      {skipped.length > 0 && <section className="flex flex-col gap-1" data-recurring-skipped="" aria-label={t("recurring.skippedTitle")}>
        <h2 className="text-muted-foreground flex min-h-11 items-center border-t border-[var(--hv-row-line)] text-[13px] font-[550]">{t("recurring.skippedTitle")}</h2>
        <ul className="flex flex-col divide-y divide-[var(--hv-row-line)]">
          {skipped.map((due) => <li key={`${due.recurrenceId}:${due.dueOn}`} className="py-2" data-skipped-row={due.dueOn}>
            <p className="truncate text-sm font-medium">{donor(schedules.get(due.recurrenceId)!)}</p>
            <p className="text-muted-foreground text-xs">{t("recurring.skippedLine", { date: day(due.dueOn), name: due.skippedBy ?? t("recurring.formerStaff"), on: day(due.skippedAt!.slice(0, 10)) })}</p>
          </li>)}
        </ul>
      </section>}
      {terms && <RecurrenceTermsDialog key={terms.id} endpoint={`${endpoint}/${terms.id}`} amountCents={terms.amountCents} currency={terms.currency} frequency={terms.frequency} open
        onOpenChange={(value) => { if (!value) setTerms(null); }} onSaved={() => { setTerms(null); refresh(); }} />}
      <ConfirmDialog open={skipping !== null} onOpenChange={(value) => { if (!value) setSkipping(null); }} title={t("recurring.skipTitle")} description={t("recurring.skipDescription")}
        confirmLabel={t("recurring.skip")} cancelLabel={t("cancel")} busyLabel={t("recurring.skipping")} failedLabel={t("recurring.skipFailed")}
        onConfirm={async () => {
          if (!skipping) return;
          const result = await request(`${endpoint}/${skipping.recurrenceId}`, { method: "POST", body: { dueOn: skipping.dueOn } });
          if (!result.ok) return result.error;
          setSkipping(null); refresh();
        }} />
      {recording && <GeneralGiftDialog key={JSON.stringify(recording)} endpoint={`/api/workspaces/${tenantId}/giving`} tenantId={tenantId} campaigns={campaigns} defaults={recording} open
        onOpenChange={(value) => { if (!value) setRecording(null); }} onSaved={() => { setRecording(null); refresh(); }} />}
      <ConfirmDialog open={ending !== null} onOpenChange={(value) => { if (!value) setEnding(null); }} title={t("recurring.endTitle")} description={t("recurring.endDescription")}
        confirmLabel={t("recurring.end")} cancelLabel={t("cancel")} busyLabel={t("recurring.ending")} failedLabel={t("recurring.endFailed")}
        onConfirm={async () => {
          if (!ending) return;
          const endsOn = ending.startsOn > today ? ending.startsOn : today;
          const result = await request(`${endpoint}/${ending.id}`, { method: "PATCH", body: { endsOn } });
          if (!result.ok) return result.error;
          setEnding(null); refresh();
        }} />
    </PhoneListHead>
  );
}
