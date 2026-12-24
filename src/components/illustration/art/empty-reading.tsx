import { Shadow } from "./shared";

/** Reading plans: a little piece of the app, in the set's style. */
export function EmptyReading({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="42" y="30" width="76" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="38" width="112" height="60" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="79" y="44" width="2" height="48" rx="1" fill="var(--pic-line)" />
    <rect x="34" y="50" width="36" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="34" y="62" width="38" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="34" y="71" width="32" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="34" y="80" width="38" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="90" y="50" width="32" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="90" y="62" width="36" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="90" y="71" width="28" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="90" y="80" width="36" height="4" rx="2.0" fill="var(--pic-line)" />
    <path d="M110 38 H122 V64 L116 58 L110 64 Z" fill="var(--pic-7c3aed)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="104" width="92" height="20" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="48" cy="114" r="5.5" fill="var(--pic-10b981)" />
    <circle cx="66" cy="114" r="5.5" fill="var(--pic-10b981)" />
    <circle cx="84" cy="114" r="5.5" fill="var(--pic-ede9fe)" />
    <circle cx="102" cy="114" r="5.5" fill="var(--pic-ede9fe)" />
    <path d="M45.8 114 l1.8 1.8 l3 -3.4" stroke="var(--pic-fff)" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M63.8 114 l1.8 1.8 l3 -3.4" stroke="var(--pic-fff)" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
