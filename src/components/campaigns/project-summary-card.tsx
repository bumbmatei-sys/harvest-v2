/** Derived from Shadcn UI Kit item todo-app4 (premium), registry retrieved 2026-12-18, approved 2026-12-18 (project screens): the header's logo tile, title and team avatar group, composed with the shared Card, Badge and Progress. Local changes: docs/ui-sources.md. */
import { Flag } from "lucide-react";
import { Avatar, AvatarFallback, AvatarGroup, AvatarGroupCount } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { initials } from "@/lib/volunteer-roster-ui";

/** The project at a glance: status, name, type, progress and the people on it. The name is the page's h1. */
export function ProjectSummaryCard({ name, type, status, done, total, progressLabel, people, moreLabel }: {
  name: string; type: string; status: string; done: number; total: number; progressLabel: string; people: string[]; moreLabel: string | null;
}) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return <Card className="gap-3 py-4" data-project-summary="">
    <CardContent className="space-y-3 px-4">
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Flag className="size-5" aria-hidden="true" /></div>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-lg font-semibold">{name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><Badge variant="secondary">{status}</Badge><span>{type}</span></div>
        </div>
        {people.length > 0 && <AvatarGroup className="shrink-0 max-sm:hidden">
          {people.map((person) => <Avatar key={person} size="sm"><AvatarFallback className="text-xs">{initials(person)}</AvatarFallback></Avatar>)}
          {moreLabel && <AvatarGroupCount className="text-xs">{moreLabel}</AvatarGroupCount>}
        </AvatarGroup>}
      </div>
      <div className="space-y-2">
        <Progress value={percent} aria-label={progressLabel} />
        <p className="text-xs text-muted-foreground tabular-nums">{progressLabel}</p>
      </div>
    </CardContent>
  </Card>;
}
