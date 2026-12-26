/** Derived from Shadcn UI Kit item list-block24 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the divided team list (an icon tile, name, a count line, an outline badge and an avatar group at the end, then a chevron; on a phone flat rows with the tile and chevron only, like the other phone lists). Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { Archive, ArchiveRestore, CalendarClock, ChevronRight, Ellipsis, FolderOpen, Pencil, Search, UserMinus, UsersRound } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { dayDate, stopDate, teamPeople, volunteerName, type RosterRole, type RosterVolunteer } from "@/lib/volunteer-roster-ui";
import { EmptyState } from "@/components/empty-state";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AddPeople } from "./add-people";
import { PersonAvatars, PersonRow } from "./people";
import { RoleDialog } from "./role-dialog";
import { InviteButton, TeamInvitations } from "./invite-dialog";
import type { RosterContext } from "./volunteers-screen";

/**
 * Teams (volunteer roles) with their current volunteers; the page search matches a team, its department or a person serving in it. Staff add a member or a person from People, stop someone serving (the server keeps the history
 * with an end date) and edit or archive a team; members see the teams and the people the roster shows them.
 */
export function TeamsView({ context, query, onClearSearch, onCreate }: { context: RosterContext; query: string; onClearSearch: () => void; onCreate?: () => void }) {
  const t = useTranslations("Volunteers"), departments = useTranslations("CampaignWizard.departments"), format = useFormatter();
  const { roster, names, manage, today, act } = context;
  /* ?team= opens one team, so a list elsewhere can lead straight to it. */
  const asked = useSearchParams().get("team"), [open, setOpen] = useState<string | null>(asked), [editing, setEditing] = useState<RosterRole | null>(null), [inviting, setInviting] = useState(false);
  const phone = useMediaQuery("(max-width: 1023.98px)");
  const directory = roster.volunteers ?? [];
  const roles = [...roster.roles].sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
  const role = roles.find((item) => item.id === open) ?? null;
  const serving = (roleId: string) => teamPeople(directory, roleId, today);
  // Only people who may read the volunteer directory get it; for anyone else a count would read as zero, so none is shown.
  const counted = roster.volunteers !== undefined;
  // A project's team is changed with its project (the roster API refuses it here).
  const editable = manage && !role?.campaignId;
  const needle = query.trim().toLowerCase();
  const shown = !needle ? roles : roles.filter((item) => [item.name, item.department ? departments(item.department) : "", ...serving(item.id).map((volunteer) => volunteerName(volunteer, names) ?? "")]
    .some((text) => text.toLowerCase().includes(needle)));
  // The team's next shift in the week the page shows (list-block4's labelled row in the team detail).
  const nextShift = (roleId: string) => roster.slots.filter((slot) => slot.roleId === roleId && slot.serviceDate >= today && !slot.cancelledAt).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null;

  const add = (roleId: string, person: { userId: string } | { contactId: string }) => act({ action: "volunteer", roleId, ...person, startDate: today, endDate: null, note: null });
  const stop = (volunteer: RosterVolunteer) => act({ action: "volunteer", id: volunteer.id, roleId: volunteer.roleId, ...(volunteer.userId ? { userId: volunteer.userId } : { contactId: volunteer.contactId }),
    startDate: volunteer.startDate, endDate: stopDate(volunteer.startDate, today), note: volunteer.note });
  const archive = (item: RosterRole) => act({ action: "role", id: item.id, name: item.name, description: item.description, department: item.department, archived: !item.archived, was: { name: item.name, description: item.description, department: item.department, archived: item.archived } });

  if (!roles.length) return <EmptyState icon={UsersRound} title={t("teams.empty")} size="compact" action={onCreate ? <Button data-round="" className="h-11 rounded-full px-6" onClick={onCreate}>{t("newRole")}</Button> : undefined} />;

  const menu = role && editable ? <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("teams.actions", { name: role.name })}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setEditing(role)}><Pencil aria-hidden="true" />{t("teams.edit")}</DropdownMenuItem>
      <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void archive(role)}>{role.archived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}{role.archived ? t("teams.restore") : t("teams.archive")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu> : undefined;

  return <>
    {!shown.length && <EmptyState icon={Search} title={t("teams.noMatches")} size="compact" action={<Button variant="outline" onClick={onClearSearch}>{t("clearSearch")}</Button>} />}
    {/* Flat rows on a phone (tile, name, count, chevron) like the other lists; a card from 1024px. */}
    {shown.length > 0 && <Card className="gap-0 py-0 max-lg:rounded-none max-lg:border-0 max-lg:bg-transparent max-lg:shadow-none" data-teams="">
      <ItemGroup aria-label={t("teams.listLabel")} data-phone-rows="" className="gap-0 has-data-[size=sm]:gap-0">
        {shown.map((item) => {
          const people = serving(item.id);
          return <div key={item.id} role="listitem" className="border-b last:border-b-0"><Item size="sm" variant="outline" className="min-h-14 w-full flex-nowrap rounded-none border-0 px-4 max-lg:px-0" asChild>
            <button type="button" onClick={() => setOpen(item.id)} data-team-row={item.name}>
              <AppTile app={{ icon: UsersRound, tone: "blue" }} className="size-10 rounded-xl" />
              <ItemContent className="min-w-0 text-start">
                <ItemTitle className="block w-full truncate">{item.name}</ItemTitle>
                <ItemDescription className="flex items-center gap-2 text-xs">
                  {counted && <span className="tabular-nums" data-team-count="">{t("teams.count", { count: people.length })}</span>}
                  {item.archived && <Badge variant="secondary" className="h-5 px-1.5 text-xs">{t("teams.archived")}</Badge>}
                </ItemDescription>
              </ItemContent>
              <ItemActions className="shrink-0">
                {item.department && <Badge variant="outline" className="hidden lg:inline-flex">{departments(item.department)}</Badge>}
                <span className="max-lg:hidden"><PersonAvatars names={people.map((volunteer) => volunteerName(volunteer, names))} /></span>
                <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
              </ItemActions>
            </button>
          </Item></div>;
        })}
      </ItemGroup>
    </Card>}

    <Sheet open={role !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
      <SheetContent side="right" showCloseButton={!phone} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }} className="w-full gap-0 overflow-y-auto outline-none sm:max-w-md max-lg:bg-background max-lg:pt-0" data-team-sheet="">
        {/* One curved band with the team's name in the middle, as on the other full-screen details. */}
        {phone && <div className="phone-header-curve phone-header-pin mb-5"><PhoneDetailHeader title={role?.name ?? ""} backLabel={t("back")} onBack={() => setOpen(null)} action={menu} /></div>}
        {role && <>
          {/* On a phone the band above names the team: without anything else to say there, no empty row is left under it. */}
          <SheetHeader className={`gap-2 max-lg:pt-1 ${role.department || role.archived || role.description || (role.campaignId && context.projects) ? "" : "max-lg:sr-only"}`}>
            <div className="flex items-start justify-between gap-2">
              <SheetTitle className="text-lg max-lg:sr-only">{role.name}</SheetTitle>
              {!phone && menu && <div className="me-8">{menu}</div>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {role.department && <Badge variant="outline">{departments(role.department)}</Badge>}
              {role.archived && <Badge variant="secondary">{t("teams.archived")}</Badge>}
            </div>
            {role.description && <p className="text-sm text-muted-foreground">{role.description}</p>}
            {/* A project's team is managed with the project; here a leader can only invite someone to serve on it. */}
            {role.campaignId && context.projects && <Button asChild variant="outline" size="sm" className="w-fit max-lg:min-h-11"><Link href={`/workspaces/${context.tenantId}/campaigns/${role.campaignId}?tab=team`} data-team-project=""><FolderOpen aria-hidden="true" />{t("teams.openProject")}</Link></Button>}
          </SheetHeader>
          {(() => {
            const next = nextShift(role.id);
            return <dl className="mx-4 mb-2 flex min-h-11 items-center gap-3 border-y py-2 text-sm max-lg:border-t-0" data-team-next="">
              <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <dt className="text-muted-foreground">{t("teams.next")}</dt>
              <dd className="ms-auto min-w-0 truncate text-end font-medium tabular-nums">{next
                ? t("teams.nextAt", { day: format.dateTime(printableDay(dayDate(next.serviceDate)), { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }), time: format.dateTime(new Date(next.startsAt), { hour: "numeric", minute: "2-digit", timeZone: context.timeZone }) })
                : t("teams.noneThisWeek")}</dd>
            </dl>;
          })()}
          {counted && <section aria-label={t("teams.volunteers")} className="space-y-1 px-4 pb-6">
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2 max-lg:pt-3">
              <h3 className="text-sm font-semibold">{t("teams.volunteers")}</h3>
              <div className="flex flex-wrap items-center justify-end gap-1 max-lg:grid max-lg:w-full max-lg:auto-cols-fr max-lg:grid-flow-col max-lg:gap-2">
              {editable && !role.archived && <AddPeople context={context}
                exclude={serving(role.id)} onAdd={async (person) => add(role.id, person)} />}
              {manage && !role.archived && <InviteButton onClick={() => setInviting(true)} />}
              </div>
            </div>
            {serving(role.id).length ? <ul className="divide-y">{serving(role.id).map((volunteer) => <li key={volunteer.id}>
              <PersonRow name={volunteerName(volunteer, names)} you={volunteer.userId === context.me}>
                <span className="ms-auto shrink-0 text-xs text-muted-foreground max-sm:hidden">{t("teams.since", { date: format.dateTime(printableDay(dayDate(volunteer.startDate)), { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }) })}</span>
                {editable && <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("teams.stopName", { name: volunteerName(volunteer, names) ?? t("volunteer") })}
                  onClick={() => void stop(volunteer)}><UserMinus aria-hidden="true" /></Button>}
              </PersonRow>
            </li>)}</ul> : <p className="py-2 text-sm text-muted-foreground">{t("teams.noVolunteers")}</p>}
            {manage && <TeamInvitations key={role.id} context={context} roleId={role.id} open={inviting} onOpenChange={setInviting} />}
          </section>}
        </>}
      </SheetContent>
    </Sheet>
    {manage && <RoleDialog key={editing?.id ?? "none"} open={editing !== null} onOpenChange={(next) => { if (!next) setEditing(null); }} role={editing} context={context} />}
  </>;
}
