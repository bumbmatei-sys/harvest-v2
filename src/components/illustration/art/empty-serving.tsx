import { Shadow } from "./shared";

/** Serving: a little piece of the app, in the set's style. */
export function EmptyServing({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="40" y="32" width="80" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="44" width="112" height="48" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="34" y="54" width="26" height="28" rx="6" fill="var(--pic-card)" />
    <rect x="34" y="54" width="26" height="28" rx="6" fill="var(--pic-line)" />
    <rect x="34" y="54" width="26" height="9" rx="4" fill="var(--pic-e11d48)" />
    <rect x="40" y="69" width="14" height="8" rx="4.0" fill="var(--pic-muted)" />
    <rect x="70" y="56" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="70" y="66" width="56" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="70" y="75" width="34" height="11" rx="5.5" fill="var(--pic-d1fae5)" />
    <rect x="77" y="79" width="20" height="3" rx="1.5" fill="var(--pic-10b981)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="38" y="100" width="84" height="24" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="52" cy="112" r="7" fill="var(--pic-f97316)" />
    <circle cx="52" cy="109.8" r="2.4" fill="var(--pic-fff)" />
    <path d="M47.800 116 c0.600 -3 2.200 -4 4.200 -4 s3.600 1 4.200 4 Z" fill="var(--pic-fff)" />
    <rect x="66" y="107" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="66" y="115" width="26" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
