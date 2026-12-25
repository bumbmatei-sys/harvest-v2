/** Derived from Shadcn UI Kit item tables23 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): rows grouped under a heading per group with its count, a title with a muted line, a stacked assignee avatar group and a row menu, on Harvest's DataTable (new optional group headings) without TanStack Table. The week grid is the shared WeekView. Local changes: docs/ui-sources.md. */
"use client";
import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { CalendarCheck, CalendarDays, Eye, MoreHorizontal, Search } from "lucide-react";
import { wallClock, type CalendarEvent } from "@/lib/event-view";
import { dayDate, memberActions, myShift, reminderDueAt, type RosterSlot } from "@/lib/volunteer-roster-ui";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { WeekView } from "@/components/calendar/week-view";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PersonAvatars, shiftPeople } from "./people";
import { ShiftSheet } from "./shift-sheet";
import { AssignDialog } from "./assign-dialog";
import { CancelShiftDialog } from "./cancel-shift-dialog";
import { shiftIcons } from "./shift-icons";
import type { RosterContext } from "./volunteers-screen";

export type ShiftCommand = "view" | "edit" | "assign" | "remind" | "duplicate" | "cancel" | "delete" | "decline" | "withdraw";

/**
 * The rota: the viewer's own shifts first (with Can't serve), then every shift of the week under a
 * heading per day. From 1024px a Week toggle shows the same shifts on the week grid. A shift opens its detail (full screen on a phone).
 */
export function RotaView({ context, days, view, from, filtered, onClearSearch, onCreate, onEdit, onDuplicate }: {
  context: RosterContext; days: { day: string; slots: RosterSlot[] }[]; view: "list" | "week"; from: string; filtered: boolean;
  onClearSearch: () => void; onCreate?: () => void; onEdit: (slot: RosterSlot) => void; onDuplicate: (slot: RosterSlot) => void;
}) {
  const t = useTranslations("Volunteers"), format = useFormatter();
  const { roster, me, manage, timeZone, act } = context;
  const [open, setOpen] = useState<string | null>(null), [assigning, setAssigning] = useState<string | null>(null), [cancelling, setCancelling] = useState<string | null>(null);
  const [opened] = useState(() => Date.now());
  const slots = days.flatMap((group) => group.slots);
  const byId = (id: string | null) => roster.slots.find((slot) => slot.id === id) ?? null;
  const role = (slot: RosterSlot) => roster.roles.find((item) => item.id === slot.roleId)?.name ?? t("noRole");
  const time = (slot: RosterSlot) => t("timeRange", { start: format.dateTime(new Date(slot.startsAt), { hour: "numeric", minute: "2-digit", timeZone }), end: format.dateTime(new Date(slot.endsAt), { hour: "numeric", minute: "2-digit", timeZone }) });
  const dayLabel = (day: string) => format.dateTime(printableDay(dayDate(day)), { weekday: "long", day: "numeric", month: "long" });

  const run = (command: ShiftCommand, slot: RosterSlot) => {
    const mine = myShift(roster, slot.id, me);
    if (command === "view") setOpen(slot.id);
    else if (command === "edit") onEdit(slot);
    else if (command === "assign") setAssigning(slot.id);
    else if (command === "remind") void act({ action: "reminder", slotId: slot.id, dueAt: reminderDueAt(slot.startsAt) }, t("shift.reminderSent"));
    else if (command === "duplicate") onDuplicate(slot);
    else if (command === "cancel" || command === "delete") setCancelling(slot.id);
    else if (command === "decline") void act({ action: command, slotId: slot.id });
    else if (command === "withdraw" && mine.request) void act({ action: "withdraw", requestId: mine.request.id });
  };
  const unanswered = (slot: RosterSlot) => slot.filled === 0 && !roster.requests.some((request) => request.slotId === slot.id && request.state === "pending");
  const commands = (slot: RosterSlot): ShiftCommand[] => {
    // A cancelled shift is only read.
    if (slot.cancelledAt) return [];
    const can = memberActions(roster, slot, me);
    return [
      ...(manage ? ["edit", "assign"] as const : []),
      ...(manage && slot.filled > 0 && Date.parse(slot.startsAt) > opened + 1000 ? ["remind"] as const : []),
      ...(manage && !slot.serviceId ? ["duplicate"] as const : []),
      // A service's shift goes with its service. A shift nobody answered is deleted; one with people on it is cancelled.
      ...(manage && !slot.serviceId && unanswered(slot) ? ["delete"] as const : []),
      ...(manage && !slot.serviceId && !unanswered(slot) && Date.parse(slot.endsAt) > opened ? ["cancel"] as const : []),
      ...(can.decline ? ["decline"] as const : []), ...(can.withdraw ? ["withdraw"] as const : []),
    ];
  };
  const label = (command: ShiftCommand) => command === "view" ? t("shift.view") : t(`shift.${command}`);

  const columns: DataTableColumn[] = [
    { id: "shift", header: t("columns.shift"), card: "title", className: "w-full max-w-0" },
    { id: "time", header: t("columns.time") },
    { id: "people", header: t("columns.people"), align: "end" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "hidden" },
  ];
  const rows: DataTableRow[] = slots.map((slot) => {
    const people = shiftPeople(context, slot.id), mine = myShift(roster, slot.id, me);
    return {
      id: slot.id, label: slot.title, group: slot.serviceDate,
      cells: {
        shift: <div className="flex min-w-0 flex-col" data-shift-row={slot.title}>
          <button type="button" className="truncate text-start font-medium underline-offset-4 outline-none hover:underline focus-visible:underline max-md:min-h-11" onClick={() => setOpen(slot.id)}>{slot.title}</button>
          <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><span className="truncate">{role(slot)}</span>
            {mine.assignment && <Badge variant="secondary" className="h-5 px-1.5 text-xs">{t("you")}</Badge>}
            {mine.request && <Badge variant="outline" className="h-5 px-1.5 text-xs">{t("shift.pendingDecline")}</Badge>}
            {slot.cancelledAt && <StatusBadge tone="danger" label={t("shift.cancelled")} />}</span>
        </div>,
        time: <span className="whitespace-nowrap text-muted-foreground tabular-nums">{time(slot)}</span>,
        people: <div className="flex items-center justify-end gap-2.5 max-md:justify-start">
          <PersonAvatars names={people.map((person) => person.name)} />
          <span className={slot.filled >= slot.needed ? "text-sm font-medium tabular-nums" : "text-sm text-muted-foreground tabular-nums"}>{t("filled", { filled: slot.filled, needed: slot.needed })}</span>
        </div>,
        actions: <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={t("shift.actions", { name: slot.title })}><MoreHorizontal aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => run("view", slot)}><Eye aria-hidden="true" />{t("shift.view")}</DropdownMenuItem>
              {commands(slot).length > 0 && <DropdownMenuSeparator />}
              {commands(slot).map((command) => { const Icon = shiftIcons[command]; return <DropdownMenuItem key={command} variant={command === "cancel" || command === "delete" ? "destructive" : "default"} onSelect={() => run(command, slot)}><Icon aria-hidden="true" />{label(command)}</DropdownMenuItem>; })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>,
      },
    };
  });
  const groups = days.map((group) => ({ id: group.day, label: dayLabel(group.day), count: group.slots.length }));

  // My shifts (dashboard-dropdown2 rows, approved 2026-12-03): the viewer's places this week.
  const mineRows = roster.slots.filter((slot) => myShift(roster, slot.id, me).assignment)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const events: CalendarEvent[] = useMemo(() => slots.map((slot) => ({ id: slot.id, title: slot.title, start: wallClock(slot.startsAt, timeZone), end: wallClock(slot.endsAt, timeZone), status: "published", ended: false })), [slots, timeZone]);

  const empty = filtered
    ? <EmptyState icon={Search} title={t("noMatches")} size="compact" action={<Button variant="outline" onClick={onClearSearch}>{t("clearSearch")}</Button>} />
    : <EmptyState illustration="emptyServing" icon={CalendarDays} title={t("emptyRota")} action={onCreate ? <Button onClick={onCreate}>{t("newShift")}</Button> : undefined} />;

  return <div className="space-y-4">
    {mineRows.length > 0 && <section aria-label={t("mine.title")} className="space-y-2" data-my-shifts="">
      <h2 className="text-sm font-semibold">{t("mine.title")}</h2>
      <Card className="gap-0 overflow-hidden py-0"><ul className="divide-y">
        {mineRows.map((slot) => {
          const mine = myShift(roster, slot.id, me), can = memberActions(roster, slot, me);
          return <li key={slot.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3" data-my-shift={slot.title}>
            <CalendarCheck aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
            <button type="button" className="min-w-0 flex-1 space-y-1 text-start outline-none focus-visible:underline" onClick={() => setOpen(slot.id)}>
              <p className="truncate text-sm font-medium leading-snug">{slot.title}</p>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className="truncate">{dayLabel(slot.serviceDate)}</span><span aria-hidden className="size-1 shrink-0 rounded-full bg-border" /><span className="shrink-0 tabular-nums">{time(slot)}</span></p>
              {mine.request && <p className="truncate text-xs text-muted-foreground">{t("shift.pendingDecline")}</p>}
              {slot.cancelledAt && <p className="text-xs break-words text-muted-foreground">{slot.cancelMessage}</p>}
            </button>
            <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full max-sm:justify-end">
              {slot.cancelledAt ? <StatusBadge tone="danger" label={t("shift.cancelled")} /> : can.withdraw ? <Button size="sm" variant="outline" className="max-lg:min-h-11" onClick={() => run("withdraw", slot)}>{t("shift.withdraw")}</Button>
                : <Button size="sm" variant="outline" className="max-lg:min-h-11" onClick={() => run("decline", slot)}>{t("shift.decline")}</Button>}
            </div>
          </li>;
        })}
      </ul></Card>
    </section>}

    {view === "week" && slots.length > 0 && <div className="overflow-hidden rounded-xl border bg-card max-lg:hidden" data-rota-week="">
      <div tabIndex={0} role="region" aria-label={t("week.scroll")} className="max-h-[42rem] overflow-y-auto outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <WeekView currentDate={dayDate(from)} events={events} label={t("week.grid")} zoneLabel={t("week.zone")} openAt={Math.min(...events.map((event) => event.start.getHours()))}
          overlap={{ moreText: (count) => t("week.moreText", { count }), moreLabel: (count) => t("week.moreLabel", { count }), title: t("week.overlapTitle"), renderRow: (event) => <span className="truncate">{event.title}</span> }}
          renderChip={(event) => { const slot = byId(event.id); return <span className="flex min-w-0 flex-col text-xs"><span className="truncate font-medium">{event.title}</span>{slot && <span className="truncate opacity-70 tabular-nums">{slot.cancelledAt ? t("shift.cancelled") : t("filled", { filled: slot.filled, needed: slot.needed })}</span>}</span>; }}
          onEventSelect={(event) => setOpen(event.id)} />
      </div>
    </div>}
    <div className={view === "week" && slots.length > 0 ? "lg:hidden" : undefined} data-rota-list="">
      {/* An empty week is the empty card alone, not one inside the table's. */}
      <DataTable label={t("listLabel")} columns={columns} rows={rows} groups={groups} empty={empty} bordered={rows.length > 0} />
    </div>

    <ShiftSheet context={context} slot={byId(open)} role={byId(open) ? role(byId(open)!) : ""} day={byId(open) ? dayLabel(byId(open)!.serviceDate) : ""} hours={byId(open) ? time(byId(open)!) : ""}
      commands={byId(open) ? commands(byId(open)!) : []} label={label} onCommand={(command) => { const slot = byId(open); if (slot) run(command, slot); }} onClose={() => setOpen(null)} />
    {manage && <AssignDialog context={context} slot={byId(assigning)} onClose={() => setAssigning(null)} />}
    {manage && <CancelShiftDialog context={context} slot={byId(cancelling)} onClose={() => setCancelling(null)} />}
  </div>;
}
