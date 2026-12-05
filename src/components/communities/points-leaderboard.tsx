/** Derived from Shadcn UI Kit item list-block6 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Trophy } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { memberInitials } from "@/lib/community-members";
import { leaderboardPeriods, leaderShare, type LeaderboardPeriod } from "@/lib/community-points-view";

export type LeaderboardEntry = { userId: string; name: string; points: number; level: number; href: string; self: boolean };

/**
 * The leaderboard (kit `list-block6`, approved 5 Dec 2026): a card with the period toggle in its header and one ranked row per member (rank, initials,
 * name, level, points and a bar relative to the leader). The same rows on phones, no label/value cards. The server already left out hidden and former
 * members and lists the top 100; `periodHref` is the page link the period is appended to (the server reads the period, so changing it navigates).
 */
export function PointsLeaderboard({ entries, period, periodHref }: { entries: LeaderboardEntry[]; period: LeaderboardPeriod; /** The page link without the period value, e.g. `/communities/x/points?tab=leaderboard&period=`. */ periodHref: string }) {
  const t = useTranslations("CommunityPoints.leaderboard"), p = useTranslations("CommunityPoints"), format = useFormatter(), router = useRouter();
  const top = entries[0]?.points ?? 0;
  return <Card className="gap-2 shadow-soft!" data-testid="points-leaderboard">
    <CardHeader className="items-center">
      <CardTitle><h2 className="text-base font-semibold">{t("label")}</h2></CardTitle>
      <CardAction>
        <ToggleGroup type="single" variant="outline" size="sm" spacing={0} value={period} aria-label={p("periods.label")}
          onValueChange={(value) => { const next = leaderboardPeriods.find((id) => id === value); if (next && next !== period) router.push(`${periodHref}${next}`); }}>
          {leaderboardPeriods.map((id) => <ToggleGroupItem key={id} value={id} aria-label={p(`periods.${id}`)} className="min-h-11 min-w-11 px-3 lg:min-h-8 lg:min-w-0">{p(`periods.short.${id}`)}</ToggleGroupItem>)}
        </ToggleGroup>
      </CardAction>
    </CardHeader>
    <CardContent>
      {entries.length === 0 ? <EmptyState icon={Trophy} title={t("empty")} size="compact" />
        : <ol className="divide-y" aria-label={t("label")}>
          {entries.map((entry, index) => {
            const name = entry.name.trim() || t("unnamed"), share = leaderShare(entry.points, top);
            return <li key={entry.userId} className="flex items-center gap-3 py-3" data-self={entry.self || undefined}>
              <span className="text-muted-foreground w-6 shrink-0 text-xs tabular-nums">{format.number(index + 1)}</span>
              <Avatar className="rounded-md after:rounded-md"><AvatarFallback className="rounded-md text-xs font-medium" aria-hidden="true">{memberInitials(entry.name)}</AvatarFallback></Avatar>
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Link href={entry.href} prefetch={false} aria-label={t("viewProfileOf", { name })} className="flex min-h-11 min-w-0 flex-col justify-center rounded-sm outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:min-h-0">
                    <span className="flex min-w-0 items-center gap-2"><span className="truncate text-sm font-medium">{name}</span>{entry.self && <Badge variant="secondary">{t("you")}</Badge>}</span>
                    <span className="text-muted-foreground text-xs">{p("level", { level: entry.level })}</span>
                  </Link>
                  <p className="shrink-0 text-right text-sm font-medium tabular-nums">{p("points", { count: entry.points })}</p>
                </div>
                <Progress value={share} className="h-1.5" aria-label={t("share", { name, points: format.number(entry.points) })} />
              </div>
            </li>;
          })}
        </ol>}
    </CardContent>
  </Card>;
}
