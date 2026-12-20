/* eslint-disable @next/next/no-img-element -- the logo is a short-lived signed redirect from the server; not optimisable */
import { cn } from "@/lib/utils";

/**
 * The ministry's logo, or the reference's organisation tile: the pixel wheat in gold on a quiet tile (radius 14). No initials: the mark stands for any ministry.
 * `size` is the side in px.
 */
export function OrgTile({ image, size, className }: { image?: string | null; size: number; className?: string }) {
  return <span className={cn("st-org", className)} style={{ width: size, height: size }} aria-hidden="true">
    {image ? <img alt="" src={image} /> : <svg viewBox="0 0 24 30" fill="currentColor" shapeRendering="crispEdges"><path d="M10 1h4v3h2v5h-3v3h-2V9H8V4h2zM2 7h4v2h3v3h2v4H7v-2H4v-3H2zM22 7h-4v2h-3v3h-2v4h4v-2h3v-3h2zM2 15h4v2h3v2h2v4H7v-2H4v-3H2zM22 15h-4v2h-3v2h-2v4h4v-2h3v-3h2zM11 12h2v17h-2z" /></svg>}
  </span>;
}
