import { Shadow } from "./shared";

/** Giving: a little piece of the app (the approved reference, shape for shape). */
export function EmptyGiving({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="42" y="34" width="76" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <path d="M34 44 Q34 40 38 40 H122 Q126 40 126 44 V112 l-7.700 -5 l-7.600 5 l-7.700 -5 l-7.600 5 l-7.700 -5 l-7.700 5 l-7.700 -5 l-7.600 5 l-7.700 -5 l-7.600 5 l-7.700 -5 l-7.700 5Z" fill="var(--pic-card)" />
    </g>
    <circle cx="80" cy="58" r="11" fill="var(--pic-ef4444)" />
    <path transform="translate(80 59) scale(0.62)" d="M0 9 C-14 0 -10 -10 -4.5 -10 C-1.5 -10 0 -7.5 0 -6 C0 -7.5 1.5 -10 4.5 -10 C10 -10 14 0 0 9Z" fill="var(--pic-fff)" />
    <rect x="60" y="76" width="40" height="5" rx="2.5" fill="var(--pic-muted)" />
    <path d="M44 88 H116" stroke="var(--pic-line)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="1 5" />
    <rect x="44" y="95" width="26" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="98" y="95" width="18" height="4" rx="2.0" fill="var(--pic-muted)" />
  </>;
}
