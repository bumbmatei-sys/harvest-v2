/** Derived from Shadcn UI Kit item list-block24 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the divided team list (initials tile, name, a count line, an outline badge and an avatar group at the end). Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Archive, ArchiveRestore, CalendarClock, Contact, Ellipsis, Pencil, UserMinus, UserPlus, UsersRound } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { activeVolunteers, dayDate, initials, volunteerName, type RosterRole, type RosterVolunteer } from "@/lib/volunteer-roster-ui";
import { RecordPicker } from "@/components/crm/record-picker";
import { EmptyState } from "@/components/empty-state";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PersonAvatars, PersonRow } from "./people";
import { RoleDialog } from "./role-dialog";
import type { RosterContext } from "./volunteers-screen";

/**
 * Teams (volunteer roles) with their current volunteers. Staff add a member or a person from People, stop someone serving (the server keeps the history
 * with an end date) and edit or archive a team; members see the teams and the people the roster shows them.
 */
export function TeamsView({ context, onCreate }: { context: RosterContext; onCreate?: () => void }) {
  const t = useTranslations("Volunteers"), departments = useTranslations("CampaignWizard.departments"), format = useFormatter();
  const { roster, names, manage, today, act } = context;
  const [open, setOpen] = useState<string | null>(null), [editing, setEditing] = useState<RosterRole | null>(null);
  const phone = useMediaQuery("(max-width: 1023.98px)");
  const directory = roster.volunteers ?? [];
  const roles = [...roster.roles].sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));
  const role = roles.find((item) => item.id === open) ?? null;
  const serving = (roleId: string) => activeVolunteers(directory, roleId, today);
  // The team's next shift in the week the page shows (list-block4's labelled row in the team detail).
  const nextShift = (roleId: string) => roster.slots.filter((slot) => slot.roleId === roleId && slot.serviceDate >= today).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null;

  const add = (roleId: string, person: { userId: string } | { contactId: string }) => act({ action: "volunteer", roleId, ...person, startDate: today, endDate: null, note: null });
  const stop = (volunteer: RosterVolunteer) => act({ action: "volunteer", id: volunteer.id, roleId: volunteer.roleId, ...(volunteer.userId ? { userId: volunteer.userId } : { contactId: volunteer.contactId }),
    startDate: volunteer.startDate, endDate: volunteer.startDate > today ? volunteer.startDate : today, note: volunteer.note });
  const archive = (item: RosterRole) => act({ action: "role", id: item.id, name: item.name, description: item.description, department: item.department, archived: !item.archived });

  if (!roles.length) return <EmptyState icon={UsersRound} title={t("teams.empty")} size="compact" action={onCreate ? <Button onClick={onCreate}>{t("newRole")}</Button> : undefined} />;

  const members = role ? Object.entries(names.users).filter(([userId]) => !serving(role.id).some((volunteer) => volunteer.userId === userId)).sort((a, b) => a[1].localeCompare(b[1])) : [];
  const menu = role && manage ? <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("teams.actions", { name: role.name })}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52">
      <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => setEditing(role)}><Pencil aria-hidden="true" />{t("teams.edit")}</DropdownMenuItem>
      <DropdownMenuItem className="min-h-11 lg:min-h-8" onSelect={() => void archive(role)}>{role.archived ? <ArchiveRestore aria-hidden="true" /> : <Archive aria-hidden="true" />}{role.archived ? t("teams.restore") : t("teams.archive")}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu> : undefined;

  return <>
    <Card className="gap-0 py-0 shadow-none" data-teams="">
      <ItemGroup aria-label={t("teams.listLabel")} className="gap-0 has-data-[size=sm]:gap-0">
        {roles.map((item) => {
          const people = serving(item.id);
          return <div key={item.id} role="listitem" className="border-b last:border-b-0"><Item size="sm" variant="outline" className="min-h-14 w-full rounded-none border-0 px-4" asChild>
            <button type="button" onClick={() => setOpen(item.id)} data-team-row={item.name}>
              <ItemMedia className="size-8 rounded-md border bg-muted text-xs font-medium text-muted-foreground">{initials(item.name)}</ItemMedia>
              <ItemContent className="min-w-0 text-start">
                <ItemTitle className="truncate">{item.name}</ItemTitle>
                <ItemDescription className="flex items-center gap-2 text-xs">
                  <span className="tabular-nums">{t("teams.count", { count: people.length })}</span>
                  {item.archived && <Badge variant="secondary" className="h-5 px-1.5 text-[11px]">{t("teams.archived")}</Badge>}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                {item.department && <Badge variant="outline" className="hidden sm:inline-flex">{departments(item.department)}</Badge>}
                <PersonAvatars names={people.map((volunteer) => volunteerName(volunteer, names))} />
              </ItemActions>
            </button>
          </Item></div>;
        })}
      </ItemGroup>
    </Card>

    <Sheet open={role !== null} onOpenChange={(next) => { if (!next) setOpen(null); }}>
      <SheetContent side="right" showCloseButton={!phone} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }} className="w-full gap-0 overflow-y-auto outline-none sm:max-w-md max-lg:pt-0" data-team-sheet="">
        {phone && <PhoneDetailHeader title="" backLabel={t("back")} onBack={() => setOpen(null)} action={menu} />}
        {role && <>
          <SheetHeader className="gap-2 max-lg:pt-1">
            <div className="flex items-start justify-between gap-2">
              <SheetTitle className="text-lg">{role.name}</SheetTitle>
              {!phone && menu && <div className="me-8">{menu}</div>}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {role.department && <Badge variant="outline">{departments(role.department)}</Badge>}
              {role.archived && <Badge variant="secondary">{t("teams.archived")}</Badge>}
            </div>
            {role.description && <p className="text-sm text-muted-foreground">{role.description}</p>}
          </SheetHeader>
          {(() => {
            const next = nextShift(role.id);
            return <dl className="mx-4 mb-2 flex min-h-11 items-center gap-3 border-y py-2 text-sm" data-team-next="">
              <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              <dt className="text-muted-foreground">{t("teams.next")}</dt>
              <dd className="ms-auto min-w-0 truncate text-end font-medium tabular-nums">{next
                ? t("teams.nextAt", { day: format.dateTime(dayDate(next.serviceDate), { weekday: "short", day: "numeric", month: "short" }), time: format.dateTime(new Date(next.startsAt), { hour: "numeric", minute: "2-digit", timeZone: context.timeZone }) })
                : t("teams.noneThisWeek")}</dd>
            </dl>;
          })()}
          <section aria-label={t("teams.volunteers")} className="space-y-1 px-4 pb-6">
            <div className="flex min-h-11 items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{t("teams.volunteers")}</h3>
              <div className="flex flex-wrap items-center justify-end gap-1">
              {manage && !role.archived && context.people && <RecordPicker endpoint={`/api/workspaces/${context.tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })}
                exclude={serving(role.id).flatMap((volunteer) => volunteer.contactId ? [volunteer.contactId] : [])} align="end"
                title={t("teams.addContact")} placeholder={t("teams.searchPeople")} emptyLabel={t("teams.noPeople")}
                trigger={<Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" data-team-contact=""><Contact aria-hidden="true" />{t("teams.addContact")}</Button>}
                onSelect={async (item) => (await add(role.id, { contactId: item.id })) ? null : t("loadFailed")} />}
              {manage && !role.archived && <DropdownMenu>
                <DropdownMenuTrigger asChild><Button type="button" size="sm" variant="outline" className="max-lg:min-h-11" data-team-add=""><UserPlus aria-hidden="true" />{t("teams.addPerson")}</Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="max-h-72 w-56 overflow-y-auto">
                  <DropdownMenuLabel>{t("teams.addMember")}</DropdownMenuLabel>
                  {members.length ? members.map(([userId, name]) => <DropdownMenuItem key={userId} className="min-h-11 lg:min-h-8" onSelect={() => void add(role.id, { userId })}>{name}</DropdownMenuItem>)
                    : <DropdownMenuItem disabled>{t("teams.noPeople")}</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>}
              </div>
            </div>
            {serving(role.id).length ? <ul className="divide-y">{serving(role.id).map((volunteer) => <li key={volunteer.id}>
              <PersonRow name={volunteerName(volunteer, names)} you={volunteer.userId === context.me}>
                <span className="ms-auto shrink-0 text-xs text-muted-foreground max-sm:hidden">{t("teams.since", { date: format.dateTime(dayDate(volunteer.startDate), { day: "numeric", month: "short", year: "numeric" }) })}</span>
                {manage && <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("teams.stopName", { name: volunteerName(volunteer, names) ?? t("volunteer") })}
                  onClick={() => void stop(volunteer)}><UserMinus aria-hidden="true" /></Button>}
              </PersonRow>
            </li>)}</ul> : <p className="py-2 text-sm text-muted-foreground">{t("teams.noVolunteers")}</p>}
          </section>
        </>}
      </SheetContent>
    </Sheet>
    {manage && <RoleDialog key={editing?.id ?? "none"} open={editing !== null} onOpenChange={(next) => { if (!next) setEditing(null); }} role={editing} act={act} />}
  </>;
}
