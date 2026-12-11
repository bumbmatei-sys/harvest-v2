/** Derived from Shadcn UI Kit item stat-card12 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ChallengePhase } from "@/lib/community-points-view";

/** The status badges of a challenge (kit `stat-card12` header badge, approved 5 Dec 2026): the phase with a dot (green while active), then your standing. */
export function ChallengeBadges({ phase, standing }: { phase: ChallengePhase; standing: "completed" | "joined" | "open" }) {
  const t = useTranslations("CommunityPoints.challenges");
  return <>
    <Badge variant="outline" className="gap-1.5 font-normal"><span aria-hidden="true" className={cn("size-1.5 rounded-full", phase === "active" ? "bg-success" : "bg-muted-foreground")} />{t(`phase.${phase}`)}</Badge>
    {standing !== "open" && <Badge variant={standing === "completed" ? "default" : "secondary"}>{t(`standing.${standing}`)}</Badge>}
  </>;
}
