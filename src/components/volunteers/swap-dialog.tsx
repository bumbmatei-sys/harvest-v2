/** Derived from Shadcn UI Kit item dashboard-modal17 (premium), registry file modal-dialogs/21, registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens): the same people dialog as Assign, with one choice per row. Kit layout and markup, rewritten for Harvest data; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { phoneFormDialog } from "@/lib/phone-form";
import type { RosterSlot } from "@/lib/volunteer-roster-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { initials } from "@/lib/volunteer-roster-ui";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import type { RosterContext } from "./volunteers-screen";

/** A volunteer asks another member to take their place; the member accepts, then staff approve (the roster API holds the order). */
export function SwapDialog({ context, slot, onClose }: { context: RosterContext; slot: RosterSlot | null; onClose: () => void }) {
  const t = useTranslations("Volunteers");
  const [choice, setChoice] = useState(""), [busy, setBusy] = useState(false);
  const members = Object.entries(context.names.users).filter(([userId]) => userId !== context.me).sort((a, b) => a[1].localeCompare(b[1]));
  const close = () => { setChoice(""); onClose(); };
  async function send() {
    if (!slot || !choice) return;
    setBusy(true);
    const ok = await context.act({ action: "swap", slotId: slot.id, replacementUserId: choice });
    setBusy(false);
    if (ok) close();
  }
  return <Dialog open={slot !== null} onOpenChange={(open) => { if (!open) close(); }}>
    <DialogContent data-phone-form className={cn("max-h-[90dvh] overflow-y-auto sm:max-w-md", phoneFormDialog)} data-swap-dialog="">
      <DialogHeader><DialogTitle>{t("swapDialog.title")}</DialogTitle></DialogHeader>
      {members.length ? <RadioGroup value={choice} onValueChange={setChoice} aria-label={t("swapDialog.replacement")} className="gap-0 divide-y">
        {members.map(([userId, name]) => <Label key={userId} htmlFor={`swap-${userId}`} className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 font-normal">
          <Avatar className="border"><AvatarFallback className="text-xs">{initials(name)}</AvatarFallback></Avatar>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span>
          <RadioGroupItem id={`swap-${userId}`} value={userId} />
        </Label>)}
      </RadioGroup> : <p className="py-6 text-center text-sm text-muted-foreground">{t("swapDialog.none")}</p>}
      <DialogFooter className="gap-2">
        <Button type="button" variant="outline" className="min-h-11 lg:min-h-9" onClick={close}>{t("swapDialog.cancel")}</Button>
        <Button type="button" className="min-h-11 lg:min-h-9" disabled={!choice || busy} onClick={() => void send()}>{t("swapDialog.send")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
