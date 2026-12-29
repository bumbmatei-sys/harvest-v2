/** Derived from Shadcn UI Kit item dashboard-modal10 (premium), registry retrieved 2026-12-17, approved 2026-12-17 (Plan and usage screens, 17 Dec 2026). Local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAmount } from "@/components/plan/use-allowance";
import type { PlanLimitRefusal } from "@/lib/plan-limit";

/**
 * "Limit reached" (missing-screens `limit`): the meter, how much of it is used, See plans for owners (everyone else reads "Ask an owner") and,
 * only when this person may remove one, the way to remove. No trial and no price: billing is not open.
 */
export function PlanLimitDialog({ refusal, canSeePlans, remove, onClose, onSeePlans }: {
  refusal: PlanLimitRefusal | null; canSeePlans: boolean; remove?: { label: "removeAccount" | "removeMember"; onRemove: () => void }; onClose: () => void; onSeePlans: () => void;
}) {
  const t = useTranslations("Plans"), amount = useAmount();
  const isPaidOnly = refusal !== null && (refusal.reason === "plan_feature" || refusal.limit === 0);
  return <PhoneSheet open={refusal !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <PhoneSheetContent title={t(isPaidOnly ? "dialog.featureTitle" : "dialog.title")} closeLabel={t("dialog.close")} className="overflow-y-auto" data-plan-limit-dialog=""
      // Focus rests on the window itself when it opens, so no control shows a focus ring before anyone has used the keyboard.
      onOpenAutoFocus={(event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); }}>
      {refusal && <div className="flex flex-col gap-3">
        <div className="rounded-2xl bg-muted p-4" data-plan-limit-meter="">
          <p className="text-sm text-muted-foreground first-letter:uppercase">{t(`meters.${refusal.meter}`)}</p>
          {isPaidOnly ? <>
            <p className="mt-1 text-2xl font-bold tracking-tight">{t("notIncluded")}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t("dialog.featureDescription")}</p>
          </> : <>
            <p className="mt-1 text-3xl font-bold tracking-tight">{t("dialog.used", { used: amount(refusal.meter, refusal.used ?? refusal.limit), limit: amount(refusal.meter, refusal.limit) })}</p>
            <Progress aria-label={t(`meters.${refusal.meter}`)} className="mt-3" value={refusal.limit > 0 ? Math.min(100, ((refusal.used ?? refusal.limit) / refusal.limit) * 100) : 100} />
          </>}
        </div>
        {canSeePlans ? <Button size="lg" className="min-h-12 w-full rounded-full text-base font-semibold" data-accent-action="" onClick={onSeePlans}>{t("dialog.seePlans")}</Button>
          : <p className="py-2 text-center text-base font-medium">{t("dialog.askOwner")}</p>}
        {remove && !isPaidOnly && <Button size="lg" variant="secondary" className="min-h-12 w-full rounded-full text-base font-semibold" onClick={remove.onRemove}>{t(`dialog.${remove.label}`)}</Button>}
      </div>}
    </PhoneSheetContent>
  </PhoneSheet>;
}
