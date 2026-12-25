import { Shadow } from "./shared";

/** Prayer: a little piece of the app, in the set's style. */
export function EmptyPrayer({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="40" y="32" width="80" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="42" width="108" height="44" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="46" cy="64" r="12" fill="var(--pic-e11d48)" />
    <path d="M46 62 c-4 -6 -13 -3 -11 4 c1.4 4.6 7 8 11 11 c4 -3 9.6 -6.4 11 -11 c2 -7 -7 -10 -11 -4 Z" fill="var(--pic-fff)" transform="translate(20.7 28.2) scale(0.55)" />
    <rect x="66" y="56" width="50" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="66" y="66" width="58" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="66" y="74" width="34" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="94" width="92" height="26" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="48" cy="107" r="7" fill="var(--pic-10b981)" />
    <path d="M45 107 l2.5 2.5 l4.5 -5" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="62" y="102" width="44" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="62" y="110" width="28" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
