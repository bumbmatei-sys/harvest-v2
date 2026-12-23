import { Shadow } from "./shared";

/** Visits: a little piece of the app (the approved reference, shape for shape). */
export function AdTraffic({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0d9488)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="38" width="112" height="78" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="54" y="45" width="56" height="6" rx="3.0" fill="var(--pic-line)" />
    <circle cx="34" cy="48" r="2" fill="var(--pic-ef4444)" />
    <circle cx="41" cy="48" r="2" fill="var(--pic-f59e0b)" />
    <circle cx="48" cy="48" r="2" fill="var(--pic-10b981)" />
    <rect x="32" y="58" width="96" height="28" rx="5" fill="var(--pic-0d9488)" />
    <rect x="40" y="67" width="40" height="5" rx="2.5" fill="var(--pic-fff)" />
    <rect x="40" y="76" width="26" height="4" rx="2.0" fill="var(--pic-white-60)" />
    <rect x="32" y="95" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="32" y="104" width="28" height="4" rx="2.0" fill="var(--pic-line)" />
    <path d="M98 78 L124 90 L112 94 L107 106Z" fill="var(--pic-ef4444)" stroke="var(--pic-fff)" strokeWidth="3" strokeLinejoin="round" />
  </>;
}
