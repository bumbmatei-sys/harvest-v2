"use client";
import * as React from "react";
import { ArrowLeft, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** From 1024px nothing opens as a phone drawer: the same sheet is a centred dialog, whatever height or width the caller gave the phone (founder, 23 Dec 2026). */
const desktopDialog = "lg:inset-x-auto lg:top-1/2 lg:bottom-auto lg:left-1/2 lg:h-auto lg:max-h-[85dvh] lg:w-[calc(100%-4rem)] lg:max-w-md lg:-translate-x-1/2 lg:-translate-y-1/2 lg:overflow-y-auto lg:rounded-[20px] lg:border-b lg:px-5 lg:pb-5 lg:data-[state=closed]:slide-out-to-bottom-4 lg:data-[state=open]:slide-in-from-bottom-4 lg:data-[state=closed]:fade-out-0 lg:data-[state=open]:fade-in-0";

/**
 * The phone bottom sheet of the founder's navigation reference (20 Dec 2026), composed from the installed shadcn Sheet (`ui/sheet`): a strongly dimmed, blurred backdrop, the
 * sheet surface with a 1px line and a 23px top radius, a 34 x 4 grip, a centred 17px title with a round filled close button (34px visual in a 44px target) and 56px rows
 * without dividers, a check at the end of the chosen one. Colours are the `--hv-sheet*`, `--hv-close`, `--hv-shade` and `--hv-handle` tokens (light and dark).
 */
export const PhoneSheet = Sheet;
export const PhoneSheetTrigger = SheetTrigger;
export const PhoneSheetClose = SheetClose;

/** `onOpenAutoFocus` for a drawer that opens with nothing to type in: the drawer takes the focus, not its X. */
export function focusSheet(event: Event) { event.preventDefault(); (event.target as HTMLElement).focus(); }

export function PhoneSheetContent({ title, closeLabel, back, className, children, staysOpen = false, onEscapeKeyDown, onInteractOutside, ...props }: Omit<React.ComponentProps<typeof SheetContent>, "title" | "side"> & { title: string; closeLabel: string;
  /** A view inside the sheet: the round back arrow at the left of the title. */ back?: { label: string; onBack: () => void };
  /** A question that must be answered: no close button, and Escape or a tap outside does nothing. */ staysOpen?: boolean }) {
  return <SheetContent side="bottom" showCloseButton={false} showHandle={false} aria-describedby={undefined} data-slot="phone-sheet"
    overlayClassName="bg-[var(--hv-shade)] backdrop-blur-[3px] data-[state=closed]:duration-200"
    className={cn("max-h-[88dvh] gap-0 rounded-t-[23px] border border-b-0 border-[var(--hv-sheet-line)] bg-[var(--hv-sheet)] px-4 pt-0 pb-[calc(24px+env(safe-area-inset-bottom))] text-popover-foreground shadow-none outline-none data-[state=closed]:duration-200 data-[state=open]:duration-200", className, desktopDialog)}
    {...props}
    onEscapeKeyDown={(event) => { if (staysOpen) event.preventDefault(); else onEscapeKeyDown?.(event); }}
    onInteractOutside={(event) => { if (staysOpen) event.preventDefault(); else onInteractOutside?.(event); }}>
    {/* The grip and title stay while long content scrolls under them, so the sheet can always be pulled down or closed. */}
    <div data-sheet-grip="" className="sticky top-0 z-10 shrink-0 bg-[var(--hv-sheet)] pt-2.5">
      <div aria-hidden="true" className="mx-auto mb-[13px] h-1 w-[34px] rounded-[5px] bg-[var(--hv-handle)] lg:invisible" />
      <div className="-mt-[5px] mb-[9px] grid grid-cols-[44px_1fr_44px] items-center gap-2">
        {back ? <button type="button" aria-label={back.label} onClick={back.onBack} className="relative flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="grid size-[34px] place-items-center rounded-full bg-[var(--hv-close)] hover:bg-[var(--hv-icon-hover)]"><ArrowLeft aria-hidden="true" className="size-5 stroke-[1.75] rtl:rotate-180" /></span></button> : <span aria-hidden="true" />}
        <SheetTitle className="truncate text-center text-[17px] font-[650] tracking-[-0.4px]">{title}</SheetTitle>
        {staysOpen ? <span aria-hidden="true" /> : <SheetClose data-sheet-dismiss="" aria-label={closeLabel} className="relative flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <span className="grid size-[34px] place-items-center rounded-full bg-[var(--hv-close)] hover:bg-[var(--hv-icon-hover)]"><X aria-hidden="true" className="size-5 stroke-[1.75]" /></span>
        </SheetClose>}
      </div>
    </div>
    {children}
  </SheetContent>;
}

/** One 56px option, no divider: an icon, the label, and a blue check at the end when chosen. Works as a button or (with asChild) a link. */
export const phoneSheetOption = "flex min-h-14 w-full items-center justify-start gap-[13px] px-0 text-[15px] font-normal outline-none hover:bg-transparent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-[21px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]";
export function PhoneSheetCheck({ show }: { show: boolean }) {
  return show ? <Check aria-hidden="true" className="ms-auto !size-[21px] text-[var(--hv-blue)]" /> : null;
}
