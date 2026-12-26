/** Harvest-owned: the rows of the booking screens as drawn (docs/design/reference/booking): a coloured tile or initials, two lines and a chevron in a white card. No kit code of its own. */
"use client";
import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

export const bookingCard = "overflow-hidden rounded-[20px] bg-card shadow-soft";
/** The line between two rows stops short of the card's edges. */
export const rowLine = "relative [&+*]:before:absolute [&+*]:before:inset-x-3.5 [&+*]:before:top-0 [&+*]:before:border-t [&+*]:before:border-[var(--hv-row-line)] [&+*]:before:content-['']";
export const rowBody = "flex min-h-[66px] w-full min-w-0 items-center gap-3 px-3.5 py-2.5 text-start text-base outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/50";

export function Card({ children, className, ...props }: React.ComponentProps<"ul">) {
  return <ul className={cn(bookingCard, className)} {...props}>{children}</ul>;
}
export const Chevron = () => <ChevronRight aria-hidden="true" className="size-[19px] shrink-0 text-muted-foreground rtl:rotate-180" />;
export function Tile({ icon, tone }: { icon: LucideIcon; tone: PhoneTone }) {
  return <AppTile app={{ icon, tone }} className="size-[42px] rounded-xl [&_svg]:size-[22px]" />;
}
export function Lines({ title, line }: { title: ReactNode; line?: ReactNode }) {
  return <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold">{title}</span>{line && <span className="block truncate text-sm text-muted-foreground">{line}</span>}</span>;
}
export function Row({ lead, title, line, end, onClick, ...props }: { lead: ReactNode; title: ReactNode; line?: ReactNode; end?: ReactNode; onClick?: () => void } & Record<`data-${string}`, string | undefined>) {
  const body = <>{lead}<Lines title={title} line={line} /></>;
  return <li className={rowLine} {...props}>
    {onClick ? <button type="button" onClick={onClick} className={rowBody}>{body}{end ?? <Chevron />}</button> : <div className={rowBody}>{body}{end}</div>}
  </li>;
}
// A person keeps one of four soft colours, by name.
const tones = ["blue", "green", "orange", "violet"] as const;
const toneClass: Record<typeof tones[number], string> = {
  blue: "bg-[color-mix(in_srgb,var(--hv-tile-blue)_14%,var(--card))] text-[color-mix(in_srgb,var(--hv-tile-blue)_55%,var(--foreground))]",
  green: "bg-[color-mix(in_srgb,var(--hv-tile-green)_14%,var(--card))] text-[color-mix(in_srgb,var(--hv-tile-green)_55%,var(--foreground))]",
  orange: "bg-[color-mix(in_srgb,var(--hv-tile-orange)_14%,var(--card))] text-[color-mix(in_srgb,var(--hv-tile-orange)_55%,var(--foreground))]",
  violet: "bg-[color-mix(in_srgb,var(--hv-tile-violet)_14%,var(--card))] text-[color-mix(in_srgb,var(--hv-tile-violet)_55%,var(--foreground))]",
};
export function Initials({ name, className }: { name: string; className?: string }) {
  const tone = tones[[...name].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % tones.length];
  return <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold", toneClass[tone], className)}>
    {name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0]?.toUpperCase() ?? "").join("")}</span>;
}
