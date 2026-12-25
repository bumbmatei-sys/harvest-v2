"use client";
import type { LucideIcon } from "lucide-react";
import { useFormatter } from "next-intl";
import { StatusBadge } from "@/components/status-badge";
import type { StatusTone } from "@/lib/status-tone";
import type { HelpState } from "@/lib/help";
import { cn } from "@/lib/utils";

const tones = { violet: "bg-[var(--hv-tile-violet)]", blue: "bg-[var(--hv-tile-blue)]", green: "bg-[var(--hv-tile-green)]", orange: "bg-[var(--hv-tile-orange)]", slate: "bg-[var(--hv-tile-slate)]", red: "bg-danger-fill" } as const;
export type HelpTone = keyof typeof tones;

/** The coloured square that stands before a Help row. */
export function Tile({ icon: Icon, tone, className }: { icon: LucideIcon; tone: HelpTone; className?: string }) {
  return <span aria-hidden="true" className={cn("grid size-9 shrink-0 place-items-center rounded-xl text-[var(--hv-tile-fg)]", tones[tone], className)}><Icon className="size-[18px]" /></span>;
}
export const stateTone: Record<HelpState, StatusTone> = { received: "neutral", working: "info", fixed: "success" };
export function StateBadge({ state, label }: { state: HelpState; label: string }) { return <StatusBadge tone={stateTone[state]} label={label} />; }
/** "December 25". */
export function useDay() {
  const format = useFormatter();
  return (at: string) => format.dateTime(new Date(at), { month: "long", day: "numeric" });
}
export const helpCard = "rounded-[20px] bg-card shadow-soft";
export const choice = (on: boolean) => cn("min-h-11 rounded-full px-4 text-sm font-medium shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50", on ? "bg-foreground text-background" : "bg-card text-foreground");
