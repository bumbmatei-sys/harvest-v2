import { Shadow } from "./shared";

/** Offline: a little piece of the app (the approved reference, shape for shape). */
export function Offline({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0284c7)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="38" width="112" height="34" rx="10" fill="var(--pic-card)" />
    </g>
    <circle cx="41" cy="55" r="9" fill="var(--pic-94a3b8)" />
    <clipPath id={`${id}-a410550`}>
      <circle cx="41" cy="55" r="9" />
    </clipPath>
    <g clipPath={`url(#${id}-a410550)`}>
      <circle cx="41" cy="53.38" r="3.24" fill="var(--pic-fff)" />
      <ellipse cx="41" cy="62.65" rx="6.12" ry="4.95" fill="var(--pic-fff)" />
    </g>
    <rect x="56" y="49" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="56" y="58" width="30" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="34" y="78" width="92" height="20" rx="8" fill="var(--pic-card)" opacity="0.7" />
    <g filter={`url(#${id}-s)`}>
      <rect x="42" y="92" width="76" height="26" rx="13" fill="var(--pic-334155)" />
    </g>
    <path d="M53 104 Q59 98 65 104 M56.500 108 Q59 105.500 61.500 108" stroke="var(--pic-fff)" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M53 98.500 L65 111.500" stroke="var(--pic-ef4444)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="73" y="103" width="34" height="4" rx="2.0" fill="var(--pic-fff)" />
  </>;
}
