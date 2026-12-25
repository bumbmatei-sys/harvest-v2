/** Harvest-owned drawing from the approved community drawings (docs/design/reference/communities): soft layers of land and light, no kit code. */
import { useId } from "react";
import { CALM_COVERS } from "@/lib/theme-registry";
import { cn } from "@/lib/utils";

export type CalmCoverVariant = keyof typeof CALM_COVERS;
const variants = Object.keys(CALM_COVERS) as CalmCoverVariant[];

/** The same record always gets the same landscape. */
export function calmCoverVariant(seed: string): CalmCoverVariant {
  return variants[[...seed].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)!) % 9973, 7) % variants.length];
}

const land = [
  "M0 146C34 134 52 118 84 122c26 3 40 20 70 14 32-6 50-30 86-26 30 3 44 24 76 22 30-2 54-16 84-18v126H0z",
  "M0 168c40-4 62-24 104-20 36 4 58 22 98 18 44-4 70-28 116-24 32 3 56 14 82 16v82H0z",
  "M0 184c52 2 84-14 132-8 48 6 78 20 128 14 52-6 92-20 140-14v64H0z",
  "M0 214c60-10 112-12 172-4 74 10 146 8 228-8v38H0z",
];
const landOpacity = [0.75, 0.85, 1, 1];

/**
 * The cover of something with no photo (a community, an event, a course): it fills its box, which sets the size and the corners. Decorative, so the name
 * of the thing belongs in text beside it. `seed` is the record's id; `variant` picks a landscape by hand.
 */
export function CalmCover({ seed, variant, crop, className }: { seed: string; variant?: CalmCoverVariant; /** Set for a box of another shape that keeps the landscape's proportions: its top, or its middle (a wide band, so the land stays in it). Left out, the landscape fills the box. */ crop?: "top" | "middle" | "fill"; className?: string }) {
  const chosen = variant ?? calmCoverVariant(seed), { sky, light, land: tones } = CALM_COVERS[chosen], id = `${useId()}${chosen}-`;
  return <svg viewBox="0 0 400 240" preserveAspectRatio={crop === "top" ? "xMidYMin slice" : crop === "middle" ? "xMidYMid slice" : "none"} aria-hidden="true" focusable="false" data-calm-cover={chosen} className={cn("block size-full", className)}>
    <defs>
      <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">{[0, 0.45, 0.72].map((offset, at) => <stop key={offset} offset={offset} stopColor={sky[at]} />)}</linearGradient>
      <radialGradient id={`${id}light`} cx="0.68" cy="0.56" r="0.42"><stop offset="0" stopColor={light} stopOpacity="0.95" /><stop offset="1" stopColor={light} stopOpacity="0" /></radialGradient>
      {tones.map(([ridge, foot], at) => <linearGradient key={at} id={`${id}land${at}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={ridge} /><stop offset="1" stopColor={foot} /></linearGradient>)}
    </defs>
    <rect width="400" height="240" fill={`url(#${id}sky)`} />
    <rect width="400" height="240" fill={`url(#${id}light)`} />
    {land.map((path, at) => <path key={at} d={path} fill={`url(#${id}land${at})`} opacity={landOpacity[at]} />)}
  </svg>;
}
