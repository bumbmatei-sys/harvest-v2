import { Shadow } from "./shared";

/** Events: a little piece of the app (the approved reference, shape for shape). */
export function EmptyEvents({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-ea580c)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="40" y="32" width="80" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="42" width="92" height="74" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="34" y="42" width="92" height="18" rx="9" fill="var(--pic-ef4444)" />
    <rect x="34" y="52" width="92" height="8" rx="0" fill="var(--pic-ef4444)" />
    <rect x="46" y="49" width="28" height="4" rx="2.0" fill="var(--pic-fff)" />
    <rect x="48" y="70" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="62" y="70" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="76" y="70" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="90" y="70" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="104" y="70" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="48" y="83" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="62" y="83" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="76" y="83" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="104" y="83" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="48" y="96" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="62" y="96" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="76" y="96" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="90" y="96" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="104" y="96" width="8" height="8" rx="2.5" fill="var(--pic-line)" />
    <rect x="86" y="79" width="16" height="16" rx="5" fill="var(--pic-ef4444)" />
    <path d="M90 87 l3 3 l5.500 -6" stroke="var(--pic-fff)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
