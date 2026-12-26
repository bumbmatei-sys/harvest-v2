/** Harvest-owned composition after the approved drawing (missing-screens, "shift"): the shared Sheet on a phone and Dialog on a computer, the phone header band, a soft card with the team tile and initials circles, and the shared phone sheet for the menu. No kit code. Notes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ellipsis, UserMinus, UsersRound } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { type RosterSlot } from "@/lib/volunteer-roster-ui";
import { InitialsCircle } from "@/components/initials-circle";
import { AppTile } from "@/components/phone-nav/app-dock";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { shiftPeople, type ShiftPerson } from "./people";
import { shiftIcons } from "./shift-icons";
import type { ShiftCommand } from "./rota";
import type { RosterContext } from "./volunteers-screen";

const staffOnly: ShiftCommand[] = ["edit", "assign", "remind", "duplicate", "cancel", "delete"];
const danger = (command: ShiftCommand) => command === "cancel" || command === "delete";
const row = "flex min-h-[66px] w-full items-center gap-3 px-3.5 py-2.5 text-start";

/**
 * One shift: its team, hours and places, then the people on it with their answers (staff take someone off from the person's row). The viewer's own actions
 * (can't serve, withdraw) are buttons; staff's actions sit in the phone's menu, and on a computer behind "Assign people" and the menu beside it.
 */
export function ShiftSheet({ context, slot, role, day, hours, commands, label, onCommand, onClose }: {
  context: RosterContext; slot: RosterSlot | null; role: string; day: string; hours: string; commands: ShiftCommand[]; label: (command: ShiftCommand) => string;
  onCommand: (command: ShiftCommand) => void; onClose: () => void;
}) {
  const t = useTranslations("Volunteers"), phone = useMediaQuery("(max-width: 1023.98px)");
  const [drawer, setDrawer] = useState(false);
  const staff = commands.filter((command) => staffOnly.includes(command)), own = commands.filter((command) => !staffOnly.includes(command));
  const rest = staff.filter((command) => command !== "assign");
  const people = slot ? shiftPeople(context, slot.id) : [];
  const answer = (person: ShiftPerson) => {
    const declined = context.roster.requests.some((request) => request.slotId === slot?.id && request.userId === person.assignment.userId && request.state === "pending");
    return declined ? <StatusBadge tone="warning" label={t("shift.cannot")} /> : person.assignment.confirmedAt ? <StatusBadge tone="success" label={t("shift.coming")} /> : <StatusBadge label={t("shift.asked")} />;
  };
  const face = (person: ShiftPerson) => <>
    <InitialsCircle name={person.name ?? t("volunteer")} />
    <span className="min-w-0 flex-1 truncate text-base font-semibold">{person.name ?? t("volunteer")}{person.mine && <span className="ms-1.5 text-sm font-normal text-muted-foreground">{t("youTag")}</span>}</span>
    {!slot?.cancelledAt && answer(person)}
  </>;
  const content = slot && <>
        {phone && <div className="phone-header-curve phone-header-pin mb-4"><PhoneDetailHeader title={slot.title} subtitle={day} backLabel={t("back")} onBack={onClose}
          action={staff.length > 0 ? <PhoneRoundButton label={t("moreActions")} onClick={() => setDrawer(true)}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton> : undefined} /></div>}
        {phone ? <SheetHeader className="sr-only"><SheetTitle>{slot.title}</SheetTitle><p>{day}</p></SheetHeader>
          : <DialogHeader className="p-4 pe-12 text-start"><DialogTitle className="text-lg">{slot.title}</DialogTitle><p className="text-sm text-muted-foreground">{day}</p></DialogHeader>}
        <div className="px-4">
          <Card className="gap-0 overflow-hidden rounded-[20px] p-0 shadow-soft">
            {slot.cancelledAt && <div className="space-y-1.5 border-b px-3.5 py-3"><StatusBadge tone="danger" label={t("shift.cancelled")} />
              {slot.cancelMessage && <p className="text-sm break-words" data-shift-message="">{slot.cancelMessage}</p>}</div>}
            <div className={cn(row, "border-b")} data-shift-team="">
              <AppTile app={{ icon: UsersRound, tone: "violet" }} className="size-10 rounded-xl" />
              <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold">{role}</span><span className="block text-sm whitespace-nowrap text-muted-foreground tabular-nums">{hours}</span></span>
              {!slot.cancelledAt && <StatusBadge tone={slot.filled >= slot.needed ? "success" : "neutral"} label={slot.filled >= slot.needed ? t("shift.full") : t("filled", { filled: slot.filled, needed: slot.needed })} />}
            </div>
            <ul aria-label={t("shift.people")} className="divide-y">
              {people.map((person) => <li key={person.assignment.id}>{context.manage && !slot.cancelledAt ? <DropdownMenu>
                <DropdownMenuTrigger asChild><button type="button" className={cn(row, "outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50")} aria-label={t("shift.personActions", { name: person.name ?? t("volunteer") })}>{face(person)}</button></DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56" sheetTitle={person.name ?? t("volunteer")}>
                  <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => void context.act({ action: "remove", slotId: slot.id, assignmentId: person.assignment.id })}><UserMinus aria-hidden="true" />{t("shift.remove", { name: person.name ?? t("volunteer") })}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu> : <div className={row}>{face(person)}</div>}</li>)}
              {!people.length && <li className={cn(row, "text-sm text-muted-foreground")}>{t("shift.nobody")}</li>}
            </ul>
          </Card>
        </div>
        {own.length > 0 && <div className="flex flex-col gap-2 px-4 pt-5 lg:flex-row lg:flex-wrap" data-shift-own="">
          {own.map((command, index) => <Button key={command} type="button" variant={index === 0 ? "default" : "outline"} className="min-h-11 lg:min-h-9" onClick={() => onCommand(command)}>{label(command)}</Button>)}
        </div>}
        {!phone && staff.length > 0 && <div className="mt-4 flex justify-end gap-2 border-t px-4 pt-4">
          {staff.includes("assign") && <Button type="button" onClick={() => onCommand("assign")}>{label("assign")}</Button>}
          {rest.length > 0 && <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" aria-label={t("moreActions")}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">{rest.map((command) => { const Icon = shiftIcons[command]; return <DropdownMenuItem key={command} variant={danger(command) ? "destructive" : "default"} onSelect={() => onCommand(command)}><Icon aria-hidden="true" />{label(command)}</DropdownMenuItem>; })}</DropdownMenuContent>
          </DropdownMenu>}
        </div>}
        {/* The phone's menu as drawn: the rows in one soft grey card, the screen behind dimmed like every drawer. */}
        <PhoneSheet open={phone && drawer} onOpenChange={setDrawer}>
          <PhoneSheetContent title={slot.title} closeLabel={t("back")} data-shift-actions="">
            <div className="divide-y overflow-hidden rounded-[18px] bg-foreground/[0.05] px-3.5">
              {staff.map((command) => { const Icon = shiftIcons[command]; return <button key={command} type="button" onClick={() => { setDrawer(false); onCommand(command); }}
                className={cn("flex min-h-[64px] w-full items-center gap-3 text-base font-semibold outline-none focus-visible:underline", danger(command) && "text-destructive")}><Icon aria-hidden="true" className="size-[18px]" />{label(command)}</button>; })}
            </div>
          </PhoneSheetContent>
        </PhoneSheet>
  </>;
  const close = (open: boolean) => { if (!open) onClose(); };
  const focusPanel = (event: Event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); };
  // A full-screen view on a phone, a dialog in the middle on a computer.
  return phone ? <Sheet open={slot !== null} onOpenChange={close}>
    <SheetContent side="right" showCloseButton={false} onOpenAutoFocus={focusPanel} className="w-full gap-0 overflow-y-auto bg-background outline-none sm:max-w-md max-lg:pt-0" data-shift-sheet="">{content}</SheetContent>
  </Sheet> : <Dialog open={slot !== null} onOpenChange={close}>
    <DialogContent onOpenAutoFocus={focusPanel} aria-describedby={undefined} className="max-h-[85dvh] gap-0 overflow-y-auto bg-background p-0 pb-4 outline-none sm:max-w-md" data-shift-sheet="">{content}</DialogContent>
  </Dialog>;
}
