/** Harvest-owned composition of the team area's lists (harvest-team drawing): white soft cards of rows with a coloured tile or initials. Notes: docs/ui-sources/harvest-team-check.md. */
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { avatarTone } from "@/lib/avatar-tone";
import { memberInitials } from "@/lib/community-members";
import { cn } from "@/lib/utils";

export function StaffSection({ label, children, ...props }: { label?: string } & React.ComponentProps<"section">) {
  return <section {...props}>
    {label && <h2 className="mx-1 mb-2 text-sm font-medium text-muted-foreground">{label}</h2>}
    {children}
  </section>;
}

export function StaffCard({ className, ...props }: React.ComponentProps<"ul">) {
  return <ul className={cn("overflow-hidden rounded-[20px] bg-card shadow-soft", className)} {...props} />;
}

const tiles = { flag: "var(--hv-tile-flag)", violet: "var(--hv-tile-violet)", blue: "var(--hv-tile-blue)", green: "var(--hv-tile-green)", orange: "var(--hv-tile-orange)", slate: "var(--hv-tile-slate)" };
export type TileColour = keyof typeof tiles;
export function StaffTile({ colour, icon: Icon }: { colour: TileColour; icon: LucideIcon }) {
  return <span aria-hidden="true" className="grid size-[42px] shrink-0 place-items-center rounded-xl text-[var(--hv-tile-fg)]" style={{ background: tiles[colour] }}><Icon className="size-5" /></span>;
}

const tones = ["var(--hv-tile-blue)", "var(--hv-tile-violet)", "var(--hv-tile-orange)", "var(--hv-tile-green)"];
/** A ministry's crest (square) or a person (round): initials on a colour kept for that name, deep enough for white text on every theme. */
export function StaffInitials({ name, round = false, size = "row" }: { name: string; round?: boolean; size?: "row" | "large" }) {
  return <span aria-hidden="true" data-staff-initials="" className={cn("grid shrink-0 place-items-center font-semibold text-[var(--hv-tile-fg)]", round ? "rounded-full" : size === "large" ? "rounded-2xl" : "rounded-xl",
    size === "large" ? "size-[72px] text-2xl" : "size-[42px] text-sm")} style={{ background: `color-mix(in srgb, ${tones[avatarTone(name) - 1]} 76%, black)` }}>{memberInitials(name)}</span>;
}

const rowClass = "flex min-h-[66px] w-full items-center gap-3 px-3.5 py-2.5 text-start outline-none";
/** One row: a mark, a title with a small line, what stands at the end, and a chevron where it opens something. */
export function StaffRow({ lead, title, sub, trail, href, external, onClick, rowProps }: { lead?: React.ReactNode; title: string; sub?: React.ReactNode; trail?: React.ReactNode;
  href?: string; external?: boolean; onClick?: () => void; rowProps?: Record<string, string> }) {
  const body = <>
    {lead}
    <span className="min-w-0 flex-1"><span className="block text-base leading-snug font-semibold break-words">{title}</span>{sub && <span className="block truncate text-[13.5px] text-muted-foreground">{sub}</span>}</span>
    {trail}
    {(href || onClick) && <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />}
  </>;
  const action = cn(rowClass, "hover:bg-foreground/5 focus-visible:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset");
  return <li className="relative not-first:before:absolute not-first:before:inset-x-3.5 not-first:before:top-0 not-first:before:border-t not-first:before:border-border" {...rowProps}>
    {href ? external ? <a href={href} target="_blank" rel="noreferrer" className={action}>{body}</a> : <Link href={href} prefetch={false} className={action}>{body}</Link>
      : onClick ? <button type="button" onClick={onClick} className={action}>{body}</button> : <div className={rowClass}>{body}</div>}
  </li>;
}

/** A small round label at the end of a row. `tone` follows the drawing: count blue or grey, state green or amber. */
export function StaffPill({ tone = "grey", children }: { tone?: "grey" | "blue" | "green" | "amber"; children: React.ReactNode }) {
  const colour = { grey: null, blue: "var(--hv-tile-blue)", green: "var(--hv-tile-green)", amber: "var(--hv-tile-orange)" }[tone];
  return <span className={cn("inline-grid min-h-7 min-w-8 shrink-0 place-items-center rounded-full px-2.5 text-[13px] font-medium", !colour && "bg-foreground/[0.07] text-muted-foreground")}
    style={colour ? { background: `color-mix(in srgb, ${colour} 14%, var(--card))`, color: `color-mix(in srgb, ${colour} 55%, var(--foreground))` } : undefined}>{children}</span>;
}
