/** Derived from Shadcn UI Kit item list-block6 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { MemberInitials } from "@/components/communities/member-initials";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Trophy } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { eventCard } from "@/components/events/visitor-event";
import { InitialsCircle } from "@/components/initials-circle";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { leaderboardPeriods, leaderShare, type LeaderboardPeriod } from "@/lib/community-points-view";

export type LeaderboardEntry = { userId: string; name: string; points: number; level: number; href: string; self: boolean };

/**
 * The leaderboard (kit `list-block6`, approved 5 Dec 2026): a card with the period toggle in its header and one ranked row per member (rank, initials,
 * name, level, points and a bar relative to the leader). Phones, and the member screen at every width, show the founder's drawing instead (podium, then plain rows). The server already left out hidden and former
 * members and lists the top 100; `periodHref` is the page link the period is appended to (the server reads the period, so changing it navigates).
 */
export function PointsLeaderboard({ entries, period, periodHref }: { entries: LeaderboardEntry[];
  /** The ministry's Points page gives both and gets the period card on wide screens; without them the drawn list shows at every width. */
  period?: LeaderboardPeriod; /** The page link without the period value, e.g. `/workspaces/x/communities/y/points?tab=leaderboard&period=`. */ periodHref?: string }) {
  const t = useTranslations("CommunityPoints.leaderboard"), p = useTranslations("CommunityPoints"), format = useFormatter(), router = useRouter();
  const top = entries[0]?.points ?? 0;
  // The first three stand on a podium, second, first, third, once three people are listed.
  const podium = entries.length >= 3 ? [1, 0, 2].map((index) => ({ entry: entries[index], place: index + 1 })) : [];
  const person = (entry: LeaderboardEntry) => entry.name.trim() || t("unnamed");
  // Drawn: the podium on the page itself, then the others in one card; no period choice.
  const phone = entries.length === 0 ? <div className={cn(eventCard, "p-4")}><EmptyState icon={Trophy} title={t("empty")} size="compact" /></div> : <>
    {podium.length > 0 && <ol className="grid grid-cols-3 items-end gap-2" data-podium="">
      {podium.map(({ entry, place }) => <li key={entry.userId} className="min-w-0">
        <Link href={entry.href} prefetch={false} aria-label={t("viewProfileOf", { name: person(entry) })} className="flex min-w-0 flex-col items-center gap-1 rounded-xl text-center outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <InitialsCircle name={person(entry)} className={place === 1 ? "size-18 text-xl" : "size-14"} />
          <span className="w-full truncate text-sm font-semibold">{entry.self ? t("you") : person(entry)}</span>
          <span className="text-muted-foreground text-xs tabular-nums">{format.number(entry.points)}</span>
          <span className={cn("bg-muted flex w-full justify-center rounded-t-2xl pt-3 text-xl font-bold tabular-nums", place === 1 ? "h-22" : place === 2 ? "h-16" : "h-12")}>{format.number(place)}</span>
        </Link>
      </li>)}
    </ol>}
    {entries.length > podium.length && <ol className={cn(eventCard, "relative")} aria-label={t("label")} start={podium.length + 1}>
      {entries.slice(podium.length).map((entry, index) => <li key={entry.userId} className={cn("border-b border-[var(--hv-row-line)] last:border-b-0", entry.self && "bg-primary/10")} data-self={entry.self || undefined}>
        <Link href={entry.href} prefetch={false} aria-label={t("viewProfileOf", { name: person(entry) })} className="flex min-h-16 items-center gap-3 px-4 py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
          <span className="text-muted-foreground w-5 shrink-0 text-center text-sm font-semibold tabular-nums">{format.number(podium.length + index + 1)}</span>
          <InitialsCircle name={person(entry)} className="size-10" />
          <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{entry.self ? t("you") : person(entry)}</span><span className="text-muted-foreground block text-xs">{p("level", { level: entry.level })}</span></span>
          <span className="shrink-0 text-sm font-bold tabular-nums">{format.number(entry.points)}</span>
        </Link>
      </li>)}
    </ol>}
  </>;
  const drawn = <div className="space-y-3" data-leaderboard-drawn="">{phone}</div>;
  if (!period || !periodHref) return <div data-testid="points-leaderboard">{drawn}</div>;
  return <div data-testid="points-leaderboard"><Card className="gap-2 max-lg:hidden">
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
            const name = person(entry), share = leaderShare(entry.points, top);
            return <li key={entry.userId} className="flex items-center gap-3 py-3" data-self={entry.self || undefined}>
              <span className="text-muted-foreground w-6 shrink-0 text-xs tabular-nums">{format.number(index + 1)}</span>
              <Avatar className="rounded-md after:rounded-md"><AvatarFallback className="rounded-md text-xs font-medium" aria-hidden="true"><MemberInitials name={entry.name} /></AvatarFallback></Avatar>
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
  </Card>
  <div className="lg:hidden">{drawn}</div></div>;
}
