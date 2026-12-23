import { Shadow } from "./shared";

/** Page not found: a little piece of the app (the approved reference, shape for shape). */
export function NotFound({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-ea580c)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="38" width="112" height="78" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="54" y="45" width="56" height="6" rx="3.0" fill="var(--pic-line)" />
    <circle cx="34" cy="48" r="2" fill="var(--pic-ef4444)" />
    <circle cx="41" cy="48" r="2" fill="var(--pic-f59e0b)" />
    <circle cx="48" cy="48" r="2" fill="var(--pic-10b981)" />
    <text x="80" y="91" textAnchor="middle" fontFamily="Inter,Arial" fontWeight="800" fontSize="30" fill="var(--pic-ef4444)" letterSpacing="-1">
      {404}
    </text>
    <rect x="58" y="100" width="44" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
