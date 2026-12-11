import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { illustrations, type IllustrationName } from "./illustrations";

/**
 * Harvest's illustration system, drawn in code (founder exception, 11 Dec 2026; docs/ui-sources.md): thin round-capped lines in `--illustration-line`, one gold
 * accent shape in `--illustration-accent` and a soft round disc in `--illustration-backdrop`, so every picture follows the theme and Day/Night. Decorative only:
 * hidden from assistive technology. No hooks and no SVG ids, so it renders the same on the server, the client, in static markup and many times on one page.
 */
export const illustrationSizes = { sm: 64, md: 120, lg: 192 } as const;
export type IllustrationSize = keyof typeof illustrationSizes;
// Line width in grid units, so lines draw about 1.2px small, 1.5px at the default size and about 1.9px large.
const strokeWidth: Record<IllustrationSize, number> = { sm: 2.2, md: 1.5, lg: 1.2 };

export function Illustration({ name, size = "md", className, style }: { name: IllustrationName; size?: IllustrationSize; className?: string; style?: CSSProperties }) {
  const Art = illustrations[name], px = illustrationSizes[size];
  return <svg viewBox="0 0 120 120" width={px} height={px} aria-hidden="true" role="presentation" focusable="false" data-illustration={name} data-size={size}
    className={cn("shrink-0", className)} style={style}>
    <circle cx="60" cy="60" r="52" style={{ fill: "var(--illustration-backdrop)" }} />
    <g style={{ fill: "none", stroke: "var(--illustration-line)", strokeWidth: strokeWidth[size], strokeLinecap: "round", strokeLinejoin: "round" }}>
      <Art />
    </g>
  </svg>;
}
