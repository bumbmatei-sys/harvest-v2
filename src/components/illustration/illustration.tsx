import { useId, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { illustrations, type IllustrationName } from "./illustrations";

/**
 * Harvest's illustration system, drawn in code (founder exception, 11 Dec 2026; style "option A", 23 Dec 2026): little pieces of the app itself on a softly coloured
 * tile, colours from the `--pic-*` theme tokens so light and dark both follow. Decorative only: hidden from assistive technology, no movement. Ids are unique per use.
 */
export const illustrationSizes = { sm: 64, md: 120, lg: 192 } as const;
export type IllustrationSize = keyof typeof illustrationSizes;
// The part of the 160 by 150 reference grid that holds the tile and its shadows: the picture is a little wider than it is tall.
const view = { x: 6, y: 14, width: 148, height: 128 };

export function Illustration({ name, size = "md", className, style }: { name: IllustrationName; size?: IllustrationSize; className?: string; style?: CSSProperties }) {
  const Art = illustrations[name], height = illustrationSizes[size], id = `pic${useId().replace(/[^\w-]/g, "")}`;
  return <svg viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} width={Math.round((height * view.width) / view.height)} height={height} aria-hidden="true" role="presentation" focusable="false" data-illustration={name} data-size={size}
    className={cn("shrink-0", className)} style={style}>
    <Art id={id} />
  </svg>;
}
