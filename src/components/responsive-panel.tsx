"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/use-media-query";

const noop = () => () => {};

/** The drawer on a phone; a dialog from 1024px, decided when it opens (a resize does not swap an open panel). `footer` stays at the panel's foot while the content scrolls. `name` marks it for tests. */
export function ResponsivePanel({ open, onOpenChange, title, name, footer, children, busy }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; name: string; footer?: React.ReactNode; children: React.ReactNode; /** Something is being saved: the phone sheet cannot be dismissed. */ busy?: boolean }) {
  const shell = useTranslations("ComponentsAppShell"), live = useMediaQuery("(min-width: 1024px)");
  // A panel open at the first load waits for the browser's width.
  const hydrated = useSyncExternalStore(noop, () => true, () => false), [held, setHeld] = useState<boolean | null>(null);
  if (!open && held !== null) setHeld(null);
  if (open && held === null && hydrated) setHeld(live);
  const desktop = held ?? live;
  const content = <><div className="min-h-0 flex-1 overflow-y-auto pb-2">{children}</div>{footer && <div className="shrink-0 border-t pt-3">{footer}</div>}</>;
  return desktop ? <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-md" aria-describedby={undefined} {...{ [name]: "" }}><DialogTitle className="px-11 text-center">{title}</DialogTitle>{content}</DialogContent>
  </Dialog> : <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent busy={busy} title={title} closeLabel={shell("phoneBack")} className="mx-auto max-h-[90dvh] max-w-md" {...{ [name]: "" }}>{content}</PhoneSheetContent>
  </PhoneSheet>;
}
