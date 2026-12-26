import { Shadow } from "./shared";

/** Prayer request: a little piece of the app (the approved reference, shape for shape). */
export function CoverPrayerRequest({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="40" width="108" height="66" rx="11" fill="var(--pic-card)" />
    </g>
    <circle cx="43" cy="58" r="9" fill="var(--pic-e11d48)" />
    <clipPath id={`${id}-a430580`}>
      <circle cx="43" cy="58" r="9" />
    </clipPath>
    <g clipPath={`url(#${id}-a430580)`}>
      <circle cx="43" cy="56.38" r="3.24" fill="var(--pic-fff)" />
      <ellipse cx="43" cy="65.65" rx="6.12" ry="4.95" fill="var(--pic-fff)" />
    </g>
    <rect x="58" y="52" width="38" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="58" y="61" width="24" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="35" y="77" width="88" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="35" y="86" width="64" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="88" y="92" width="46" height="24" rx="12" fill="var(--pic-ef4444)" />
    </g>
    <path transform="translate(102 104) scale(0.6)" d="M0 9 C-14 0 -10 -10 -4.5 -10 C-1.5 -10 0 -7.5 0 -6 C0 -7.5 1.5 -10 4.5 -10 C10 -10 14 0 0 9Z" fill="var(--pic-fff)" />
    <rect x="112" y="102" width="14" height="4" rx="2.0" fill="var(--pic-fff)" />
  </>;
}
