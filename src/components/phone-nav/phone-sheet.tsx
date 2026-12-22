"use client";
import * as React from "react";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/**
 * The phone bottom sheet of the founder's navigation reference (20 Dec 2026), composed from the installed shadcn Sheet (`ui/sheet`): a strongly dimmed, blurred backdrop, the
 * sheet surface with a 1px line and a 23px top radius, a 34 x 4 grip, a centred 17px title with a round filled close button (34px visual in a 44px target) and 56px rows
 * without dividers, a check at the end of the chosen one. Colours are the `--hv-sheet*`, `--hv-close`, `--hv-shade` and `--hv-handle` tokens (light and dark).
 */
export const PhoneSheet = Sheet;
export const PhoneSheetTrigger = SheetTrigger;
export const PhoneSheetClose = SheetClose;

export function PhoneSheetContent({ title, closeLabel, className, children, ...props }: Omit<React.ComponentProps<typeof SheetContent>, "title" | "side"> & { title: string; closeLabel: string }) {
  return <SheetContent side="bottom" showCloseButton={false} showHandle={false} aria-describedby={undefined} data-slot="phone-sheet"
    overlayClassName="bg-[var(--hv-shade)] backdrop-blur-[3px]"
    className={cn("max-h-[88dvh] gap-0 rounded-t-[23px] border border-b-0 border-[var(--hv-sheet-line)] bg-[var(--hv-sheet)] px-4 pt-0 pb-[calc(24px+env(safe-area-inset-bottom))] text-popover-foreground shadow-none outline-none data-[state=closed]:duration-200 data-[state=open]:duration-200", className)} {...props}>
    {/* The grip and title stay while long content scrolls under them, so the sheet can always be pulled down or closed. */}
    <div data-sheet-grip="" className="sticky top-0 z-10 shrink-0 bg-[var(--hv-sheet)] pt-2.5">
      <div aria-hidden="true" className="mx-auto mb-[13px] h-1 w-[34px] rounded-[5px] bg-[var(--hv-handle)]" />
      <div className="-mt-[5px] mb-[9px] grid grid-cols-[44px_1fr_44px] items-center gap-2">
        <span aria-hidden="true" />
        <SheetTitle className="truncate text-center text-[17px] font-[650] tracking-[-0.4px]">{title}</SheetTitle>
        <SheetClose data-sheet-dismiss="" aria-label={closeLabel} className="relative flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="grid size-[34px] place-items-center rounded-full bg-[var(--hv-close)] hover:bg-[var(--hv-icon-hover)]"><X aria-hidden="true" className="size-5 stroke-[1.75]" /></span>
        </SheetClose>
      </div>
    </div>
    {children}
  </SheetContent>;
}

/**
 * A phone sheet that is a centred dialog from 1024px (founder, 22 Dec 2026: Customize Home on desktop). Inside `PhoneSheet`, whose root the shadcn
 * Dialog shares, so the trigger and `PhoneSheetClose` work in both.
 */
export function PhoneSheetOrDialog({ title, closeLabel, children }: { title: string; closeLabel: string; children: React.ReactNode }) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  if (!desktop) return <PhoneSheetContent title={title} closeLabel={closeLabel}>{children}</PhoneSheetContent>;
  return <DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
    <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
    <div>{children}</div>
  </DialogContent>;
}

/** One 56px option, no divider: an icon, the label, and a blue check at the end when chosen. Works as a button or (with asChild) a link. */
export const phoneSheetOption = "flex min-h-14 w-full items-center justify-start gap-[13px] px-0 text-[15px] font-normal outline-none hover:bg-transparent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-[21px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]";
export function PhoneSheetCheck({ show }: { show: boolean }) {
  return show ? <Check aria-hidden="true" className="ms-auto !size-[21px] text-[var(--hv-blue)]" /> : null;
}
