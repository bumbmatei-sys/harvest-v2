/** Harvest-owned composition after the approved drawings (missing-screens "tvol" and "vol"): the shared Card, InitialsCircle and StatusBadge in a day grid. No kit code. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { CalendarDays, Search } from "lucide-react";
import { dayDate, memberActions, myShift, reminderDueAt, type RosterSlot } from "@/lib/volunteer-roster-ui";
import { EmptyState } from "@/components/empty-state";
import { InitialsCircle } from "@/components/initials-circle";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { shiftPeople } from "./people";
import { ShiftSheet } from "./shift-sheet";
import { AssignDialog } from "./assign-dialog";
import { CancelShiftDialog } from "./cancel-shift-dialog";
import type { RosterContext } from "./volunteers-screen";

export type ShiftCommand = "edit" | "assign" | "remind" | "duplicate" | "cancel" | "delete" | "decline" | "withdraw";

/**
 * The shifts as drawn (missing-screens "tvol" and "vol"): a card per day with each shift's title, hours, the people on it and whether places are missing, in one
 * column on a phone, two on a tablet and four on a computer. A shift opens its detail, where it is changed.
 */
export function RotaView({ context, days, filtered, onClearSearch, onCreate, onEdit, onDuplicate }: {
  context: RosterContext; days: { day: string; slots: RosterSlot[] }[]; filtered: boolean;
  onClearSearch: () => void; onCreate?: () => void; onEdit: (slot: RosterSlot) => void; onDuplicate: (slot: RosterSlot) => void;
}) {
  const t = useTranslations("Volunteers"), format = useFormatter();
  const { roster, me, manage, timeZone, act } = context;
  const [open, setOpen] = useState<string | null>(null), [assigning, setAssigning] = useState<string | null>(null), [cancelling, setCancelling] = useState<string | null>(null);
  const [opened] = useState(() => Date.now());
  const byId = (id: string | null) => roster.slots.find((slot) => slot.id === id) ?? null;
  const role = (slot: RosterSlot) => roster.roles.find((item) => item.id === slot.roleId)?.name ?? t("noRole");
  // "8:00 to 9:30 AM": the half of the day is said once when both times share it.
  const clock = (value: string) => format.dateTime(new Date(value), { hour: "numeric", minute: "2-digit", timeZone });
  const half = (value: string) => /\s?[AP]M$/.exec(value)?.[0];
  const time = (slot: RosterSlot) => {
    const start = clock(slot.startsAt), end = clock(slot.endsAt), shared = half(start);
    return t("timeRange", { start: shared && shared === half(end) ? start.slice(0, -shared.length) : start, end });
  };
  const dayLabel = (day: string) => format.dateTime(printableDay(dayDate(day)), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });

  const run = (command: ShiftCommand, slot: RosterSlot) => {
    const mine = myShift(roster, slot.id, me);
    if (command === "edit") onEdit(slot);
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
  const label = (command: ShiftCommand) => t(`shift.${command}`);

  const tag = (slot: RosterSlot) => slot.cancelledAt ? <StatusBadge tone="danger" label={t("shift.cancelled")} className="rounded-full" />
    : slot.filled >= slot.needed ? <StatusBadge tone="success" label={t("shift.full")} className="rounded-full" /> : <StatusBadge label={t("shift.missing", { count: slot.needed - slot.filled })} className="rounded-full" />;
  const card = (slot: RosterSlot) => {
    const people = shiftPeople(context, slot.id), names = people.map((person) => person.name ?? t("volunteer"));
    return <li key={slot.id} data-shift-row={slot.title}>
      <button type="button" onClick={() => setOpen(slot.id)} className="flex w-full min-w-0 flex-col items-start px-3.5 pt-3.5 pb-3 text-start outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50">
        <span className="w-full truncate text-base font-semibold">{slot.title}</span>
        <span className="text-sm text-muted-foreground tabular-nums">{time(slot)}</span>
        <span className="mt-2.5 flex w-full items-center gap-2">
          {names.length > 0 && <span className="flex -space-x-1.5" role="img" aria-label={names.join(", ")}>
            {names.slice(0, 4).map((name, index) => <InitialsCircle key={index} name={name} className="size-8 ring-2 ring-card [&_[data-slot=avatar-fallback]]:text-xs" />)}
          </span>}
          {names.length > 4 && <span className="text-xs text-muted-foreground">{t("morePeople", { count: names.length - 4 })}</span>}
          <span className="ms-auto">{tag(slot)}</span>
        </span>
      </button>
    </li>;
  };

  const empty = filtered
    ? <EmptyState icon={Search} title={t("noMatches")} size="compact" action={<Button variant="outline" onClick={onClearSearch}>{t("clearSearch")}</Button>} />
    : <EmptyState illustration="emptyServing" icon={CalendarDays} title={t("emptyRota")} action={onCreate ? <Button className="rounded-full max-lg:w-full" onClick={onCreate}>{t("newShift")}</Button> : undefined} />;

  return <div className="space-y-4">
    <div data-rota-list="">
      {days.length === 0 ? empty : <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {days.map((group) => <section key={group.day} aria-label={dayLabel(group.day)} className="min-w-0 space-y-2">
          <h2 className="px-1 text-sm font-medium text-muted-foreground">{dayLabel(group.day)}</h2>
          <Card className="gap-0 overflow-hidden rounded-[20px] p-0 shadow-soft"><ul className="divide-y">{group.slots.map(card)}</ul></Card>
        </section>)}
      </div>}
    </div>

    <ShiftSheet context={context} slot={byId(open)} role={byId(open) ? role(byId(open)!) : ""} day={byId(open) ? dayLabel(byId(open)!.serviceDate) : ""} hours={byId(open) ? time(byId(open)!) : ""}
      commands={byId(open) ? commands(byId(open)!) : []} label={label} onCommand={(command) => { const slot = byId(open); if (slot) run(command, slot); }} onClose={() => setOpen(null)} />
    {manage && <AssignDialog context={context} slot={byId(assigning)} onClose={() => setAssigning(null)} />}
    {manage && <CancelShiftDialog context={context} slot={byId(cancelling)} onClose={() => setCancelling(null)} />}
  </div>;
}
