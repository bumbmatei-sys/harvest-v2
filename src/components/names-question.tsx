/** U07-03: asked before a story made from a ministry record goes out. A drawer from below on a phone, the shared dialog from 1024px. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";

export function NamesQuestion({ open, onOpenChange, confirm, notYet, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void;
  /** "Yes, publish", "Yes, post" or "Yes, schedule". */ confirm: string; /** What "not yet" leaves behind. */ notYet: string; onConfirm: () => Promise<void> }) {
  const t = useTranslations("NamesQuestion"), phone = useMediaQuery("(max-width: 1023.98px)"), [busy, setBusy] = useState(false);
  if (!phone) return <ConfirmDialog open={open} onOpenChange={onOpenChange} tone="neutral" title={t("question")} confirmLabel={confirm} cancelLabel={notYet} busyLabel={confirm} onConfirm={onConfirm} />;
  async function yes() { setBusy(true); try { await onConfirm(); onOpenChange(false); } finally { setBusy(false); } }
  return <PhoneDrawer fit open={open} onOpenChange={onOpenChange} title={<span className="block whitespace-normal">{t("question")}</span>} busy={busy} data-names-question="">
    <div role="group" aria-label={t("question")} className="grid gap-2 px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]" data-density="comfortable">
      <Button type="button" className="h-12 w-full rounded-full bg-foreground text-background hover:bg-foreground/90" disabled={busy} onClick={() => void yes()}>{confirm}</Button>
      <Button type="button" variant="secondary" className="h-12 w-full rounded-full" disabled={busy} onClick={() => onOpenChange(false)}>{notYet}</Button>
    </div>
  </PhoneDrawer>;
}
