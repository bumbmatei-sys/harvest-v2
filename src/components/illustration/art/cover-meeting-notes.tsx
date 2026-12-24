import { Shadow } from "./shared";

/** Meeting notes: a little piece of the app (the approved reference, shape for shape). */
export function CoverMeetingNotes({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0d9488)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="48" y="28" width="64" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="40" y="36" width="80" height="86" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="50" y="46" width="36" height="5" rx="2.5" fill="var(--pic-muted)" />
    <circle cx="56" cy="64" r="6.5" fill="var(--pic-0d9488)" />
    <clipPath id={`${id}-a560640`}>
      <circle cx="56" cy="64" r="6.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a560640)`}>
      <circle cx="56" cy="62.83" r="2.34" fill="var(--pic-fff)" />
      <ellipse cx="56" cy="69.525" rx="4.42" ry="3.575" fill="var(--pic-fff)" />
    </g>
    <circle cx="69" cy="64" r="6.5" fill="var(--pic-f97316)" />
    <clipPath id={`${id}-a690640`}>
      <circle cx="69" cy="64" r="6.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a690640)`}>
      <circle cx="69" cy="62.83" r="2.34" fill="var(--pic-fff)" />
      <ellipse cx="69" cy="69.525" rx="4.42" ry="3.575" fill="var(--pic-fff)" />
    </g>
    <circle cx="82" cy="64" r="6.5" fill="var(--pic-7c3aed)" />
    <clipPath id={`${id}-a820640`}>
      <circle cx="82" cy="64" r="6.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a820640)`}>
      <circle cx="82" cy="62.83" r="2.34" fill="var(--pic-fff)" />
      <ellipse cx="82" cy="69.525" rx="4.42" ry="3.575" fill="var(--pic-fff)" />
    </g>
    <g transform="translate(7 0)">
      <rect x="44" y="78" width="12" height="12" rx="4" fill="var(--pic-0d9488)" />
      <path d="M47 84 l2.200 2.200 l4 -4.400" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="63" y="82" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
      <rect x="45" y="95" width="10" height="10" rx="3" fill="none" stroke="var(--pic-ef4444)" strokeWidth="2" />
      <rect x="63" y="98" width="32" height="4" rx="2.0" fill="var(--pic-muted)" />
    </g>
  </>;
}
