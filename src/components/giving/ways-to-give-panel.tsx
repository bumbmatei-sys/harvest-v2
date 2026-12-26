/** Harvest-owned composition: the shared phone drawer (drawer1) on a phone, the shared Dialog on a computer. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PhoneDrawer } from "@/components/phone-drawer";
import { useFormLayout } from "@/hooks/use-form-layout";
import { useMediaQuery } from "@/hooks/use-media-query";

export function GivingPanel({ title, onClose, onBack, busy, dirty, children, ...rest }: {
  title: string; onClose: () => void; /** A second step: the arrow back to the first. */ onBack?: () => void; busy?: boolean; dirty?: boolean; children: React.ReactNode;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
  const sheet = useTranslations("ComponentsUiSheet"), [asking, setAsking] = useState(false);
  const phone = useFormLayout(true, useMediaQuery("(max-width: 1023.98px)"));
  if (phone) return <PhoneDrawer open onOpenChange={(open) => { if (!open) onClose(); }} title={title} onBack={onBack} busy={busy} dirty={dirty} {...rest}>
    <div className="grid gap-4 px-[18px] pt-1 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{children}</div>
  </PhoneDrawer>;
  return <><Dialog open onOpenChange={(open) => { if (open || busy) return; if (dirty) setAsking(true); else onClose(); }}>
    <DialogContent dirty={false} className="max-h-[90dvh] max-w-[470px] gap-4 overflow-y-auto rounded-[26px] p-[22px]" aria-describedby={undefined} {...rest}>
      <DialogHeader><DialogTitle className="text-center text-lg">{title}</DialogTitle></DialogHeader>
      <div className="grid gap-4">{children}</div>
    </DialogContent>
  </Dialog>
  {/* The drawer asks by itself; the computer window asks here, in the same words. */}
  <ConfirmDialog open={asking} onOpenChange={setAsking} title={sheet("discardTitle")} description={sheet("discardBody")} confirmLabel={sheet("discard")} cancelLabel={sheet("keepEditing")} onConfirm={async () => { setAsking(false); onClose(); }} /></>;
}
