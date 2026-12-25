import { Shadow } from "./shared";

/** Points: a little piece of the app, in the set's style. */
export function EmptyPoints({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-d97706)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="36" y="30" width="88" height="52" rx="9" fill="var(--pic-card)" />
    </g>
    <path d="M68 40 H92 V50 C92 58 87 63 80 63 C73 63 68 58 68 50 Z" fill="var(--pic-f59e0b)" />
    <path d="M68 43 H61 C61 50 64 53 69 54 M92 43 H99 C99 50 96 53 91 54" stroke="var(--pic-f59e0b)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="77" y="62" width="6" height="8" rx="1" fill="var(--pic-d97706)" />
    <rect x="70" y="70" width="20" height="6" rx="2" fill="var(--pic-d97706)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="90" width="108" height="16" rx="7" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="98" r="4.5" fill="var(--pic-f59e0b)" />
    <rect x="48" y="96" width="48" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="108" y="96" width="18" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="110" width="108" height="16" rx="7" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="118" r="4.5" fill="var(--pic-94a3b8)" />
    <rect x="48" y="116" width="36" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="108" y="116" width="18" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
