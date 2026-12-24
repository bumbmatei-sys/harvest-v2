/** Harvest-owned composition of shared pieces, no kit code of its own: ConfirmDialog with PersonRow and the shared Textarea, after the approved missing-screens drawing. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { RosterSlot } from "@/lib/volunteer-roster-ui";
import { PersonRow, shiftPeople } from "./people";
import type { RosterContext } from "./volunteers-screen";

/** Calls a shift off: who is told, and a message for them if the leader wants one. */
export function CancelShiftDialog({ context, slot, onClose }: { context: RosterContext; slot: RosterSlot | null; onClose: () => void }) {
  const t = useTranslations("Volunteers");
  const [text, setText] = useState("");
  const people = slot ? shiftPeople(context, slot.id) : [];
  // Only people with an account are told; a name from People alone has no app to be told in.
  const told = people.filter((person) => person.assignment.userId).length;
  const close = () => { setText(""); onClose(); };
  return <ConfirmDialog open={slot !== null} onOpenChange={(open) => { if (!open) close(); }} title={t("shift.cancelTitle")}
    description={told ? t("shift.cancelTold", { count: told }) : undefined} confirmLabel={t("shift.cancel")} cancelLabel={t("shift.cancelKeep")}
    onConfirm={async () => {
      if (slot && !await context.act({ action: "cancel", slotId: slot.id, message: text }, t("shift.cancelDone"))) return t("shift.cancelFailed");
    }}>
    {people.length > 0 && <ul className="max-h-40 divide-y overflow-y-auto rounded-xl border px-3" data-cancel-people="">{people.map((person) => <li key={person.assignment.id}><PersonRow name={person.name} you={person.mine} /></li>)}</ul>}
    <div className="space-y-2">
      <Label htmlFor="cancel-shift-message">{t("shift.cancelMessage")} <span className="font-normal text-muted-foreground">{t("shift.cancelOptional")}</span></Label>
      <Textarea id="cancel-shift-message" value={text} maxLength={500} onChange={(event) => setText(event.target.value)} />
    </div>
  </ConfirmDialog>;
}
