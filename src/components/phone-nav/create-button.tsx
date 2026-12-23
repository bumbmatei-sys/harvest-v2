/** Derived from Shadcn UI Kit item button-group15 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import { forwardRef } from "react";
import { PlusIcon } from "@/lib/phone-icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The round button of the phone menu (search, back, list add and more): the prototype's 38px circle (.hv-circle: card fill, 1px border) drawn on a
 * ::before inside a 44px tap target; `data-active="true"` (a filter is set) draws it with the primary border and accent fill of the toolbar's filter button. `dock` is the prototype's 44px create button beside the page pills (.hv-fab: control selection fill, control
 * border, dock shadow).
 */
const circle = "relative isolate size-11 shrink-0 rounded-full border-0 bg-transparent p-0 shadow-none hover:bg-transparent dark:hover:bg-transparent before:absolute before:-z-10 before:rounded-full before:border before:transition-colors before:content-['']";
export const PhoneRoundButton = forwardRef<HTMLButtonElement, React.ComponentProps<typeof Button> & { label: string; dock?: boolean; /** The reference's plain icon button: 37px, radius 12, no circle or border, inside a 44px tap area. */ plain?: boolean }>(function PhoneRoundButton({ label, dock = false, plain = false, className, children, ...props }, ref) {
  return <Button ref={ref} type="button" variant="ghost" data-round="" aria-label={label} className={cn(circle, dock
    ? "text-control-foreground before:inset-0 before:border-control-border before:bg-control-selected before:shadow-[0_3px_10px_color-mix(in_srgb,var(--shadow-color)_13%,transparent)] hover:before:bg-accent"
    : "before:inset-[3px] before:border-border before:bg-card hover:before:bg-accent data-[active=true]:before:border-primary data-[active=true]:before:bg-accent", plain && "[[data-unified-phone]_&]:before:inset-[3.5px] [[data-unified-phone]_&]:before:rounded-[12px] [[data-unified-phone]_&]:before:border-0 [[data-unified-phone]_&]:before:bg-transparent [[data-unified-phone]_&]:hover:before:bg-[var(--hv-icon-hover)] [[data-unified-phone]_&_svg]:size-[21px]", className)} {...props}>
    {children}
  </Button>;
});

/** The round 44px create button beside the page pills; it opens the create menu (used as that sheet's trigger). */
export const PhoneCreateButton = forwardRef<HTMLButtonElement, React.ComponentProps<typeof Button> & { label: string }>(function PhoneCreateButton(props, ref) {
  return <PhoneRoundButton ref={ref} data-phone-create dock {...props}><PlusIcon aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>;
});
