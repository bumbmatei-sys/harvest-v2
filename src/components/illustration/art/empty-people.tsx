import { Shadow } from "./shared";

/** People: a little piece of the app (the approved reference, shape for shape). */
export function EmptyPeople({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="38" y="36" width="84" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="28" y="46" width="104" height="72" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="80" cy="68" r="14" fill="var(--pic-7c3aed)" />
    <clipPath id={`${id}-a800680`}>
      <circle cx="80" cy="68" r="14" />
    </clipPath>
    <g clipPath={`url(#${id}-a800680)`}>
      <circle cx="80" cy="65.48" r="5.04" fill="var(--pic-fff)" />
      <ellipse cx="80" cy="79.9" rx="9.52" ry="7.7" fill="var(--pic-fff)" />
    </g>
    <rect x="58" y="90" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="65" y="99" width="30" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="98" y="34" width="44" height="22" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="109" cy="45" r="6.5" fill="var(--pic-0d9488)" />
    <clipPath id={`${id}-a1090450`}>
      <circle cx="109" cy="45" r="6.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a1090450)`}>
      <circle cx="109" cy="43.83" r="2.34" fill="var(--pic-fff)" />
      <ellipse cx="109" cy="50.525" rx="4.42" ry="3.575" fill="var(--pic-fff)" />
    </g>
    <rect x="119" y="43" width="16" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="16" y="96" width="44" height="22" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="27" cy="107" r="6.5" fill="var(--pic-f97316)" />
    <clipPath id={`${id}-a2701070`}>
      <circle cx="27" cy="107" r="6.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a2701070)`}>
      <circle cx="27" cy="105.83" r="2.34" fill="var(--pic-fff)" />
      <ellipse cx="27" cy="112.525" rx="4.42" ry="3.575" fill="var(--pic-fff)" />
    </g>
    <rect x="37" y="105" width="16" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
