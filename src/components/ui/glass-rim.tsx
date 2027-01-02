"use client"
import { useGlass } from "@/components/ui/use-glass"

/** The Glisse material laid over a surface that keeps its own colour (the bottom bar, the round +): it adds the lit, bending rim and takes no presses. It lies under the host's content (its layer frosts what is below it), and globals.css gives the host the stacking context that keeps it above the host's own fill. */
export function GlassRim() {
  const Surface = useGlass()?.GlassSurface
  if (!Surface) return null
  return <span aria-hidden="true" data-glass-rim="" className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit]"><Surface variant="clear" style={{ position: "absolute", inset: 0, borderRadius: "inherit" }} /></span>
}
