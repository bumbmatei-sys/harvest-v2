/** Harvest-owned composition of shared pieces, no kit code of its own: the shared phone sheet (a dialog on a computer) with InitialsCircle rows and the shared Textarea; ConfirmDialog for a delete, after the approved missing-screens drawing. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { RosterSlot } from "@/lib/volunteer-roster-ui";
import { InitialsCircle } from "@/components/initials-circle";
import { shiftPeople } from "./people";
import type { RosterContext } from "./volunteers-screen";

/** Calls a shift off: who is told, and a message for them if the leader wants one. A shift nobody answered is deleted instead. */
export function CancelShiftDialog({ context, slot, onClose }: { context: RosterContext; slot: RosterSlot | null; onClose: () => void }) {
  const t = useTranslations("Volunteers");
  const format = useFormatter();
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const people = slot ? shiftPeople(context, slot.id) : [];
  // Only people with an account are told; a name from People alone has no app to be told in.
  // Nobody on it and nobody waiting for an answer about it: there is no one to tell.
  const empty = Boolean(slot) && slot!.filled === 0 && !context.roster.requests.some((request) => request.slotId === slot!.id && request.state === "pending");
  const told = people.filter((person) => person.assignment.userId).length;
  const close = () => { setText(""); setFailed(false); onClose(); };
  if (empty) return <ConfirmDialog open onOpenChange={(open) => { if (!open) close(); }} title={t("shift.deleteTitle")} confirmLabel={t("shift.delete")} cancelLabel={t("shift.cancelKeep")}
    onConfirm={async () => { if (!await context.act({ action: "delete", slotId: slot!.id }, t("shift.deleteDone"))) return t("shift.cancelFailed"); }} />;
  const names = people.filter((person) => person.assignment.userId).map((person) => person.name?.trim().split(/\s+/)[0]);
  // First names while they are few and all known; a count otherwise.
  const whom = told && told <= 3 && names.every(Boolean) ? t("shift.cancelToldNames", { count: told, names: format.list(names as string[], { type: "conjunction" }) }) : t("shift.cancelTold", { count: told });
  async function confirm() {
    if (!slot) return;
    setBusy(true); setFailed(false);
    const done = await context.act({ action: "cancel", slotId: slot.id, message: text }, t("shift.cancelDone"));
    setBusy(false);
    if (done) close(); else setFailed(true);
  }
  return <PhoneSheet open={slot !== null} onOpenChange={(open) => { if (!open && !busy) close(); }}>
    {slot && <PhoneSheetContent data-discard-guard="" title={t("shift.cancelTitle")} closeLabel={t("shift.cancelKeep")} data-cancel-shift="">
      <div className="space-y-3 pb-1">
        {told > 0 && <p className="text-center text-sm text-muted-foreground">{whom}</p>}
        {people.length > 0 && <ul className="max-h-48 divide-y overflow-y-auto rounded-[15px] bg-foreground/[0.05] px-3" data-cancel-people="">{people.map((person) => <li key={person.assignment.id} className="flex min-h-[60px] items-center gap-3"><InitialsCircle name={person.name ?? t("volunteer")} /><span className="truncate text-base font-semibold">{person.name ?? t("volunteer")}</span></li>)}</ul>}
        <div className="space-y-2">
          <Label htmlFor="cancel-shift-message">{t("shift.cancelMessage")} <span className="font-normal text-muted-foreground">{t("shift.cancelOptional")}</span></Label>
          <Textarea id="cancel-shift-message" value={text} maxLength={500} onChange={(event) => setText(event.target.value)} />
        </div>
        {failed && <p role="alert" className="text-sm text-destructive">{t("shift.cancelFailed")}</p>}
        <Button type="button" variant="destructive" disabled={busy} className="h-12 w-full rounded-full text-sm font-semibold" onClick={() => void confirm()}>{t("shift.cancel")}</Button>
        <Button type="button" variant="secondary" disabled={busy} className="h-12 w-full rounded-full text-sm font-semibold" onClick={close}>{t("shift.cancelKeep")}</Button>
      </div>
    </PhoneSheetContent>}
  </PhoneSheet>;
}
