"use client";
import * as React from "react";
import { Check, X } from "lucide-react";
import { Dialog as SheetPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

/**
 * The phone bottom sheet of the founder's People reference (18 Dec 2026), a variant of its own so the shared Sheet (desktop and every other dialog) is unchanged:
 * a shaded backdrop, a white sheet with a 23px top radius and 10px 20px 24px padding, a 38 x 4 handle, a centred 20px title with a round close button, and 49px options
 * (icon, 15px label, 1px separator, a blue check on the chosen one).
 */
export const PhoneSheet = SheetPrimitive.Root;
export const PhoneSheetTrigger = SheetPrimitive.Trigger;
export const PhoneSheetClose = SheetPrimitive.Close;

export function PhoneSheetContent({ title, closeLabel, className, children, ...props }: Omit<React.ComponentProps<typeof SheetPrimitive.Content>, "title"> & { title: string; closeLabel: string }) {
  return <SheetPrimitive.Portal>
    <SheetPrimitive.Overlay data-slot="phone-sheet-overlay" className="fixed inset-0 z-50 bg-[var(--hv-shade)] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
    <SheetPrimitive.Content data-slot="phone-sheet" aria-describedby={undefined}
      className={cn("fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-[23px] bg-[var(--hv-menu)] px-5 pt-2.5 pb-[calc(24px+env(safe-area-inset-bottom))] outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-bottom data-[state=open]:animate-in data-[state=open]:slide-in-from-bottom data-[state=open]:duration-200", className)} {...props}>
      <div aria-hidden="true" className="mx-auto mb-[15px] h-1 w-[38px] rounded-[5px] bg-[var(--hv-handle)]" />
      <div className="mb-3.5 grid grid-cols-[44px_1fr_44px] items-center gap-2">
        <span aria-hidden="true" />
        <SheetPrimitive.Title className="truncate text-center text-xl font-[650] tracking-[-0.55px]">{title}</SheetPrimitive.Title>
        <SheetPrimitive.Close aria-label={closeLabel} className="relative flex size-11 items-center justify-center rounded-full bg-[var(--hv-slot)] outline-none hover:bg-[var(--hv-icon-hover)] focus-visible:ring-[3px] focus-visible:ring-ring/50"><X aria-hidden="true" className="size-[21px] stroke-[1.75]" /></SheetPrimitive.Close>
      </div>
      {children}
    </SheetPrimitive.Content>
  </SheetPrimitive.Portal>;
}

/** One 49px option: an icon, the label, a separator under it, and a blue check at the end when chosen. Works as a button or (with asChild) a link. */
export const phoneSheetOption = "flex h-[49px] w-full items-center justify-start gap-[13px] border-b border-[var(--hv-line)] px-0 text-[15px] font-normal outline-none last:border-b-0 hover:bg-transparent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-[21px] [&_svg]:shrink-0 [&_svg]:stroke-[1.75]";
export function PhoneSheetCheck({ show }: { show: boolean }) {
  return show ? <Check aria-hidden="true" className="ms-auto !size-[21px] text-[var(--hv-blue)]" /> : null;
}
