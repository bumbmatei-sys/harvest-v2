/** Derived from Shadcn UI Kit item stat-card12 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (C19 member points screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useRemembered } from "@/hooks/use-remembered";
import { useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { MoreHorizontal, Plus, Search, Settings2, Trophy, X } from "lucide-react";
import { ChipRow } from "@/components/discover/discover-chips";
import { EmptyState } from "@/components/empty-state";
import { NewChallengeDialog, PointsSettingsDialog, type PointsSettingsValue, type PointsTarget } from "@/components/communities/points-host-dialogs";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { ChallengeBadges } from "@/components/communities/challenge-badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Progress } from "@/components/ui/progress";
import { challengeFilters, challengePercent, challengePhase, challengeStanding, filterChallenges, type ChallengeFilter, type ChallengeRow } from "@/lib/community-points-view";

/**
 * The challenges list (rows follow kit `stat-card12`, approved 5 Dec 2026: title with status badges, the goal and dates, then the progress line): on phones one toolbar row (search, add and more for hosts), then filter pills, then the count, then the rows; on wide screens the
 * same controls in one row. `base` is the points page the rows belong to (member or ministry side); rows link to the challenge's own screen below it. Hosts get "New challenge" and the points settings; members get neither control.
 */
export function ChallengeList({ base, challenges, now, host, target, settings, shell = false }: {
  base: string; challenges: ChallengeRow[]; now: number; host: boolean; target: PointsTarget; settings: PointsSettingsValue;
  /** In the ministry shell the phone top bar holds the settings button, so the ⋯ menu is left to wide screens. */
  shell?: boolean;
}) {
  const t = useTranslations("CommunityPoints.challenges"), d = useTranslations("CommunityPoints.detail"), h = useTranslations("CommunityPoints.host"), format = useFormatter();
  const [query, setQuery] = useRemembered<string>("search", ""), [filter, setFilter] = useRemembered<ChallengeFilter>("filter", "all", challengeFilters), [creating, setCreating] = useState(false), [editing, setEditing] = useState(false);
  const shown = filterChallenges(challenges, filter, query, now);
  const day = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium" });
  return <div className="space-y-3" data-testid="challenge-list">
    <div className="flex items-center gap-2">
      {/* Phones: the shared phone search pill (globals.css, `data-phone-pill-search`, the same rule as the phone list header's search). */}
      <form role="search" data-phone-pill-search="" className="min-w-0 flex-1" onSubmit={(event) => event.preventDefault()}>
        <InputGroup className="min-h-11 lg:min-h-9 lg:rounded-md lg:bg-card lg:shadow-search!">
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput type="search" aria-label={t("search")} placeholder={t("search")} value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} />
          {query && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-xs" className="size-11 lg:size-6" aria-label={t("search")} onClick={() => setQuery("")}><X aria-hidden="true" /></InputGroupButton></InputGroupAddon>}
        </InputGroup>
      </form>
      {host && <>
        <PhoneRoundButton label={h("new")} className="lg:hidden" onClick={() => setCreating(true)}><Plus aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
        <Button className="hidden lg:inline-flex" onClick={() => setCreating(true)}><Plus aria-hidden="true" />{h("new")}</Button>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <PhoneRoundButton label={h("more")} className={shell ? "max-lg:hidden lg:size-9" : "lg:size-9"}><MoreHorizontal aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem className="min-h-11 lg:min-h-0" onSelect={() => setEditing(true)}><Settings2 aria-hidden="true" />{h("settings")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <NewChallengeDialog target={target} open={creating} onOpenChange={setCreating} />
        <PointsSettingsDialog target={target} settings={settings} open={editing} onOpenChange={setEditing} />
      </>}
    </div>
    <div data-density="compact"><ChipRow label={t("filters")} labelHidden chips={challengeFilters.map((id) => ({ id, label: t(`filter.${id}`), active: filter === id, onSelect: () => setFilter(id) }))} /></div>
    <p className="text-muted-foreground text-sm" aria-live="polite">{t("count", { count: shown.length })}</p>
    {shown.length === 0
      ? <EmptyState icon={Trophy} size="compact" title={t(challenges.length === 0 ? (host ? "emptyHost" : "empty") : "noMatch")}
        action={host && challenges.length === 0 ? <Button className="min-h-11" onClick={() => setCreating(true)}><Plus aria-hidden="true" />{h("new")}</Button> : undefined} />
      : <Card className="gap-0 overflow-hidden p-0">
        <ul className="divide-y">{shown.map((row) => {
          const phase = challengePhase(row, now), standing = challengeStanding(row), percent = challengePercent(row);
          const done = t("progress", { progress: format.number(Math.min(row.progress, row.target)), target: format.number(row.target) });
          return <li key={row.id}><Link href={`${base}/challenges/${row.id}`} prefetch={false}
            className="hover:bg-muted/50 focus-visible:ring-ring/50 grid min-h-11 gap-3 p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-inset">
            <span className="grid gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 break-words font-medium">{row.title}</span>
                <ChallengeBadges phase={phase} standing={standing} />
              </span>
              <span className="text-muted-foreground text-sm">{t("summary", { goal: t(`goal.${row.goal}`, { count: row.target }), dates: t("dates", { start: day(row.startsAt), end: day(row.endsAt) }) })}</span>
            </span>
            {row.joinedAt && <span className="grid gap-2">
              <span className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">{d("yourProgress")}</span>
                <span className="font-medium tabular-nums">{done}<span className="text-muted-foreground ml-1.5 font-normal">{format.number(percent / 100, { style: "percent" })}</span></span>
              </span>
              <Progress value={percent} className="h-1.5" aria-label={d("progressLabel", { done })} />
            </span>}
          </Link></li>;
        })}</ul>
      </Card>}
  </div>;
}
