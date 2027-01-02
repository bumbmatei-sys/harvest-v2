import { cn } from "@/lib/utils";

/** The one look of the phone dock: the main app's and a community's are the same pill. Its spacing is in pixels: larger text must not squeeze the pill. */
export const dockRootClass = "pointer-events-none fixed inset-x-0 bottom-0 z-40 flex items-end gap-[10px] pb-[calc(15px+env(safe-area-inset-bottom))] pl-[calc(15px+env(safe-area-inset-left))] pr-[calc(15px+env(safe-area-inset-right))] lg:hidden";
export const dockPanelClass = "pointer-events-auto relative min-w-0 flex-1 overflow-hidden border border-[var(--hv-dock-line)] shadow-[var(--hv-dock-shadow)] backdrop-blur-[24px]";
export const dockRowClass = "relative flex h-[58px] touch-pan-y items-center gap-[2px] px-[6px] py-[5px]";
export const dockSelectionClass = "bg-[image:var(--hv-dock-active)] shadow-[var(--hv-dock-glow)]";
export const dockChosenClass = "bg-[image:var(--hv-dock-active)] text-[var(--hv-dock-active-fg)] shadow-[var(--hv-dock-glow)] [&_svg:first-child]:[filter:var(--hv-dock-icon-glow)]";
export const dockTabClass = (chosen: boolean) => cn("relative flex h-full min-w-0 flex-1 items-center justify-center rounded-[25px] text-xs text-[var(--hv-dock-icon)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-45", chosen && dockChosenClass);
export const dockDotClass = "absolute top-[5px] right-[17%] size-[7px] rounded-full border border-[var(--hv-dock-open)] bg-[var(--hv-dot)]";
export const dockFadeClass = "pointer-events-none h-[100px] bg-[linear-gradient(transparent,color-mix(in_srgb,var(--hv-fade)_94%,transparent)_75%)]";
