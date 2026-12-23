import { Shadow } from "./shared";

/** Volunteers: a little piece of the app (the approved reference, shape for shape). */
export function CoverVolunteer({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-ea580c)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="34" width="112" height="24" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="46" r="7.5" fill="var(--pic-2563eb)" />
    <clipPath id={`${id}-a380460`}>
      <circle cx="38" cy="46" r="7.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a380460)`}>
      <circle cx="38" cy="44.65" r="2.7" fill="var(--pic-fff)" />
      <ellipse cx="38" cy="52.375" rx="5.1" ry="4.125" fill="var(--pic-fff)" />
    </g>
    <rect x="52" y="44" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <circle cx="122" cy="46" r="7" fill="var(--pic-ea580c)" />
    <path d="M118.8 46 l2.500 2.500 l4.500 -5" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="64" width="112" height="24" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="76" r="7.5" fill="var(--pic-059669)" />
    <clipPath id={`${id}-a380760`}>
      <circle cx="38" cy="76" r="7.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a380760)`}>
      <circle cx="38" cy="74.65" r="2.7" fill="var(--pic-fff)" />
      <ellipse cx="38" cy="82.375" rx="5.1" ry="4.125" fill="var(--pic-fff)" />
    </g>
    <rect x="52" y="74" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <circle cx="122" cy="76" r="7" fill="var(--pic-ea580c)" />
    <path d="M118.8 76 l2.500 2.500 l4.500 -5" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="94" width="112" height="24" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="106" r="7.5" fill="var(--pic-7c3aed)" />
    <clipPath id={`${id}-a3801060`}>
      <circle cx="38" cy="106" r="7.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a3801060)`}>
      <circle cx="38" cy="104.65" r="2.7" fill="var(--pic-fff)" />
      <ellipse cx="38" cy="112.375" rx="5.1" ry="4.125" fill="var(--pic-fff)" />
    </g>
    <rect x="52" y="104" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <circle cx="122" cy="106" r="6" fill="none" stroke="var(--pic-line)" strokeWidth="2" />
  </>;
}
