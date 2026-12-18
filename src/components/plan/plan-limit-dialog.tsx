/** Derived from Shadcn UI Kit item dashboard-modal10 (premium), registry retrieved 2026-12-17, approved 2026-12-17 (Plan and usage screens, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAmount } from "@/components/plan/use-allowance";
import type { PlanLimitRefusal } from "@/lib/plan-limit";

/**
 * "Limit reached": names the meter and its limit, offers See plans to owners (the plan screen) and asks everyone else to tell an owner. No trial
 * and no price: billing is not open.
 */
export function PlanLimitDialog({ refusal, canSeePlans, onClose, onSeePlans }: { refusal: PlanLimitRefusal | null; canSeePlans: boolean; onClose: () => void; onSeePlans: () => void }) {
  const t = useTranslations("Plans"), amount = useAmount();
  const description = refusal ? t("dialog.description", { limit: amount(refusal.meter, refusal.limit), meter: t(`meters.${refusal.meter}`) }) : "";
  return <Dialog open={refusal !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="sm:max-w-md" data-plan-limit-dialog="">
      <DialogHeader>
        <DialogTitle>{t("dialog.title")}</DialogTitle>
        <DialogDescription>{canSeePlans ? description : `${description} ${t("dialog.askOwner")}`}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" className="min-h-11 md:min-h-9" onClick={onClose}>{t("dialog.notNow")}</Button>
        {canSeePlans && <Button className="min-h-11 md:min-h-9" onClick={onSeePlans}>{t("dialog.seePlans")}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
