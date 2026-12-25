"use client";
import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";
import { dockPlusClass } from "@/components/phone-nav/app-dock";
import { rememberPlus } from "@/components/phone-nav/dock-motion";
import { GlassRim } from "@/components/ui/glass-rim";
import { cn } from "@/lib/utils";

/** The screen's create button (new post, channel or message) in the round place beside the community's dock, for those who may create there. */
export const DockCreate = forwardRef<HTMLButtonElement, React.ComponentProps<"button"> & { label: string }>(function DockCreate({ label, className, children, ...props }, ref) {
  const own = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => own.current!);
  // Going away with its screen, it says where it was, so the next bar can tuck it in.
  useLayoutEffect(() => { const node = own.current; return () => rememberPlus(node); }, []);
  return <button ref={own} type="button" aria-label={label} data-dock-create="" data-scroll-chrome="bottom"
    className={cn(dockPlusClass, "fixed right-[calc(15px+env(safe-area-inset-right))] bottom-[calc(15px+env(safe-area-inset-bottom))] z-[41] disabled:opacity-45 lg:hidden [&_svg]:size-[24px]", className)} {...props}>
    {children}<GlassRim />
  </button>;
});
