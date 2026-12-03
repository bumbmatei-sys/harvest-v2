/** Derived from Shadcn UI Kit item button-group15 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1). Local changes: docs/ui-sources.md. */
"use client";
import { forwardRef } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The round 44px outline button of the phone menu: the create button beside the page pills and the search button in the phone header. */
export const PhoneRoundButton = forwardRef<HTMLButtonElement, React.ComponentProps<typeof Button> & { label: string }>(function PhoneRoundButton({ label, className, children, ...props }, ref) {
  return <Button ref={ref} type="button" variant="outline" data-round="" aria-label={label} className={cn("size-11 shrink-0 rounded-full bg-card/95 p-0 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/80", className)} {...props}>
    {children}
  </Button>;
});

/** The round 44px create button beside the page pills; it opens the create menu (used as that sheet's trigger). */
export const PhoneCreateButton = forwardRef<HTMLButtonElement, React.ComponentProps<typeof Button> & { label: string }>(function PhoneCreateButton(props, ref) {
  return <PhoneRoundButton ref={ref} data-phone-create {...props}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>;
});
