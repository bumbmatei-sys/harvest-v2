/** The founder's mockup landscape, moved from the onboarding scenes so other screens can use it; no kit code. Colours are the --ob-art-* tokens, set on :root for every theme (theme-registry.ts). */
"use client";
import { useId } from "react";

/** The mockup's landscape cover art (a sunrise over hills; kind 1 adds a church): three palettes, --ob-art-N-a..f (the mockup's own in Original, the theme's artwork families in every other palette). */
export function Landscape({ kind, className }: { kind: number; className?: string }) {
  const id = useId(), n = (kind % 3) + 1, [a, b, c, d, e, f] = ["a", "b", "c", "d", "e", "f"].map((letter) => `var(--ob-art-${n}-${letter})`);
  return <svg viewBox="0 0 360 170" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={className}><defs><linearGradient id={id} x2="0" y2="1"><stop stopColor={a} /><stop offset=".58" stopColor={b} /><stop offset="1" stopColor={c} /></linearGradient></defs>
    <rect width="360" height="170" fill={`url(#${id})`} /><circle cx="244" cy="68" r="26" fill={c} /><path d="M0 94L38 71 60 81 94 48 137 80 165 65 191 80 224 66 267 93 305 58 360 90V170H0" fill={d} />
    <path d="M0 100Q58 75 110 101T222 108T360 87V170H0" fill={e} /><path d="M0 110Q65 100 131 129T266 121T360 109V170H0" fill={f} /><path d="M120 170Q195 140 151 130T189 107Q139 124 169 130T159 170" fill={c} opacity=".5" />
    <g stroke={f} strokeWidth="1.5" fill="none"><path d="M65 36q5-4 9 2 3-6 9-3M81 26q4-3 7 1 3-4 7-2M101 39q4-3 7 1 3-4 7-2" /></g>
    {kind === 1 && <><g fill={f}><path d="M256 113V80l14-12 15 12v33M264 71V53l6-10 6 10v18" /><path stroke={f} strokeWidth="2" d="M270 36v12m-5-8h10" /></g><path fill={c} d="M267 110V96q3-6 6 0v14M260 86h4v7h-4M277 86h4v7h-4" /></>}
  </svg>;
}
