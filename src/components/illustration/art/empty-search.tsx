import { Shadow } from "./shared";

/** Nothing found: a little piece of the app (the approved reference, shape for shape). */
export function EmptySearch({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-d97706)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="22" y="42" width="116" height="28" rx="14" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="55" r="5.500" fill="none" stroke="var(--pic-ef4444)" strokeWidth="2.600" />
    <path d="M42 59 l4 4" stroke="var(--pic-ef4444)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="53" y="54" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="30" y="78" width="100" height="18" rx="8" fill="var(--pic-card)" opacity="0.8" />
    <circle cx="41" cy="87" r="4.5" fill="var(--pic-line)" />
    <rect x="51" y="85" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="38" y="102" width="84" height="14" rx="7" fill="var(--pic-card)" opacity="0.5" />
  </>;
}
