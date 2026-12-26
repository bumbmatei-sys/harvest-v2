"use client";
import type { LucideIcon } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { HelpState } from "@/lib/help";
import { cn } from "@/lib/utils";

const tones = { violet: "bg-[var(--hv-tile-violet)]", blue: "bg-[var(--hv-tile-blue)]", green: "bg-[var(--hv-tile-green)]", orange: "bg-[var(--hv-tile-orange)]", slate: "bg-[var(--hv-tile-slate)]", red: "bg-[var(--hv-tile-flag)]", gold: "bg-[var(--hv-tile-bulb)]" } as const;
export type HelpTone = keyof typeof tones;

/** The coloured square that stands before a Help row. */
export function Tile({ icon: Icon, tone, className }: { icon: LucideIcon; tone: HelpTone; className?: string }) {
  return <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-xl text-[var(--hv-tile-fg)]", tones[tone], className)}><Icon className="size-[18px]" /></span>;
}
const states: Record<HelpState, string> = { received: "bg-[var(--hv-label-rest)] text-muted-foreground", working: "bg-[var(--initials-blue-bg)] text-[var(--initials-blue)]", fixed: "bg-[var(--initials-green-bg)] text-[var(--initials-green)]" };
/** Where a report stands, as drawn: a round pill. */
export function StateBadge({ state, label }: { state: HelpState; label: string }) {
  return <span className={cn("inline-block min-w-[86px] shrink-0 rounded-full px-2.5 py-1 text-center text-[13px] font-medium whitespace-nowrap", states[state])}>{label}</span>;
}
/** "December 25, 6:12 PM". */
export function useWhen() {
  const format = useFormatter(), t = useTranslations("Help");
  return (at: string) => t("when", { day: format.dateTime(new Date(at), { month: "long", day: "numeric" }), time: format.dateTime(new Date(at), { hour: "numeric", minute: "2-digit" }) });
}
/** "December 25". */
export function useDay() {
  const format = useFormatter();
  return (at: string) => format.dateTime(new Date(at), { month: "long", day: "numeric" });
}
export const helpCard = "rounded-[20px] bg-card shadow-soft";
export const choice = (on: boolean) => cn("min-h-11 rounded-full px-4 text-sm font-medium shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", on ? "bg-foreground text-background" : "bg-card text-foreground");
