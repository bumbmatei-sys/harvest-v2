import { Shadow } from "./shared";

/** Saved: a little piece of the app, in the set's style. */
export function EmptySaved({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-4f46e5)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="44" y="30" width="72" height="22" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="32" y="40" width="96" height="80" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="44" y="52" width="44" height="30" rx="6" fill="var(--pic-e0e7ff)" />
    <rect x="44" y="91" width="56" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="44" y="101" width="66" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="44" y="110" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
    <path d="M100 40 H118 V74 L109 66 L100 74 Z" fill="var(--pic-4f46e5)" />
    <circle cx="109" cy="52" r="3.5" fill="var(--pic-fff)" />
  </>;
}
