/** U07-03: asked before a story made from a ministry record goes out. A drawer from below on a phone, the shared dialog from 1024px. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PhoneDrawer } from "@/components/phone-drawer";
import { Button } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";

export function NamesQuestion({ open, onOpenChange, title, description, confirm, notYet, loses = false, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void;
  /** Another short question asked the same way; left out, it is the one about names. */ title?: string; /** One line under the question. */ description?: string;
  /** "Yes, publish", "Yes, post" or "Yes, schedule". */ confirm: string; /** What "not yet" leaves behind. */ notYet: string; /** Saying yes throws words away: red. */ loses?: boolean; onConfirm: () => Promise<void> }) {
  const t = useTranslations("NamesQuestion"), phone = useMediaQuery("(max-width: 1023.98px)"), [busy, setBusy] = useState(false);
  const question = title ?? t("question");
  if (!phone) return <ConfirmDialog open={open} onOpenChange={onOpenChange} tone={loses ? "destructive" : "neutral"} title={question} description={description} confirmLabel={confirm} cancelLabel={notYet} busyLabel={confirm} onConfirm={onConfirm} />;
  async function yes() { setBusy(true); try { await onConfirm(); onOpenChange(false); } finally { setBusy(false); } }
  return <PhoneDrawer fit open={open} onOpenChange={onOpenChange} title={<span className="block whitespace-normal">{question}</span>} busy={busy} data-names-question=""
    className="[&_[data-slot=sheet-header]]:pt-5 [&_[data-slot=sheet-header]]:pb-2">
    <div role="group" aria-label={question} className="grid gap-3 px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]" data-density="comfortable">
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
      <Button type="button" variant={loses ? "destructive" : "default"} className="h-12 w-full rounded-full" disabled={busy} onClick={() => void yes()}>{confirm}</Button>
      <Button type="button" variant="secondary" className="h-12 w-full rounded-full" disabled={busy} onClick={() => onOpenChange(false)}>{notYet}</Button>
    </div>
  </PhoneDrawer>;
}
