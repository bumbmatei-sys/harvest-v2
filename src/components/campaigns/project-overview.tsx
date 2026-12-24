"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Info, CalendarDays, ChevronRight, CircleCheck, Flag, HandCoins, UsersRound } from "lucide-react";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { ProjectMetricCard } from "@/components/campaigns/project-metric-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export type OverviewTile = { id: "tasks" | "team" | "raised" | "events"; value: string; of?: string; percent?: number | null };
export type OverviewEvent = { id: string; title: string; startsAt: string; timeZone: string };
export type OverviewMilestone = { id: string; title: string; dueDate: string | null; department: string; tasks: number; tasksDone: number };

const tiles = { tasks: { icon: CircleCheck, tab: "tasks", label: "tasksDone" }, team: { icon: UsersRound, tab: "team", label: "teamMembers" }, raised: { icon: HandCoins, tab: "budget", label: "fundsRaised" }, events: { icon: CalendarDays, tab: null, label: "upcomingEvents" } } as const;

/**
 * The project's Overview: four tappable stat tiles (each opens its tab, the events tile a sheet), the upcoming milestones with date boxes (each opens a
 * sheet with a button to Tasks) and the project details. Tiles whose tab the person cannot read do nothing.
 */
export function ProjectOverview({ tiles: figures, events, milestones, showMilestones, description, lead, tabs }: {
  tiles: OverviewTile[]; events: OverviewEvent[] | null; milestones: OverviewMilestone[]; showMilestones: boolean; description: string; lead: string; tabs: string[];
}) {
  const t = useTranslations("CampaignProject"), format = useFormatter();
  const [sheet, setSheet] = useState<"events" | { milestone: OverviewMilestone } | null>(null);
  const day = (value: string) => new Date(`${value}T12:00:00Z`);
  const open = sheet !== null, milestone = sheet && typeof sheet === "object" ? sheet.milestone : null;
  return <>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-project-metrics="">
      {figures.map((figure) => {
        const meta = tiles[figure.id], enabled = figure.id === "events" ? events !== null : tabs.includes(meta.tab ?? "");
        const card = <ProjectMetricCard data-metric={figure.id} label={t(meta.label)} icon={meta.icon} value={figure.value} of={figure.of} percent={figure.percent} />;
        return enabled
          ? <button key={figure.id} type="button" className="flex min-h-11 rounded-xl text-start outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" aria-label={t("tileLabel", { label: t(meta.label), value: figure.of ? `${figure.value} ${figure.of}` : figure.value })}
            onClick={() => figure.id === "events" ? setSheet("events") : openProjectTab(meta.tab!)}>{card}</button>
          : <div key={figure.id} className="flex">{card}</div>;
      })}
    </div>
    {showMilestones && <Card data-project-milestones=""><CardHeader><CardTitle><h2 className="flex items-center gap-2 text-base font-semibold"><Flag className="size-4 text-muted-foreground" aria-hidden="true" />{t("upcomingMilestones")}</h2></CardTitle></CardHeader><CardContent className="px-2">
      {milestones.length ? <ItemGroup>{milestones.map((entry) => <div key={entry.id} role="listitem"><Item size="sm" asChild>
        <button type="button" className="w-full text-start" onClick={() => setSheet({ milestone: entry })}>
          <ItemMedia className="size-11 flex-col rounded-lg border bg-muted text-xs leading-none tabular-nums" data-date-box="">
            {entry.dueDate ? <><b className="text-xs font-semibold uppercase text-muted-foreground">{format.dateTime(day(entry.dueDate), { month: "short", timeZone: "UTC" })}</b><span className="text-base font-semibold">{day(entry.dueDate).getUTCDate()}</span></> : <Flag className="size-4" aria-hidden="true" />}
          </ItemMedia>
          <ItemContent><ItemTitle className="break-words">{entry.title}</ItemTitle><ItemDescription>{entry.department}</ItemDescription></ItemContent>
          <ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions>
        </button></Item></div>)}</ItemGroup> : <p className="px-2 py-3 text-sm text-muted-foreground">{t("noMilestones")}</p>}
    </CardContent></Card>}
    <Card data-project-details=""><CardHeader><CardTitle><h2 className="flex items-center gap-2 text-base font-semibold"><Info className="size-4 text-muted-foreground" aria-hidden="true" />{t("details")}</h2></CardTitle></CardHeader><CardContent className="space-y-2">
      <p className="whitespace-pre-wrap break-words text-sm">{description || t("noDescription")}</p>
      <p className="text-xs text-muted-foreground">{t("leadLine", { name: lead })}</p>
    </CardContent></Card>

    <Sheet open={open} onOpenChange={(next) => { if (!next) setSheet(null); }}>
      <SheetContent fit side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-2xl pb-6" data-project-sheet="">
        {sheet === "events" && <>
          <SheetHeader><SheetTitle>{t("eventsSheet")}</SheetTitle><SheetDescription className="sr-only">{t("eventsSheet")}</SheetDescription></SheetHeader>
          <div className="space-y-1 px-4">{events?.length ? <ItemGroup>{events.map((event) => <div key={event.id} role="listitem"><Item size="sm"><ItemContent>
            <ItemTitle className="break-words">{event.title}</ItemTitle>
            <ItemDescription>{format.dateTime(new Date(event.startsAt), { dateStyle: "medium", timeStyle: "short", timeZone: event.timeZone })}</ItemDescription></ItemContent></Item></div>)}</ItemGroup>
            : <p className="text-sm text-muted-foreground">{t("noEvents")}</p>}</div>
        </>}
        {milestone && <>
          <SheetHeader><SheetTitle className="break-words">{milestone.title}</SheetTitle><SheetDescription className="sr-only">{t("milestone")}</SheetDescription></SheetHeader>
          <dl className="space-y-2 px-4 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("dueOn")}</dt><dd className="tabular-nums">{milestone.dueDate ? format.dateTime(day(milestone.dueDate), { dateStyle: "medium", timeZone: "UTC" }) : t("noDate")}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("department")}</dt><dd className="text-end">{milestone.department}</dd></div>
            {milestone.tasks > 0 && <div className="flex justify-between gap-3"><dt className="text-muted-foreground">{t("tasksDone")}</dt><dd className="tabular-nums">{t("tasksOfMilestone", { done: milestone.tasksDone, total: milestone.tasks })}</dd></div>}
          </dl>
          {tabs.includes("tasks") && <div className="px-4"><Button type="button" className="min-h-11 w-full" onClick={() => { setSheet(null); openProjectTab("tasks"); }}>{t("viewTasks")}</Button></div>}
        </>}
      </SheetContent>
    </Sheet>
  </>;
}
