import { Shadow } from "./shared";

/** Announcement: a little piece of the app (the approved reference, shape for shape). */
export function CoverAnnouncement({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-ea580c)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="46" width="108" height="64" rx="11" fill="var(--pic-card)" />
    </g>
    <rect x="36" y="57" width="28" height="28" rx="8" fill="var(--pic-ef4444)" />
    <path d="M43 68 H47 L56 62 V80 L47 74 H43Z" fill="var(--pic-fff)" />
    <rect x="73" y="59" width="46" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="73" y="70" width="50" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="73" y="79" width="36" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="36" y="94" width="34" height="10" rx="5.0" fill="var(--pic-ef4444)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="108" y="34" width="30" height="20" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="118" cy="44" r="3" fill="var(--pic-ef4444)" />
    <rect x="124" y="42" width="9" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
