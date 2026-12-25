import { Shadow } from "./shared";

/** Check-in: a little piece of the app, in the set's style. */
export function EmptyCheckIn({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="42" y="30" width="76" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="40" y="36" width="80" height="90" rx="12" fill="var(--pic-card)" />
    </g>
    <rect x="52" y="46" width="40" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="52" y="55" width="56" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="56" y="68" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="66" y="68" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="56" y="78" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="86" y="68" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="96" y="68" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="96" y="78" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="56" y="98" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="66" y="98" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="56" y="108" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="76" y="78" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="76" y="98" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="86" y="88" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="96" y="108" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="76" y="108" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <rect x="66" y="88" width="9" height="9" rx="2" fill="var(--pic-334155)" />
    <circle cx="116" cy="110" r="14" fill="var(--pic-10b981)" />
    <path d="M110 110 l4.500 4.500 l8 -9" stroke="var(--pic-fff)" strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
