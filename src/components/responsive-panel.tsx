"use client";

import { useTranslations } from "next-intl";
import { PhoneSheet, PhoneSheetContent } from "@/components/phone-nav/phone-sheet";

/** The shared drawer: at the bottom on a phone, a centred window from 1024px (large corners, blurred page, the same X). `footer` stays at the panel's foot while the content scrolls. `name` marks it for tests. */
export function ResponsivePanel({ open, onOpenChange, title, name, footer, plainFooter, fit, quietFocus, wide, children, busy }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; name: string; footer?: React.ReactNode; /** No line above the footer (a drawing that shows none). */ plainFooter?: boolean; /** The phone drawer ends where its content does, also after it gets shorter. */ fit?: boolean; /** Opening puts the focus on the panel itself, so no control shows a focus ring until the keyboard moves there. */ quietFocus?: boolean; children: React.ReactNode; /** Something is being saved: the phone sheet cannot be dismissed. */ busy?: boolean; /** A wide window on a computer, for a grid of pictures. */ wide?: boolean }) {
  const shell = useTranslations("ComponentsAppShell");
  return <PhoneSheet open={open} onOpenChange={onOpenChange}>
    <PhoneSheetContent busy={busy} fit={fit} {...(quietFocus ? { onOpenAutoFocus: (event: Event) => { event.preventDefault(); (event.currentTarget as HTMLElement).focus(); } } : {})} title={title} closeLabel={shell("phoneBack")} className={wide ? "mx-auto max-h-[90dvh] max-w-md lg:max-w-4xl!" : "mx-auto max-h-[90dvh] max-w-md"} {...{ [name]: "" }}>
      <div className="min-h-0 flex-1 overflow-y-auto pb-2">{children}</div>{footer && <div className={plainFooter ? "shrink-0 pt-3" : "shrink-0 border-t pt-3"}>{footer}</div>}
    </PhoneSheetContent>
  </PhoneSheet>;
}
