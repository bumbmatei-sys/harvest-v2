import { Shadow } from "./shared";

/** Purchases: a little piece of the app, in the set's style. */
export function EmptyPurchases({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="36" y="30" width="88" height="14" rx="7" fill="var(--pic-065f46)" opacity="0.25" />
    <g filter={`url(#${id}-s)`}>
      <path d="M46 36 H114 V122 L105.500 115 L97 122 L88.500 115 L80 122 L71.500 115 L63 122 L54.500 115 L46 122 Z" fill="var(--pic-card)" />
    </g>
    <circle cx="80" cy="52" r="9" fill="var(--pic-059669)" />
    <path d="M76 52 l3 3 l5.500 -6" stroke="var(--pic-fff)" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="58" y="68" width="28" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="92" y="68" width="10" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="58" y="78" width="22" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="92" y="78" width="10" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="56" y="88" width="48" height="1.5" rx="0.75" fill="var(--pic-line)" />
    <rect x="58" y="96" width="18" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="86" y="96" width="16" height="5" rx="2.5" fill="var(--pic-10b981)" />
  </>;
}
