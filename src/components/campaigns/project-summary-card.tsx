/** Derived from Shadcn UI Kit item todo-app4 (premium), registry retrieved 2026-12-18, approved 2026-12-18 (project screens): the header's markup and classes, composed with the shared Card, Badge and Progress. Local changes: docs/ui-sources.md. */
"use client";
import { LayersIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { openProjectTab } from "@/components/campaigns/project-tabs";
import { Progress } from "@/components/ui/progress";
import { initials } from "@/lib/volunteer-roster-ui";

/** The project at a glance: the kit's header (logo tile, title, team avatar group), then status and progress. The name is the page's h1. */
export function ProjectSummaryCard({ name, type, status, done, total, showProgress = true, progressLabel, activeLabel, people, moreLabel, viewTeamLabel, teamEnabled, action, progress = true }: {
  name: string; type: string; status: string; activeLabel: string; done: number; total: number; /** Off with the tasks tool: no progress bar. */ showProgress?: boolean; progressLabel: string; people: string[]; moreLabel: string | null; viewTeamLabel: string; teamEnabled: boolean;
  /** A button beside the status (Restore on an archived project). */ action?: React.ReactNode;
  /** False where the tasks are not readable: no bar that would claim "0 of 0". */ progress?: boolean;
}) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  const avatars = <AvatarGroup>
    {people.map((person, index) => <Avatar key={index}><AvatarFallback className="text-xs">{initials(person)}</AvatarFallback></Avatar>)}
    {moreLabel && <AvatarGroupCount className="text-xs">{moreLabel}</AvatarGroupCount>}
  </AvatarGroup>;
  return <Card className="gap-0 overflow-hidden py-0" data-project-summary="">
    <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-6">
      <div className="flex items-center gap-2"><Badge variant={status === activeLabel ? "default" : "secondary"} data-project-status="">{status}</Badge>{action}</div>
      <span className="text-muted-foreground text-sm">{type}</span>
    </div>
    <header className="flex shrink-0 flex-col gap-4 px-4 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
          <LayersIcon className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 data-phone-keep="" className="break-words text-lg font-semibold">{name}</h1>
        </div>
      </div>
    </header>
    {progress && (showProgress || people.length > 0) && <div className="space-y-2 border-t px-4 py-4 sm:px-6">
      {showProgress && total > 0 && <Progress value={percent} aria-label={progressLabel} />}
      <div className="flex items-center justify-between gap-3">
        {showProgress ? <p className="min-w-0 text-xs text-muted-foreground tabular-nums">{progressLabel}</p> : <span />}
        {people.length > 0 && (teamEnabled
          ? <button type="button" aria-label={viewTeamLabel} onClick={() => openProjectTab("team")} className="-my-3 flex min-h-11 shrink-0 items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{avatars}</button>
          : <div className="shrink-0">{avatars}</div>)}
      </div>
    </div>}
  </Card>;
}
