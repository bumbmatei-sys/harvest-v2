"use client";

import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/use-media-query";

/** The drawer on a phone; a dialog from 1024px. `footer` stays at the panel's foot while the content scrolls. `name` marks it for tests. */
export function ResponsivePanel({ open, onOpenChange, title, name, footer, children }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; name: string; footer?: React.ReactNode; children: React.ReactNode }) {
  const shell = useTranslations("ComponentsAppShell"), desktop = useMediaQuery("(min-width: 1024px)");
  const content = <><div className="min-h-0 flex-1 overflow-y-auto pb-2">{children}</div>{footer && <div className="shrink-0 border-t pt-3">{footer}</div>}</>;
  return desktop ? <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-md" aria-describedby={undefined} {...{ [name]: "" }}><DialogTitle>{title}</DialogTitle>{content}</DialogContent>
  </Dialog> : <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent title={title} closeLabel={shell("phoneBack")} className="mx-auto max-h-[90dvh] max-w-md" {...{ [name]: "" }}>{content}</PhoneSheetContent>
  </PhoneSheet>;
}
