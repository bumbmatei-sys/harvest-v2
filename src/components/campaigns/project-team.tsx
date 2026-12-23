"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, UserRoundSearch, UsersRound } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { initials } from "@/lib/volunteer-roster-ui";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export type TeamMember = { userId: string; name: string; roles: { department: string; leader: boolean }[]; tasks: { id: string; title: string; status: "todo" | "in_progress" | "done" }[] };

/**
 * The project's Team tab: one row per person on the campaign team (each person once, with every department they serve), and a sheet with their roles and the
 * tasks assigned to them. Read only; the team is managed in Volunteers, which the heading links to for people who may open it.
 */
export function ProjectTeam({ members, volunteersHref, ministersHref = null }: { members: TeamMember[]; volunteersHref: string | null; /** The ministers directory, when this viewer may open it. */ ministersHref?: string | null }) {
  const directories = useTranslations("Directories");
  const t = useTranslations("CampaignProject"), [open, setOpen] = useState<TeamMember | null>(null);
  const role = (member: TeamMember) => member.roles.map((entry) => entry.leader ? t("leaderRole", { department: entry.department }) : t("memberRole", { department: entry.department })).join(", ");
  return <>
    <div className="space-y-1">
      <h2 className="text-base font-semibold">{t("teamTitle")}</h2>
      <p className="text-xs text-muted-foreground">{t("teamCount", { count: members.length })} {t("dot")} {volunteersHref ? <Link href={volunteersHref} className="underline underline-offset-2">{t("managedIn")}</Link> : t("managedIn")}</p>
    </div>
    {members.length ? <Card className="gap-0 py-0" data-project-team=""><ItemGroup aria-label={t("teamTitle")} className="gap-0">
      {members.map((member) => <div key={member.userId} role="listitem" className="border-b last:border-b-0"><Item size="sm" className="min-h-14 w-full rounded-none border-0 px-4" asChild>
        <button type="button" className="text-start" data-team-member={member.name} onClick={() => setOpen(member)}>
          <ItemMedia><Avatar><AvatarFallback className="text-xs">{initials(member.name)}</AvatarFallback></Avatar></ItemMedia>
          <ItemContent><ItemTitle className="truncate">{member.name || t("aMember")}</ItemTitle><ItemDescription className="line-clamp-1 text-xs">{role(member)}</ItemDescription></ItemContent>
          <ItemActions><ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" /></ItemActions>
        </button></Item></div>)}
    </ItemGroup></Card> : <EmptyState icon={UsersRound} title={t("noTeam")} size="compact" />}
    {ministersHref && <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto"><Link href={ministersHref} prefetch={false}><UserRoundSearch aria-hidden="true" />{directories("findMinisters")}</Link></Button>}
    <Sheet open={open !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
      <SheetContent fit side="bottom" className="max-h-[85dvh] gap-3 overflow-y-auto rounded-t-2xl pb-6" data-project-sheet="">
        {open && <>
          <SheetHeader><SheetTitle className="break-words">{open.name || t("aMember")}</SheetTitle><SheetDescription>{role(open)}</SheetDescription></SheetHeader>
          <div className="space-y-2 px-4"><h3 className="text-sm font-semibold">{t("assignedTasks")}</h3>
            {open.tasks.length ? <ItemGroup>{open.tasks.map((task) => <div key={task.id} role="listitem"><Item size="sm"><ItemContent><ItemTitle className="break-words">{task.title}</ItemTitle>
              <ItemDescription>{t(task.status === "done" ? "taskDone" : task.status === "todo" ? "taskOpen" : "taskProgress")}</ItemDescription></ItemContent></Item></div>)}</ItemGroup>
              : <p className="text-sm text-muted-foreground">{t("noAssigned")}</p>}</div>
        </>}
      </SheetContent>
    </Sheet>
  </>;
}
