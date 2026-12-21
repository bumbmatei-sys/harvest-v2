"use client";

import { Fragment, useMemo, useState } from "react";
import {
  Briefcase,
  ChartColumn,
  CheckSquare,
  ChevronDown,
  Clock,
  Download,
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
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemSeparator, ItemTitle } from "@/components/ui/item";
import { ReportBarsCard } from "@/components/charts/lazy-charts";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { PhoneMoreSheet } from "@/components/phone-nav/phone-more-sheet";
import { phoneSheetOption } from "@/components/phone-nav/phone-sheet";
import { StatusBadge } from "@/components/status-badge";
import { ReportStagesCard } from "@/components/crm/reports/report-stages-card";
import type { ReportExport } from "@/components/crm/reports/report-phone-bar";
import type { ReportStat } from "@/components/crm/reports/report-stat-cards";
import { reportPeriods, type ReportPeriod } from "@/lib/crm-reports";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";
import type { CrmReport } from "@/server/crm-reports";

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

type BreakdownItem = {
  id: BreakdownId;
  title: string;
  description: string;
  icon: typeof ChartColumn;
  tone: PhoneTone;
  render: () => React.ReactNode;
};

/**
 * Unified phone layout for Ministry Reports (`title · search · chips · list · •••`).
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
  onPeriod: (period: ReportPeriod) => void;
  onRetry: () => void;
}) {
  const t = useTranslations("CrmReports");
  const format = useFormatter();
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Partial<Record<BreakdownId, boolean>>>({});
  const { deals, tasks, contacts, stages } = report;

  const dateTime = (value: string, options: { dateStyle?: "medium"; timeStyle?: "short" }) =>
    format.dateTime(new Date(value), { timeZone: report.timeZone, ...options });

  const allBreakdowns = useMemo<BreakdownItem[]>(() => {
    const items: BreakdownItem[] = [
      {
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
      },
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
            rows={sources.map((row) => ({ key: row.source, label: t(`sources.${row.source}`), values: { added: row.added, withDeal: row.withDeal } }))}
            series={[
              { key: "added", label: t("sources.added"), color: "var(--chart-1)" },
              { key: "withDeal", label: t("sources.withDeal"), color: "var(--chart-2)" },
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
  }, [contacts, deals, report.timeZone, sources, stages, t, tasks]);

  const needle = query.trim().toLowerCase();
  const visibleStats = useMemo(
    () => stats.filter((stat) => !needle || stat.name.toLowerCase().includes(needle) || (stat.description?.toLowerCase().includes(needle) ?? false)),
    [stats, needle],
  );
  const visibleBreakdowns = useMemo(
    () => (quiet ? [] : allBreakdowns.filter((item) => !needle || item.title.toLowerCase().includes(needle) || item.description.toLowerCase().includes(needle))),
    [allBreakdowns, quiet, needle],
  );

  const toggleBreakdown = (id: BreakdownId) => setExpanded((current) => ({ ...current, [id]: !current[id] }));
  const noSearchMatch = Boolean(needle) && visibleStats.length === 0 && visibleBreakdowns.length === 0;

  return (
    <PhoneListHead
      className="min-w-0 space-y-4"
      data-testid="reports-page"
      data-period={report.period}
      data-scope={report.scope}
      data-ready={ready ? "true" : undefined}
      data-reports-unified=""
      aria-busy={!ready || undefined}
    >
      <div {...phoneListFlat} data-density="compact">
        <h1 className="sr-only">{t("title")}</h1>
        <div {...phoneListSlot("lead")} className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={t("phone.search")}
            placeholder={t("phone.search")}
            className="min-h-11 ps-9"
          />
        </div>
        <div {...phoneListSlot("actions")} className="flex shrink-0 items-center gap-1">
          {reportExports.length > 0 && (
            <PhoneMoreSheet title={t("title")} label={t("phone.more")}>
              {reportExports.map(({ table, label }) => (
                <a
                  key={table}
                  href={`/api/workspaces/${tenantId}/crm/reports/export?table=${table}&period=${period}`}
                  download
                  data-testid={`phone-report-export-${table}`}
                  className={phoneSheetOption}
                >
                  <Download aria-hidden="true" />
                  {label}
                </a>
              ))}
            </PhoneMoreSheet>
          )}
        </div>
        <div {...phoneListSlot("chips")}>
          <ChipRow
            label={t("period")}
            labelHidden
            className="mx-0 px-0"
            chips={reportPeriods.map((value) => ({
              id: value,
              label: t(`periods.${value}`),
              active: period === value,
              onSelect: () => onPeriod(value),
            }))}
          />
        </div>
        <p data-phone-count {...phoneListSlot("count")} className="sr-only">
          {t(report.scope === "ministry" ? "scopeMinistry" : "scopeOwn")}
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 px-0.5">
        <span data-testid="report-scope-phone"><StatusBadge tone="neutral" label={t(report.scope === "ministry" ? "scopeMinistry" : "scopeOwn")} /></span>
      </div>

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
        {noSearchMatch ? (
          <EmptyState icon={Search} size="compact" title={t("phone.noMatch")} />
        ) : (
          <>
            {visibleStats.length > 0 && (
              <section aria-label={t("phone.summary")} className="min-w-0 space-y-2">
                <h2 className="px-0.5 text-xs font-medium text-muted-foreground">{t("phone.summary")}</h2>
                <ItemGroup
                  aria-label={t("phone.summary")}
                  className="overflow-hidden rounded-[15px] border bg-card"
                  data-testid="report-stats"
                >
                  {visibleStats.map((stat, index) => {
                    const visual = statVisuals[stat.id] ?? { icon: ChartColumn, tone: "slate" as PhoneTone };
                    return (
                      <Fragment key={stat.id}>
                        {index > 0 && <ItemSeparator />}
                        <Item
                          role="listitem"
                          size="sm"
                          className="min-h-14 flex-nowrap rounded-none border-0 px-3.5 py-2.5"
                          data-testid="report-stat"
                          data-metric={stat.id}
                        >
                          <ItemMedia>
                            <AppTile app={{ icon: visual.icon, tone: visual.tone }} className="size-9 rounded-[10px]" />
                          </ItemMedia>
                          <ItemContent className="min-w-0 gap-0.5">
                            <ItemTitle className="w-full min-w-0 truncate text-sm font-medium">{stat.name}</ItemTitle>
                            {stat.target && <ItemDescription className="text-xs line-clamp-1">{stat.target}</ItemDescription>}
                          </ItemContent>
                          <ItemActions className="shrink-0">
                            {stat.value === null ? (
                              <span data-testid="report-hidden"><StatusBadge tone="neutral" label={t("hidden")} /></span>
                            ) : (
                              <span className="text-base font-semibold tabular-nums text-foreground" data-testid="report-value">
                                {stat.value}
                              </span>
                            )}
                          </ItemActions>
                        </Item>
                      </Fragment>
                    );
                  })}
                </ItemGroup>
              </section>
            )}

            {quiet && !needle ? (
              <EmptyState icon={ChartColumn} title={t("empty.title")} description={t("empty.description")} solid headingLevel={2} />
            ) : (
              visibleBreakdowns.length > 0 && (
                <section aria-label={t("phone.breakdowns")} className="min-w-0 space-y-2">
                  <h2 className="px-0.5 text-xs font-medium text-muted-foreground">{t("phone.breakdowns")}</h2>
                  <ItemGroup
                    aria-label={t("phone.breakdowns")}
                    className="overflow-hidden rounded-[15px] border bg-card"
                    data-testid="reports-phone-breakdowns"
                  >
                    {visibleBreakdowns.map((item, index) => {
                      const isOpen = Boolean(expanded[item.id]);
                      return (
                        <Fragment key={item.id}>
                          {index > 0 && <ItemSeparator />}
                          <div role="listitem" className="min-w-0" data-report-breakdown={item.id}>
                            <Item
                              size="sm"
                              className="relative min-h-14 flex-nowrap rounded-none border-0 px-3.5 py-2.5 hover:bg-accent/40"
                            >
                              <ItemMedia>
                                <AppTile app={{ icon: item.icon, tone: item.tone }} className="size-9 rounded-[10px]" />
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
                                <ItemDescription className="text-xs line-clamp-1">{item.description}</ItemDescription>
                              </ItemContent>
                              <ItemActions className="pointer-events-none shrink-0 text-muted-foreground">
                                <ChevronDown className={cn("size-4 transition-transform", isOpen && "rotate-180")} aria-hidden="true" />
                              </ItemActions>
                            </Item>
                            {isOpen && <div className="border-t bg-background px-3 py-3">{item.render()}</div>}
                          </div>
                        </Fragment>
                      );
                    })}
                  </ItemGroup>
                </section>
              )
            )}
          </>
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
    </PhoneListHead>
  );
}
