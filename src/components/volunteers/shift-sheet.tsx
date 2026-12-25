/** Harvest-owned composition, no kit code of its own: the shared right Sheet, full screen with PhoneDetailHeader on a phone (as the ledger entry), the people as PersonRow (list-block24 avatars). Notes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { CalendarClock, Ellipsis, UsersRound, X } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { type RosterSlot } from "@/lib/volunteer-roster-ui";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { PersonRow, shiftPeople } from "./people";
import { shiftIcons } from "./shift-icons";
import type { ShiftCommand } from "./rota";
import type { RosterContext } from "./volunteers-screen";

/**
 * One shift: when, team, how many are needed, and the people on it (staff can take someone off). The viewer's own actions (can't serve, withdraw) are buttons; staff's Edit and Assign sit in the phone's More menu and in the desktop footer.
 */
export function ShiftSheet({ context, slot, role, when, commands, label, onCommand, onClose }: {
  context: RosterContext; slot: RosterSlot | null; role: string; when: string; commands: ShiftCommand[]; label: (command: ShiftCommand) => string;
  onCommand: (command: ShiftCommand) => void; onClose: () => void;
}) {
  const t = useTranslations("Volunteers"), phone = useMediaQuery("(max-width: 1023.98px)");
  const staffOnly: ShiftCommand[] = ["edit", "assign", "remind", "duplicate", "cancel", "delete"];
  const danger = (command: ShiftCommand) => command === "cancel" || command === "delete";
  const staff = commands.filter((command) => staffOnly.includes(command)), own = commands.filter((command) => !staffOnly.includes(command));
  const people = slot ? shiftPeople(context, slot.id) : [];
  const menu = staff.length > 0 ? <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("moreActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-52" sheetTitle={slot?.title}>{staff.map((command) => { const Icon = shiftIcons[command]; return <DropdownMenuItem key={command} className="min-h-11" variant={danger(command) ? "destructive" : "default"} onSelect={() => onCommand(command)}><Icon aria-hidden="true" />{label(command)}</DropdownMenuItem>; })}</DropdownMenuContent>
  </DropdownMenu> : undefined;
  return <Sheet open={slot !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <SheetContent side="right" showCloseButton={!phone} onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }} className="w-full gap-0 overflow-y-auto outline-none sm:max-w-md max-lg:pt-0" data-shift-sheet="">
      {phone && <PhoneDetailHeader title="" backLabel={t("back")} onBack={onClose} action={menu} />}
      {slot && <>
        <SheetHeader className="gap-2 max-lg:pt-1">
          <SheetTitle className="text-lg">{slot.title}</SheetTitle>
          <div className="flex flex-wrap gap-1.5">
            {slot.cancelledAt ? <StatusBadge tone="danger" label={t("shift.cancelled")} /> : slot.filled >= slot.needed && <Badge variant="secondary">{t("shift.full")}</Badge>}
          </div>
          {slot.cancelMessage && <p className="text-sm break-words" data-shift-message="">{slot.cancelMessage}</p>}
        </SheetHeader>
        <dl className="mx-4 divide-y rounded-xl border text-sm">
          <div className="flex min-h-11 items-center gap-3 px-4 py-2.5"><CalendarClock aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><dt className="sr-only">{t("shift.when")}</dt><dd className="min-w-0">{when}</dd></div>
          <div className="flex min-h-11 items-center gap-3 px-4 py-2.5"><UsersRound aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /><dt className="sr-only">{t("shift.team")}</dt><dd className="min-w-0 flex-1 truncate">{role}</dd>
            <dd className="tabular-nums text-muted-foreground">{t("filled", { filled: slot.filled, needed: slot.needed })}</dd></div>
        </dl>
        <section aria-label={t("shift.people")} className="space-y-1 px-4 pt-5">
          <h3 className="text-sm font-semibold">{t("shift.people")}</h3>
          {people.length ? <ul className="divide-y">{people.map((person) => <li key={person.assignment.id}><PersonRow name={person.name} you={person.mine}>
            {context.manage && !slot.cancelledAt && <Button type="button" variant="ghost" size="icon" className="max-lg:size-11" aria-label={t("shift.remove", { name: person.name ?? t("volunteer") })}
              onClick={() => void context.act({ action: "remove", slotId: slot.id, assignmentId: person.assignment.id })}><X aria-hidden="true" /></Button>}
          </PersonRow></li>)}</ul> : <p className="py-2 text-sm text-muted-foreground">{t("shift.nobody")}</p>}
        </section>
        {own.length > 0 && <div className="flex flex-col gap-2 px-4 pt-5 lg:flex-row lg:flex-wrap" data-shift-own="">
          {own.map((command, index) => <Button key={command} type="button" variant={index === 0 ? "default" : "outline"} className="min-h-11 lg:min-h-9" onClick={() => onCommand(command)}>{label(command)}</Button>)}
        </div>}
        {!phone && staff.length > 0 && <SheetFooter className="mt-auto flex-row flex-wrap justify-end gap-2 border-t">
          {staff.map((command) => <Button key={command} type="button" variant={command === "assign" ? "default" : danger(command) ? "destructive" : "outline"} onClick={() => onCommand(command)}>{label(command)}</Button>)}
        </SheetFooter>}
      </>}
    </SheetContent>
  </Sheet>;
}
