/** Derived from Shadcn UI Kit item drawer1 (free), registry retrieved 2026-12-04, approved 4 Dec 2026 (phone Docs and blog editor). Local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeft, ChevronsDown, ChevronsUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

/**
 * The phone bottom drawer: the kit drawer's header (a centred title), body and footer on Harvest's bottom Sheet (no drawer library), with 25px top
 * corners and 44px controls. `size="full"` opens it over the whole screen with a back arrow (a full-screen detail view, like a native app);
 * `expandable` adds a button that grows an auto-height drawer to the full height; `onBack` puts a back arrow there instead (a drawer's second level). `trailing` replaces the close button (for example Done).
 */
export function PhoneDrawer({ open, onOpenChange, title, description, children, footer, size = "auto", expandable = false, fit = false, busy, dirty, trailing, onBack, className, bodyClassName, onCloseAutoFocus, ...rest }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: React.ReactNode; description?: string; children: React.ReactNode; footer?: React.ReactNode;
  size?: "auto" | "full"; expandable?: boolean; /** A short menu: it may also shrink while open. */ fit?: boolean; busy?: boolean; dirty?: boolean; trailing?: React.ReactNode; onBack?: () => void; className?: string; bodyClassName?: string; onCloseAutoFocus?: (event: Event) => void;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
  const t = useTranslations("ComponentsPhoneDrawer");
  const [grown, setGrown] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setGrown(false);
  }
  const full = size === "full" || grown;
  return <Sheet open={open} onOpenChange={(next) => { if (!next) setGrown(false); onOpenChange(next); }}>
    <SheetContent side="bottom" showCloseButton={false} showHandle={!full} fit={fit || full || expandable} busy={busy} dirty={dirty} {...(description ? {} : { "aria-describedby": undefined })} onCloseAutoFocus={onCloseAutoFocus} {...rest}
      className={cn("gap-0 overflow-hidden rounded-t-[25px] p-0", full ? "h-[100dvh] max-h-[100dvh] rounded-t-none pt-[env(safe-area-inset-top)] max-lg:h-[100dvh] max-lg:max-h-[100dvh]" : "max-h-[85dvh]", className)}>
      <SheetHeader className="grid min-h-14 shrink-0 grid-cols-[2.75rem_1fr_2.75rem] items-center gap-1 px-2 py-1">
        {onBack || size === "full" ? <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("back")} {...(onBack ? {} : { "data-sheet-dismiss": "" })} onClick={() => (onBack ?? (() => onOpenChange(false)))()}><ArrowLeft aria-hidden="true" /></Button>
          : expandable ? <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={grown ? t("shrink") : t("expand")} aria-pressed={grown} onClick={() => setGrown((g) => !g)}>{grown ? <ChevronsDown aria-hidden="true" /> : <ChevronsUp aria-hidden="true" />}</Button>
          : <span aria-hidden="true" />}
        <SheetTitle className="min-w-0 truncate text-center text-base font-semibold">{title}</SheetTitle>
        {trailing ?? (size === "full" ? <span aria-hidden="true" /> : <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={t("close")} data-sheet-dismiss="" onClick={() => onOpenChange(false)}><X aria-hidden="true" /></Button>)}
        {description ? <SheetDescription className="sr-only">{description}</SheetDescription> : null}
      </SheetHeader>
      <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", bodyClassName)}>{children}</div>
      {footer && <SheetFooter className="shrink-0 border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</SheetFooter>}
    </SheetContent>
  </Sheet>;
}
