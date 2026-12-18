/** Derived from Shadcn UI Kit item todo-app4 (premium), registry retrieved 2026-12-18, approved 2026-12-18 (project screens): the header's markup and classes, composed with the shared Card, Badge and Progress. Local changes: docs/ui-sources.md. */
"use client";
import { LayersIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { initials } from "@/lib/volunteer-roster-ui";

/** The project at a glance: the kit's header (logo tile, title, team avatar group), then status and progress. The name is the page's h1. */
export function ProjectSummaryCard({ name, type, status, done, total, progressLabel, people, moreLabel, moreNames }: {
  name: string; type: string; status: string; done: number; total: number; progressLabel: string; people: string[]; moreLabel: string | null; moreNames: string;
}) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return <TooltipProvider><Card className="gap-0 overflow-hidden py-0" data-project-summary="">
    <header className="flex shrink-0 flex-col gap-4 border-b px-4 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <div className="bg-primary text-primary-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
          <LayersIcon className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <h1 className="break-words text-lg font-semibold">{name}</h1>
          <p className="text-muted-foreground text-sm">{type}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        <Badge variant="secondary">{status}</Badge>
        {people.length > 0 && <AvatarGroup>
          {people.map((person, index) => (
            <Tooltip key={index}>
              <TooltipTrigger asChild><Avatar><AvatarFallback className="text-xs">{initials(person)}</AvatarFallback></Avatar></TooltipTrigger>
              <TooltipContent>{person || initials(null)}</TooltipContent>
            </Tooltip>
          ))}
          {moreLabel && <Tooltip>
            <TooltipTrigger asChild><AvatarGroupCount className="text-xs">{moreLabel}</AvatarGroupCount></TooltipTrigger>
            <TooltipContent>{moreNames}</TooltipContent>
          </Tooltip>}
        </AvatarGroup>}
      </div>
    </header>
    <div className="space-y-2 px-4 py-4 sm:px-6">
      <Progress value={percent} aria-label={progressLabel} />
      <p className="text-xs text-muted-foreground tabular-nums">{progressLabel}</p>
    </div>
  </Card></TooltipProvider>;
}
