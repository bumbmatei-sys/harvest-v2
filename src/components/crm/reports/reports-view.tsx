"use client";

import { useEffect, useRef, useState } from "react";
import { ChartColumn, Info, RotateCw, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ListSearch } from "@/components/list-search";
import { EmptyState } from "@/components/empty-state";
import { ReportBarsCard } from "@/components/charts/lazy-charts";
import { ReportPeriodTabs } from "@/components/crm/reports/report-period-tabs";
import { ReportExportButton } from "@/components/crm/reports/report-export-button";
import { ReportPhoneBar, type ReportExport } from "@/components/crm/reports/report-phone-bar";
import { ReportsPhoneUnified, type ReportLinks } from "@/components/crm/reports/reports-phone-unified";
import { ReportStagesCard } from "@/components/crm/reports/report-stages-card";
import { ReportStatCards, type ReportStat } from "@/components/crm/reports/report-stat-cards";
import { useUnifiedPhone } from "@/hooks/use-unified-phone";
import { useHydrated } from "@/hooks/use-hydrated";
import { usePipelinesOn } from "@/components/crm/people-features";
import { Skeleton } from "@/components/ui/skeleton";
import { adsVisible } from "@/lib/navigation";
import { reportSources, type ReportPeriod } from "@/lib/crm-reports";
import type { CrmReport } from "@/server/crm-reports";

type State = { report: CrmReport; loading: boolean; failed: boolean };

/**
 * CRM reports: read-only aggregates. Every figure comes from the reports route; a figure the server withheld (fewer than 5) arrives as null and is
 * shown as "Fewer than 5", never as zero. The period changes with one request; nothing else is sent.
 */
export function ReportsView({ tenantId, initial, links = { giving: null, projects: null } }: { tenantId: string; initial: CrmReport; links?: ReportLinks }) {
  const t = useTranslations("CrmReports"), format = useFormatter();
  const unifiedPhone = useUnifiedPhone();
  // With Pipelines off the report says nothing about journey cards.
  const pipelines = usePipelinesOn();
  const hydrated = useHydrated();
  const [period, setPeriod] = useState<ReportPeriod>(initial.period), [state, setState] = useState<State>({ report: initial, loading: false, failed: false });
  // The last (period, attempt) fetched; the server already rendered the first one. Keyed rather than a "first run" flag, so a repeated mount effect
  // (React StrictMode in development) does not refetch and dim a page that is already showing the right report.
  const [attempt, setAttempt] = useState(0), fetched = useRef(`${initial.period}:0`);
  useEffect(() => {
    const key = `${period}:${attempt}`;
    if (fetched.current === key) return;
    fetched.current = key;
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, failed: false }));
    fetch(`/api/workspaces/${tenantId}/crm/reports?period=${period}`, { cache: "no-store", signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error(String(response.status)); return response.json() as Promise<CrmReport>; })
      .then((report) => setState({ report, loading: false, failed: false }))
      .catch((error: unknown) => { if ((error as { name?: string })?.name !== "AbortError") setState((previous) => ({ ...previous, loading: false, failed: true })); });
    return () => controller.abort();
  }, [period, attempt, tenantId]);

  // Ready only when the shown report is the selected period and no load is running: right after a period change the old report is still on screen
  // until the fetch starts, and it must not count as ready then.
  const ready = !state.loading && (state.report.period === period || state.failed);
  const { report } = state, { deals, tasks, contacts } = report, stages = pipelines ? report.stages : undefined, canExport = report.scope === "ministry";
  // Phones: the card buttons are hidden and every export sits in the top row's More menu.
  const exportAction = (table: "deals" | "tasks" | "sources" | "stages", label: string) => canExport ? <span className="max-lg:hidden"><ReportExportButton tenantId={tenantId} table={table} period={period} label={label} /></span> : undefined;
  const phoneExports: ReportExport[] = !canExport ? [] : [...(pipelines ? [{ table: "deals", label: t("deals.title") } as const] : []), { table: "tasks", label: t("tasks.title") },
    ...(contacts ? [{ table: "sources", label: t("sources.title") } as const] : []), ...(stages ? [{ table: "stages", label: t("stages.title") } as const] : [])];
  const choosePeriod = (next: ReportPeriod) => { setState((previous) => ({ ...previous, failed: false })); setPeriod(next); };
  const num = (value: number | null) => value === null ? null : format.number(value);
  const dateTime = (value: string, options: { dateStyle?: "medium"; timeStyle?: "short" }) => format.dateTime(new Date(value), { timeZone: report.timeZone, ...options });
  const conversion = deals.created === 0 ? "–" : deals.conversionPercent === null ? null : `${format.number(deals.conversionPercent, { maximumFractionDigits: 1 })}%`;
  const allStats: ReportStat[] = [
    { id: "deals", name: t("cards.dealsCreated"), description: t("cards.dealsCreatedHelp"), value: num(deals.created), color: "bg-chart-1" },
    { id: "conversion", name: t("cards.conversion"), description: t("cards.conversionHelp"), value: conversion, color: "bg-chart-2", ratio: deals.conversionPercent === null ? 0 : deals.conversionPercent / 100,
      target: deals.won !== null && deals.created !== null ? t("cards.conversionOf", { won: format.number(deals.won), created: format.number(deals.created) }) : undefined },
    { id: "completed", name: t("cards.tasksCompleted"), description: t("cards.tasksCompletedHelp"), value: num(tasks.completed), color: "bg-chart-3" },
    { id: "overdue", name: t("cards.overdue"), description: t("cards.overdueHelp"), value: num(tasks.overdue), color: "bg-chart-4", ratio: tasks.overdue !== null && tasks.open ? tasks.overdue / tasks.open : 0,
      target: tasks.open !== null ? t("cards.overdueOf", { open: format.number(tasks.open) }) : undefined },
    ...(contacts ? [
      { id: "contacts", name: t("cards.contactsAdded"), description: t("cards.contactsAddedHelp"), value: num(contacts.added), color: "bg-chart-5" },
      { id: "withDeal", name: t("cards.contactsWithDeal"), description: t("cards.contactsWithDealHelp"), value: num(contacts.withDeal), color: "bg-chart-1", ratio: contacts.withDeal !== null && contacts.added ? contacts.withDeal / contacts.added : 0,
        target: contacts.added !== null ? t("cards.withDealOf", { count: format.number(contacts.added) }) : undefined },
    ] satisfies ReportStat[] : []),
  ];
  const stats = pipelines ? allStats : allStats.filter((stat) => !["deals", "conversion", "withDeal"].includes(stat.id));
  const quiet = (!pipelines || deals.created === 0) && tasks.completed === 0 && tasks.open === 0 && (!contacts || contacts.added === 0);
  // Ads are hidden until after launch: their row shows only where a person already came from one.
  const sources = contacts ? reportSources.map((source) => contacts.sources.find((row) => row.source === source)!).filter((row) => row.source !== "ad_lead" || adsVisible || Boolean(row.added) || Boolean(row.withDeal)) : [];
  const [query, setQuery] = useState("");

  // Desktop: the phone's report search, over the report cards shown here.
  const needle = query.trim().toLowerCase(), matches = (id: "deals" | "tasks" | "sources" | "stages") => !needle || `${t(`${id}.title`)} ${t.has(`${id}.description`) ? t(`${id}.description`, { pipelines: pipelines ? "on" : "off" }) : ""}`.toLowerCase().includes(needle);

  const nothingShown = Boolean(needle) && ![pipelines && matches("deals"), matches("tasks"), contacts && matches("sources"), stages && matches("stages")].some(Boolean);

  if (unifiedPhone) {
    return (
      <ReportsPhoneUnified
        tenantId={tenantId}
        report={report}
        period={period}
        ready={ready}
        failed={state.failed}
        stats={stats}
        sources={sources}
        quiet={quiet}
        exports={phoneExports}
        links={links}
        onPeriod={choosePeriod}
        onRetry={() => setAttempt((count) => count + 1)}
      />
    );
  }

  // The first HTML cannot know the screen size: on the unified phone it shows a placeholder, never the wider report the list replaces.
  return <>
  {!hydrated && <div className="hidden space-y-3 [[data-unified-phone]_&]:max-lg:block" aria-hidden="true" data-reports-loading=""><Skeleton className="h-11 w-full" /><Skeleton className="h-24 w-full" /></div>}
  <div className="flex flex-col gap-6 [[data-unified-phone]_&]:max-lg:hidden" data-testid="reports-page" data-period={report.period} data-scope={report.scope} data-ready={ready ? "true" : undefined} aria-busy={!ready || undefined}>
    <header className="flex flex-wrap items-end justify-start gap-x-6 gap-y-3 max-lg:sr-only">
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-center gap-2.5 text-page-title font-semibold tracking-tight">{t("title")}
          <Popover><PopoverTrigger asChild><Button type="button" variant="ghost" size="icon" className="-ms-1 size-11 text-muted-foreground" aria-label={t("about")}><Info aria-hidden="true" /></Button></PopoverTrigger>
            <PopoverContent align="start" aria-label={t("about")} className="w-80 text-sm font-normal tracking-normal text-muted-foreground" data-testid="report-about">{t("footer.small")} {t("footer.cases")}{contacts && ` ${t("footer.sources")}`}</PopoverContent></Popover>
          {report.scope !== "ministry" && <Badge variant="secondary" className="rounded-md" data-testid="report-scope">{t("scopeOwn")}</Badge>}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-3 max-lg:hidden">
        <ListSearch className="w-60" value={query} onChange={setQuery} label={t("phone.searchLabel")} placeholder={t("phone.search")} />
        <ReportPeriodTabs value={period} onValueChange={choosePeriod} /></div>
    </header>
    <ReportPhoneBar tenantId={tenantId} period={period} onPeriod={choosePeriod} exports={phoneExports}
      scope={report.scope !== "ministry" ? <Badge variant="secondary" className="rounded-md" data-testid="report-scope-phone">{t("scopeOwn")}</Badge> : null} />
    {state.failed && <Alert variant="destructive" data-testid="reports-error"><AlertDescription className="flex flex-wrap items-center gap-3">{t("error.message")}
      <Button type="button" variant="outline" size="responsive" onClick={() => setAttempt((count) => count + 1)}><RotateCw aria-hidden="true" />{t("error.retry")}</Button></AlertDescription></Alert>}
    <div className={ready ? "flex flex-col gap-6" : "flex flex-col gap-6 opacity-60 transition-opacity"}>
      <ReportStatCards stats={stats} columns={contacts ? 3 : 4} />
      {quiet ? <EmptyState icon={ChartColumn} illustration="emptyChart" title={t("empty.title")} description={t("empty.description", { pipelines: pipelines ? "on" : "off" })} solid headingLevel={2} />
        : nothingShown ? <EmptyState icon={Search} title={t("phone.noMatch")} solid headingLevel={2} action={<Button type="button" variant="outline" className="min-h-11" onClick={() => setQuery("")}>{t("clearSearch")}</Button>} /> : <div className="grid grid-cols-1 gap-4 xl:grid-cols-2 lg:gap-6">
        {pipelines && matches("deals") && <ReportBarsCard helper id="deals" title={t("deals.title")} description={t("deals.description")} caption={t("chart.deals")} keyHeader={t("deals.outcome")}
          rows={(["won", "open", "lost"] as const).map((key) => ({ key, label: t(`deals.${key}`), values: { count: deals[key] } }))} series={[{ key: "count", label: t("deals.count"), color: "var(--chart-1)" }]} action={exportAction("deals", t("deals.title"))} />}
        {/* Without Pipelines there is no card beside it, so it takes the whole row. */}
        {matches("tasks") && <div className={pipelines ? "contents" : "xl:col-span-2"}>
          <ReportBarsCard helper id="tasks" title={t("tasks.title")} description={t("tasks.description")} caption={t("chart.tasks")} keyHeader={t("tasks.status")}
            rows={[{ key: "overdue", label: t("tasks.overdue"), values: { count: tasks.overdue } }, { key: "onTime", label: t("tasks.onTime"), values: { count: tasks.onTime } }]} series={[{ key: "count", label: t("tasks.count"), color: "var(--chart-4)" }]} action={exportAction("tasks", t("tasks.title"))} />
        </div>}
        {contacts && matches("sources") && <div className="xl:col-span-2"><ReportBarsCard helper id="sources" title={t("sources.title")} description={t("sources.description")} caption={t("chart.sources")} keyHeader={t("sources.source")}
          rows={sources.map((row) => ({ key: row.source, label: t(`sources.${row.source}`), values: { added: row.added, ...(pipelines ? { withDeal: row.withDeal } : {}) } }))}
          series={[{ key: "added", label: t("sources.added"), color: "var(--chart-1)" }, ...(pipelines ? [{ key: "withDeal", label: t("sources.withDeal"), color: "var(--chart-2)" }] : [])]} action={exportAction("sources", t("sources.title"))} /></div>}
        {stages && matches("stages") && <div className="xl:col-span-2"><ReportStagesCard pairs={stages.pairs} trackedFrom={stages.trackedFrom} timeZone={report.timeZone} action={exportAction("stages", t("stages.title"))} /></div>}
      </div>}
    </div>
    <footer className="flex flex-col gap-1 text-xs text-muted-foreground" data-testid="report-footer">
      <p>{t("footer.line", { start: dateTime(report.window.start, { dateStyle: "medium" }), end: dateTime(report.window.end, { dateStyle: "medium" }), time: dateTime(report.generatedAt, { timeStyle: "short" }), zone: report.timeZone })}</p>
    </footer>
  </div>
  </>;
}
