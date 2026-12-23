import { Shadow } from "./shared";

/** New contacts: a little piece of the app (the approved reference, shape for shape). */
export function AdLeadGeneration({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="34" width="112" height="24" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="46" r="7.5" fill="var(--pic-0284c7)" />
    <clipPath id={`${id}-a380460`}>
      <circle cx="38" cy="46" r="7.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a380460)`}>
      <circle cx="38" cy="44.65" r="2.7" fill="var(--pic-fff)" />
      <ellipse cx="38" cy="52.375" rx="5.1" ry="4.125" fill="var(--pic-fff)" />
    </g>
    <rect x="52" y="44" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="16" y="64" width="128" height="30" rx="10" fill="var(--pic-card)" />
    </g>
    <circle cx="33" cy="79" r="9" fill="var(--pic-059669)" />
    <clipPath id={`${id}-a330790`}>
      <circle cx="33" cy="79" r="9" />
    </clipPath>
    <g clipPath={`url(#${id}-a330790)`}>
      <circle cx="33" cy="77.38" r="3.24" fill="var(--pic-fff)" />
      <ellipse cx="33" cy="86.65" rx="6.12" ry="4.95" fill="var(--pic-fff)" />
    </g>
    <rect x="50" y="73" width="46" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="50" y="82" width="32" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="116" y="72" width="20" height="14" rx="7" fill="var(--pic-ef4444)" />
    <path d="M126 75.500 v7 M122.500 79 h7" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="28" y="100" width="104" height="18" rx="8" fill="var(--pic-card)" opacity="0.6" />
  </>;
}
