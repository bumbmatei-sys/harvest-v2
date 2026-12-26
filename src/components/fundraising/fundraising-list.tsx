/** Derived from Shadcn UI Kit item tables12 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Giving screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useUnifiedMenu } from "@/components/phone-nav/unified-menu";
import { useRemembered } from "@/hooks/use-remembered";
import { usePhoneList } from "@/hooks/use-phone-list";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useFirstPaint } from "@/hooks/use-first-paint";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ChevronRight,
  Eye,
  HandCoins,
  Heart,
  Archive,
  CircleDot,
  Lock,
  PencilLine,
  ListFilter,
  MoreHorizontal,
  Plus,
  Search,
 Info, Handshake } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { cn } from "@/lib/utils";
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
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge as SharedStatusBadge } from "@/components/status-badge";
import { FundraisingFormDialog } from "@/components/fundraising/giving-dialogs";
import { ChipRow } from "@/components/discover/discover-chips";
import { ToolViewChips } from "@/components/phone-nav/tool-view-chips";
import { FundraiserCard } from "@/components/fundraising/fundraiser-card";
import { AppTile } from "@/components/phone-nav/app-dock";
import { recordChevron, recordDetail, recordRow, recordTile, recordTitle } from "@/components/phone-nav/record-row";
import { joinParts } from "@/lib/social/join";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { formatCents, fundraisingStatuses, progressPercent, type FundraisingRow, type FundraisingStatus } from "@/lib/fundraising";

type Status = FundraisingStatus;
const noStatuses: Status[] = [];

const statusDot: Record<Status, string> = {
  draft: "bg-muted-foreground",
  published: "bg-success",
  closed: "bg-warning",
  archived: "bg-muted-foreground",
};

const fundraisingTone: Record<Status, "neutral" | "success" | "warning"> = {
  draft: "neutral",
  published: "success",
  closed: "warning",
  archived: "neutral",
};

const statusIcon = { draft: PencilLine, published: CircleDot, closed: Lock, archived: Archive } as const;

function StatusBadge({
  status,
  label,
  className,
}: {
  status: Status;
  label: string;
  className?: string;
}) {
  return (
    <Badge variant="outline" className={className}>
      <span className={cn("size-1.5 rounded-full", statusDot[status])} />
      {label}
    </Badge>
  );
}

/**
 * The ministry's fundraising campaigns: status counts, search, a status filter and the table (Harvest's DataTable, which turns rows into cards on phones).
 * Goal for everyone; raised (gifts confirmed by the ministry) and progress for owners and admins only. Creating opens the shared form dialog; a new
 * campaign opens its page. On a phone (Harvest Mobile M4c, prototype fundraisingScreen) the shared PhoneListHead orders the search with the round add
 * button, the status pills and the count, and each campaign is a list-block22 card (cover band with the status, name, story, bar, raised of goal).
 */
export function FundraisingList({ tenantId, rows: initialRows, canManage, canSeePledges, campaigns }: { tenantId: string; rows: FundraisingRow[]; canManage: boolean; canSeePledges: boolean; campaigns: { id: string; name: string }[] }) {
  const t = useTranslations("Fundraising"), locale = useLocale(), router = useRouter();
  const [query, setQuery] = useRemembered<string>("search", ""), phoneList = usePhoneList();
  const unifiedPhone = useUnifiedPhone(), menu = useUnifiedMenu();
  const firstPaint = useFirstPaint();
  const [creating, setCreating] = React.useState(false);
  useCreateIntent("fundraiser", () => setCreating(true), canManage);
  const [statusFilter, setStatusFilter] = useRemembered<Status[]>("statuses", noStatuses), [recent, setRecent] = useRemembered<boolean>("recent", false);
  const root = `/workspaces/${tenantId}/giving/fundraising`, endpoint = `/api/workspaces/${tenantId}/fundraising`;
  const label = (status: Status) => t(`statuses.${status}`);

  const toggleStatus = (status: Status) =>
    setStatusFilter((prev) =>
      prev.includes(status)
        ? prev.filter((s) => s !== status)
        : [...prev, status],
    );

  const rows = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    const listed = initialRows.filter((row) =>
      (!statusFilter.length || statusFilter.includes(row.status)) &&
      (!needle || [row.title, row.campaignName ?? ""].some((field) =>
        field.toLowerCase().includes(needle),
      )),
    );
    return recent ? listed.sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)) : listed;
  }, [initialRows, query, statusFilter, recent]);
  const showRaised = initialRows.some((row) => row.totals);
  const hasFilters = query !== "" || statusFilter.length > 0;

  const columns: DataTableColumn[] = [
    { id: "customer", header: t("columns.title"), card: "title" },
    { id: "goal", header: t("columns.goal"), align: "end", showFrom: "@md" },
    ...(showRaised ? [{ id: "collected", header: t("columns.raised"), showFrom: "@lg" } as const] : []),
    { id: "status", header: t("columns.status") },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];

  const tableRows: DataTableRow[] = rows.map((row) => {
    const totals = row.totals;
    return {
      id: row.id,
      label: row.title,
      cells: {
        customer: (
          <div className="flex min-w-0 flex-col">
            <Link href={`${root}/${row.id}`} className="truncate font-medium underline-offset-4 hover:underline">{row.title}</Link>
            {row.campaignName && <span className="text-muted-foreground truncate text-xs">
              {row.campaignName}
            </span>}
          </div>
        ),
        goal: (
          <div className="text-right tabular-nums">
            {formatCents(row.goalCents, row.currency, locale)}
          </div>
        ),
        collected: totals ? (
          <div className="flex w-36 flex-col gap-1.5">
            <span className="text-muted-foreground text-xs tabular-nums">
              {t("stats.raisedOfGoal", { raised: formatCents(totals.raisedCents, row.currency, locale), percent: progressPercent(totals.raisedCents, row.goalCents) })}
            </span>
            <Progress
              value={Math.min(progressPercent(totals.raisedCents, row.goalCents), 100)}
              className="h-1.5"
              aria-label={t("stats.ofGoal", { percent: progressPercent(totals.raisedCents, row.goalCents) })}
            />
          </div>
        ) : <span className="text-muted-foreground">{t("notSet")}</span>,
        status: <StatusBadge status={row.status} label={label(row.status)} />,
        actions: (
          <div className="flex justify-end">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("actionsFor", { title: row.title })}
                >
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem asChild className="max-lg:min-h-11">
                  <Link href={`${root}/${row.id}`}>
                    <Eye />
                    {t("view")}
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    };
  });

  const summary = (["published", "draft", "closed"] as const).map((status) => ({
    label: t(`summary.${status}`),
    value: initialRows.filter((row) => row.status === status).length,
  }));

  const create = canManage ? <Button data-round="" className="rounded-full px-5 max-lg:min-h-11" onClick={() => setCreating(true)}>
      <Plus />
      {t("new")}
    </Button> : null;
  const phoneChips = (["all", "published", "draft", "closed", "archived"] as const).map((value) => ({
    id: value, label: value === "all" ? t("phoneAll") : label(value),
    active: value === "all" ? statusFilter.length === 0 : statusFilter.length === 1 && statusFilter[0] === value,
    onSelect: () => setStatusFilter(value === "all" ? [] : [value]),
  }));

  // Founder's two empty forms: the first time shows the drawing and the button; nothing found shows the icon tile.
  const phoneEmpty = hasFilters
    ? <EmptyState icon={Search} title={t("noMatches")} size="compact" action={<Button variant="outline" className="min-h-11" onClick={() => { setQuery(""); setStatusFilter([]); }}>{t("resetFilters")}</Button>} />
    : <EmptyState illustration="emptyGiving" title={t("empty")} action={create ?? undefined} />;

  return (
    <PhoneListHead className="min-w-0" data-fundraising-list="">
    {/* Phone: the search with the round add button, the status pills and the count (placed by PhoneListHead), then the cards. */}
    <div {...phoneListFlat} className="hidden phone-list:block" data-density="compact">
      <div {...phoneListSlot("lead")}>
        <InputGroup className="w-full min-h-11"><InputGroupAddon><Search /></InputGroupAddon>
          <InputGroupInput type="search" className="min-h-11" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("phoneSearch")} aria-label={t("search")} /></InputGroup>
      </div>
      {(canManage || menu) && <div data-list-actions {...phoneListSlot("actions")} className="flex items-center gap-1">
        <PhoneMoreSheet title={t("title")} actions={fundraisingStatuses.map((status) => ({ id: status, label: label(status), icon: statusIcon[status], checked: statusFilter.includes(status), onSelect: () => toggleStatus(status) }))} />
        {canManage && <PhoneRoundButton label={t("new")} data-list-add onClick={() => setCreating(true)}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>}</div>}
      <div {...phoneListSlot("chips")} className={firstPaint}><ChipRow label={t("filterByStatus")} labelHidden className="mx-0 px-0" chips={menu ? [
        { id: "all", label: t("chipAll"), active: !statusFilter.length && !recent, onSelect: () => { setStatusFilter([]); setRecent(false); } },
        { id: "recent", label: t("chipRecent"), active: recent, onSelect: () => setRecent(true) },
        // The statuses picked from •••, so they are visible; tapping one clears it.
        ...statusFilter.map((status) => ({ id: status, label: label(status), active: true, removable: true, onSelect: () => toggleStatus(status) })),
      ] : phoneChips} /></div>
      <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground"><span className="[[data-unified-phone]_&]:sr-only">{t("phoneCount", { count: rows.length })}</span></p>
    </div>
    <div className={`hidden phone-list:block ${firstPaint}`} data-fundraising-phone="">
      {unifiedPhone ? (
        rows.length ? (
          <ItemGroup className="gap-0 divide-y divide-[var(--hv-row-line)]" role="list" aria-label={t("listLabel")} data-fundraising-phone-rows="">
            {rows.map((row) => (
              <div key={row.id} role="listitem" data-fundraising-row={row.id}>
                <Item size="sm" variant="outline" asChild className={recordRow}>
                  <Link href={`${root}/${row.id}`}>
                    <AppTile app={{ icon: Heart, tone: "rose" }} className={recordTile} />
                    <ItemContent className="min-w-0 flex-1 gap-0.5">
                      <ItemTitle className={recordTitle}>{row.title}</ItemTitle>
                      <ItemDescription className={recordDetail}>
                        {joinParts([row.campaignName ?? undefined, row.totals
                          ? t("phoneRaisedOfGoal", { raised: formatCents(row.totals.raisedCents, row.currency, locale), goal: formatCents(row.goalCents, row.currency, locale) })
                          : t("phoneGoal", { goal: formatCents(row.goalCents, row.currency, locale) })])}
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions className="shrink-0 gap-1.5">
                      {row.status !== "published" && <SharedStatusBadge tone={fundraisingTone[row.status]} label={label(row.status)} dot />}
                      <ChevronRight aria-hidden="true" className={recordChevron} />
                    </ItemActions>
                  </Link>
                </Item>
              </div>
            ))}
          </ItemGroup>
        ) : (
          phoneEmpty
        )
      ) : rows.length ? <ul className="flex flex-col gap-3" aria-label={t("listLabel")}>
        {rows.map((row) => <li key={row.id}><FundraiserCard row={row} href={`${root}/${row.id}`} label={label(row.status)} /></li>)}
      </ul> : phoneList && phoneEmpty}
    </div>
    <Card className="w-full phone-list:hidden lg:gap-4 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:py-0 lg:shadow-none lg:ring-0" data-fundraising-desktop="">
      <CardHeader className="max-sm:flex max-sm:flex-col lg:px-0">
        <CardTitle><h1 className="flex items-center gap-1.5 text-page-title font-semibold tracking-tight">{t("title")}
          <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label={t("about")}><Info aria-hidden="true" /></Button></PopoverTrigger>
            <PopoverContent align="start" aria-label={t("about")} className="w-72 text-sm font-normal tracking-normal text-muted-foreground" data-testid="fundraising-about">{t("recordOnly")}</PopoverContent></Popover></h1></CardTitle>
        {(create || canSeePledges) && <CardAction className="flex items-center gap-2">
          {canSeePledges && <Button asChild variant="outline" data-round="" className="rounded-full px-5 max-lg:min-h-11" data-fundraising-pledges=""><Link href={`/workspaces/${tenantId}/giving/pledges`} prefetch={false}><Handshake />{t("pledges")}</Link></Button>}
          {create}
        </CardAction>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-0">
        <dl className="grid grid-cols-3 gap-4 px-4 lg:px-0">
          {summary.map((item) => (
            <div key={item.label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-muted-foreground truncate text-xs">
                {item.label}
              </dt>
              <dd className="truncate font-medium tabular-nums sm:text-lg">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>

        <ToolViewChips view={recent ? "recent" : "all"} onView={(next) => setRecent(next === "recent")} label={t("filterByStatus")} className="px-4 lg:px-0" />

        <div className="flex flex-wrap items-center gap-2 px-4 lg:px-0">
          <InputGroup className="w-full max-lg:min-h-11 sm:w-64">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              className="max-lg:min-h-11"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
            />
          </InputGroup>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="max-lg:min-h-11">
                <ListFilter />
                {t("columns.status")}
                {statusFilter.length > 0 && (
                  <span className="text-muted-foreground tabular-nums">
                    {statusFilter.length}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuLabel>{t("filterByStatus")}</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {fundraisingStatuses.map((status) => (
                <DropdownMenuCheckboxItem
                  key={status}
                  className="max-lg:min-h-11"
                  checked={statusFilter.includes(status)}
                  onCheckedChange={() => toggleStatus(status)}
                  onSelect={(event) => event.preventDefault()}
                >
                  {label(status)}
                  <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                    {
                      initialRows.filter(
                        (row) => row.status === status,
                      ).length
                    }
                  </span>
                </DropdownMenuCheckboxItem>
              ))}
              {statusFilter.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="max-lg:min-h-11" onSelect={() => setStatusFilter([])}>
                    {t("clearFilter")}
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="lg:overflow-hidden lg:rounded-xl lg:border lg:bg-card">
        <DataTable label={t("listLabel")} columns={columns} rows={tableRows} bordered={false}
          className="[&_td:first-child]:ps-4 [&_td:last-child]:pe-4 [&_th:first-child]:ps-4 [&_th:last-child]:pe-4 [&_thead_tr]:bg-muted/50 [&_thead_tr]:hover:bg-muted/50 [&_th]:text-muted-foreground [&_thead_tr]:border-t lg:[&_thead_tr]:border-t-0"
          empty={!phoneList && (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {hasFilters ? <Search /> : <HandCoins />}
                </EmptyMedia>
                <EmptyTitle>{hasFilters ? t("noMatches") : t("empty")}</EmptyTitle>
                <EmptyDescription>
                  {hasFilters
                    ? t("noMatchesDescription")
                    : canManage ? t("emptyDescription") : null}
                </EmptyDescription>
              </EmptyHeader>
              {hasFilters && (
                <EmptyContent>
                  <Button
                    variant="outline"
                    size="sm"
                    className="max-lg:min-h-11"
                    onClick={() => {
                      setQuery("");
                      setStatusFilter([]);
                    }}
                  >
                    {t("resetFilters")}
                  </Button>
                </EmptyContent>
              )}
            </Empty>)
          } />
        </div>
      </CardContent>
    </Card>
    {canManage && <FundraisingFormDialog endpoint={endpoint} campaigns={campaigns} open={creating} onOpenChange={setCreating} onSaved={(row) => router.push(`${root}/${row.id}`)} />}
    </PhoneListHead>
  );
}

