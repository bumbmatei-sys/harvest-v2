"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Briefcase,
  ChartColumn,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Ellipsis,
  GitCompareArrows,
  ListChecks,
  RotateCw,
  Search,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ReportBarsCard } from "@/components/charts/lazy-charts";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { recordChevron, recordDetail, recordList, recordMedia, recordRow, recordTile, recordTitle } from "@/components/phone-nav/record-row";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { StatusBadge } from "@/components/status-badge";
import { usePipelinesOn } from "@/components/crm/people-features";
import { ReportStagesCard } from "@/components/crm/reports/report-stages-card";
import type { ReportExport } from "@/components/crm/reports/report-phone-bar";
import type { ReportStat } from "@/components/crm/reports/report-stat-cards";
import { historyOwnsMark, mergedHistoryState, withoutHarvestMarks, withoutHistoryKey } from "@/lib/back-layers";
import { reportPeriods, type ReportPeriod } from "@/lib/crm-reports";
import { phoneAppPresentation, type PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";
import type { CrmReport } from "@/server/crm-reports";
import { downloadOnClick } from "@/lib/download";

type StatVisual = { icon: typeof ChartColumn; tone: PhoneTone };

const statVisuals: Record<string, StatVisual> = {
  deals: { icon: Briefcase, tone: "blue" },
  conversion: { icon: TrendingUp, tone: "green" },
  completed: { icon: CheckSquare, tone: "teal" },
  overdue: { icon: Clock, tone: "orange" },
  contacts: { icon: Users, tone: "violet" },
  withDeal: { icon: UserCheck, tone: "indigo" },
};

type BreakdownId = "deals" | "tasks" | "sources" | "stages";
let reportSerial = 0;

/** Where the other reports live, when this person may open them. */
export type ReportLinks = { giving: string | null; projects: string | null };

type BreakdownItem = {
  id: BreakdownId;
  title: string;
  description: string;
  icon: typeof ChartColumn;
  tone: PhoneTone;
  render: () => React.ReactNode;
};

/**
 * Unified phone layout for Ministry Reports: the list of reports, then a report full screen (the ministry overview here; giving and projects are their own screens).
 * Rendered only when `useUnifiedPhone()` is true; desktop and legacy phone layouts stay untouched.
 */
export function ReportsPhoneUnified({
  tenantId,
  report,
  period,
  ready,
  failed,
  stats,
  sources,
  quiet,
  exports: reportExports,
  links,
  onPeriod,
  onRetry,
}: {
  tenantId: string;
  report: CrmReport;
  period: ReportPeriod;
  ready: boolean;
  failed: boolean;
  stats: readonly ReportStat[];
  sources: NonNullable<CrmReport["contacts"]>["sources"];
  quiet: boolean;
  exports: readonly ReportExport[];
  /** The other reports this person may open. */
  links: ReportLinks;
  onPeriod: (period: ReportPeriod) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("CrmReports");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  // The open report is in the address (?report=overview), so Back closes it and a reload keeps it.
  const open = useSearchParams().get("report") === "overview", pushed = useRef<string | null>(null);
  useEffect(() => { if (!open) pushed.current = null; }, [open]);
  const setOpen = (next: boolean) => {
    const url = new URL(window.location.href);
    if (next) {
      url.searchParams.set("report", "overview");
      const token = `${Date.now().toString(36)}-${++reportSerial}`;
      window.history.pushState(mergedHistoryState(withoutHarvestMarks(window.history.state), { harvestReport: token }), "", url);
      pushed.current = token;
      return;
    }
    const token = pushed.current;
    pushed.current = null;
    if (token !== null && historyOwnsMark(window.history.state, "harvestReport", token)) { window.history.back(); return; }
    url.searchParams.delete("report");
    window.history.replaceState(withoutHistoryKey(window.history.state, "harvestReport"), "", url);
  };
  const [expanded, setExpanded] = useState<Partial<Record<BreakdownId, boolean>>>({});
  const pipelines = usePipelinesOn();
  const { deals, tasks, contacts } = report, stages = pipelines ? report.stages : undefined;

  const dateTime = (value: string, options: { dateStyle?: "medium"; timeStyle?: "short" }) =>
    format.dateTime(new Date(value), { timeZone: report.timeZone, ...options });

  const allBreakdowns = useMemo<BreakdownItem[]>(() => {
    const items: BreakdownItem[] = [
      ...(pipelines ? [{
        id: "deals",
        title: t("deals.title"),
        description: t("deals.description"),
        icon: ChartColumn,
        tone: "blue",
        render: () => (
          <ReportBarsCard
            helper
            id="deals"
            title={t("deals.title")}
            description={t("deals.description")}
            caption={t("chart.deals")}
            keyHeader={t("deals.outcome")}
            rows={(["won", "open", "lost"] as const).map((key) => ({ key, label: t(`deals.${key}`), values: { count: deals[key] } }))}
            series={[{ key: "count", label: t("deals.count"), color: "var(--chart-1)" }]}
          />
        ),
      } satisfies BreakdownItem] : []),
      {
        id: "tasks",
        title: t("tasks.title"),
        description: t("tasks.description"),
        icon: ListChecks,
        tone: "orange",
        render: () => (
          <ReportBarsCard
            helper
            id="tasks"
            title={t("tasks.title")}
            description={t("tasks.description")}
            caption={t("chart.tasks")}
            keyHeader={t("tasks.status")}
            rows={[
              { key: "overdue", label: t("tasks.overdue"), values: { count: tasks.overdue } },
              { key: "onTime", label: t("tasks.onTime"), values: { count: tasks.onTime } },
            ]}
            series={[{ key: "count", label: t("tasks.count"), color: "var(--chart-4)" }]}
          />
        ),
      },
    ];
    if (contacts) {
      items.push({
        id: "sources",
        title: t("sources.title"),
        description: t("sources.description"),
        icon: Users,
        tone: "teal",
        render: () => (
          <ReportBarsCard
            helper
            id="sources"
            title={t("sources.title")}
            description={t("sources.description")}
            caption={t("chart.sources")}
            keyHeader={t("sources.source")}
            rows={sources.map((row) => ({ key: row.source, label: t(`sources.${row.source}`), values: { added: row.added, ...(pipelines ? { withDeal: row.withDeal } : {}) } }))}
            series={[
              { key: "added", label: t("sources.added"), color: "var(--chart-1)" },
              ...(pipelines ? [{ key: "withDeal", label: t("sources.withDeal"), color: "var(--chart-2)" }] : []),
            ]}
          />
        ),
      });
    }
    if (stages) {
      items.push({
        id: "stages",
        title: t("stages.title"),
        description: stages.trackedFrom
          ? t("stages.trackedFrom", { date: dateTime(stages.trackedFrom, { dateStyle: "medium" }) })
          : t("stages.noneYet"),
        icon: GitCompareArrows,
        tone: "violet",
        render: () => <ReportStagesCard pairs={stages.pairs} trackedFrom={stages.trackedFrom} timeZone={report.timeZone} />,
      });
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts, deals, pipelines, report.timeZone, sources, stages, t, tasks]);

  const toggleBreakdown = (id: BreakdownId) => setExpanded((current) => ({ ...current, [id]: !current[id] }));
  const needle = query.trim().toLowerCase();
  // The first level is the list of reports (the navigation reference); a row opens that report.
  const reports = [
    { id: "overview", title: t("phone.overview"), detail: t("phone.overviewDetail"), href: null },
    ...(links.giving ? [{ id: "giving", title: t("phone.givingReport"), detail: t("phone.givingReportDetail"), href: links.giving }] : []),
    ...(links.projects ? [{ id: "projects", title: t("phone.projects"), detail: t("phone.projectsDetail"), href: links.projects }] : []),
  ].filter((item) => !needle || item.title.toLowerCase().includes(needle) || item.detail.toLowerCase().includes(needle));

  return (
    <PhoneListHead className="min-w-0 space-y-3" data-reports-list="">
      <div {...phoneListFlat} data-density="compact">
        <h1 className="sr-only">{t("title")}</h1>
        <div {...phoneListSlot("lead")} className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label={t("phone.searchLabel")} placeholder={t("phone.search")} className="min-h-11 ps-9" />
        </div>
      </div>
      {reports.length === 0 ? <EmptyState icon={Search} size="compact" title={t("phone.noMatch")} /> : (
        <ul aria-label={t("title")} data-phone-rows="" className={recordList}>
          {reports.map((item) => {
            const inner = <>
              <ItemMedia className={recordMedia}><AppTile app={phoneAppPresentation("reports")} className={recordTile} /></ItemMedia>
              <ItemContent className="min-w-0 gap-0.5">
                <ItemTitle className={recordTitle}>{item.title}</ItemTitle>
                <ItemDescription className={recordDetail}>{item.detail}</ItemDescription>
              </ItemContent>
              <ItemActions className="shrink-0"><ChevronRight aria-hidden="true" className={recordChevron} /></ItemActions>
            </>;
            return (
              <li key={item.id} data-report-row={item.id}>
                <Item size="sm" asChild className={recordRow}>
                  {item.href ? <Link href={item.href} prefetch={false}>{inner}</Link> : <button type="button" onClick={() => setOpen(true)}>{inner}</button>}
                </Item>
              </li>
            );
          })}
        </ul>
      )}
      <Sheet open={open} onOpenChange={setOpen} backCloses={false}>
        <SheetContent side="right" showCloseButton={false} className="h-dvh w-full gap-0 border-0 sm:max-w-full" data-report-detail="">
          <SheetTitle className="sr-only">{t("phone.overview")}</SheetTitle>
          <SheetDescription className="sr-only">{t("phone.overviewDetail")}</SheetDescription>
          <PhoneDetailHeader title={t("phone.overview")} backLabel={t("phone.back")} onBack={() => setOpen(false)} action={reportExports.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild><PhoneRoundButton label={t("phone.more")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                {reportExports.map(({ table, label }) => (
                  <DropdownMenuItem key={table} asChild className="min-h-11">
                    <a href={`/api/workspaces/${tenantId}/crm/reports/export?table=${table}&period=${period}`} download onClick={downloadOnClick} data-testid={`phone-report-export-${table}`}>
                      <Download aria-hidden="true" />{label}
                    </a>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : undefined} />
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-[calc(24px+env(safe-area-inset-bottom))]" data-testid="reports-page" data-period={report.period} data-scope={report.scope} data-ready={ready ? "true" : undefined} data-reports-unified="" aria-busy={!ready || undefined}>
            <ChipRow label={t("period")} labelHidden className="mx-0 px-0"
              chips={reportPeriods.map((value) => ({ id: value, label: t(`periods.${value}`), active: period === value, onSelect: () => onPeriod(value) }))} />
      {failed && (
        <Alert variant="destructive" data-testid="reports-error">
          <AlertDescription className="flex flex-wrap items-center gap-3">
            {t("error.message")}
            <Button type="button" variant="outline" size="responsive" className="min-h-11" onClick={onRetry}>
              <RotateCw aria-hidden="true" />
              {t("error.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <div className={cn("flex min-w-0 flex-col gap-4 transition-opacity", !ready && "opacity-60")}>
            {stats.length > 0 && (
              <section aria-label={t("phone.summary")} className="min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-medium text-muted-foreground">{t("phone.summary")}</h2>
                  {report.scope !== "ministry" && <span data-testid="report-scope-phone" data-phone-count=""><StatusBadge tone="neutral" label={t("scopeOwn")} /></span>}
                </div>
                <ul
                  aria-label={t("phone.summary")}
                  data-phone-rows=""
                  className="divide-y"
                  data-testid="report-stats"
                >
                  {stats.map((stat) => {
                    const visual = statVisuals[stat.id] ?? { icon: ChartColumn, tone: "slate" as PhoneTone };
                    return (
                      <li key={stat.id} data-testid="report-stat" data-metric={stat.id}>
                        <Item
                          size="sm"
                          className={recordRow}
                        >
                          <ItemMedia className={recordMedia}>
                            <AppTile app={{ icon: visual.icon, tone: visual.tone }} className={recordTile} />
                          </ItemMedia>
                          <ItemContent className="min-w-0 gap-0.5">
                            <ItemTitle className={recordTitle}>{stat.name}</ItemTitle>
                            {stat.target && <ItemDescription className={recordDetail}>{stat.target}</ItemDescription>}
                          </ItemContent>
                          <ItemActions className="shrink-0">
                            {stat.value === null ? (
                              <span data-testid="report-hidden"><StatusBadge tone="neutral" label={t("hidden")} /></span>
                            ) : (
                              <span className="text-sm font-medium tabular-nums text-foreground" data-testid="report-value">
                                {stat.value}
                              </span>
                            )}
                          </ItemActions>
                        </Item>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {quiet ? (
              <EmptyState icon={ChartColumn} illustration="emptyChart" title={t("empty.title")} description={t("empty.description", { pipelines: pipelines ? "on" : "off" })} solid headingLevel={2} />
            ) : (
              allBreakdowns.length > 0 && (
                <section aria-label={t("phone.breakdowns")} className="min-w-0 space-y-2">
                  <h2 className="px-0.5 text-xs font-medium text-muted-foreground">{t("phone.breakdowns")}</h2>
                  <ul
                    aria-label={t("phone.breakdowns")}
                    data-phone-rows=""
                    className="divide-y"
                    data-testid="reports-phone-breakdowns"
                  >
                    {allBreakdowns.map((item) => {
                      const isOpen = Boolean(expanded[item.id]);
                      return (
                        <li key={item.id} className="min-w-0" data-report-breakdown={item.id}>
                          <Item
                            size="sm"
                            className={cn(recordRow, "relative")}
                          >
                            <ItemMedia className={recordMedia}>
                              <AppTile app={{ icon: item.icon, tone: item.tone }} className={recordTile} />
                            </ItemMedia>
                            <ItemContent className="min-w-0 gap-0.5">
                              <ItemTitle className="w-full min-w-0">
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  aria-label={t(isOpen ? "phone.collapse" : "phone.expand", { title: item.title })}
                                  onClick={() => toggleBreakdown(item.id)}
                                  className="min-w-0 truncate text-start text-sm font-medium outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-none focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
                                >
                                  {item.title}
                                </button>
                              </ItemTitle>
                              <ItemDescription className={recordDetail}>{item.description}</ItemDescription>
                            </ItemContent>
                            <ItemActions className="pointer-events-none shrink-0 text-muted-foreground">
                              <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
                            </ItemActions>
                          </Item>
                          {isOpen && <div className="border-t bg-background py-3">{item.render()}</div>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )
            )}
      </div>

      <footer className="flex flex-col gap-1 text-xs text-muted-foreground" data-testid="report-footer">
        <p>
          {t("footer.line", {
            start: dateTime(report.window.start, { dateStyle: "medium" }),
            end: dateTime(report.window.end, { dateStyle: "medium" }),
            time: dateTime(report.generatedAt, { timeStyle: "short" }),
            zone: report.timeZone,
          })}
        </p>
        <p>
          {t("footer.small")} {t("footer.cases")}
          {contacts && ` ${t("footer.sources")}`}
        </p>
      </footer>
          </div>
        </SheetContent>
      </Sheet>
    </PhoneListHead>
  );
}
