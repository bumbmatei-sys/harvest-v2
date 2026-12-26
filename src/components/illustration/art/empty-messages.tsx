import { Shadow } from "./shared";

/** Inbox: a little piece of the app (the approved reference, shape for shape). */
export function EmptyMessages({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="36" y="34" width="88" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="44" width="112" height="30" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="39" cy="59" r="8.5" fill="var(--pic-2563eb)" />
    <clipPath id={`${id}-a390590`}>
      <circle cx="39" cy="59" r="8.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a390590)`}>
      <circle cx="39" cy="57.47" r="3.06" fill="var(--pic-fff)" />
      <ellipse cx="39" cy="66.225" rx="5.78" ry="4.675" fill="var(--pic-fff)" />
    </g>
    <rect x="54" y="53" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="54" y="62" width="62" height="4" rx="2.0" fill="var(--pic-line)" />
    <circle cx="125" cy="59" r="4" fill="var(--pic-ef4444)" />
    <rect x="24" y="80" width="112" height="24" rx="9" fill="var(--pic-card)" opacity="0.8" />
    <circle cx="39" cy="92" r="7" fill="var(--pic-94a3b8)" />
    <clipPath id={`${id}-a390920`}>
      <circle cx="39" cy="92" r="7" />
    </clipPath>
    <g clipPath={`url(#${id}-a390920)`}>
      <circle cx="39" cy="90.74" r="2.52" fill="var(--pic-fff)" />
      <ellipse cx="39" cy="97.95" rx="4.76" ry="3.85" fill="var(--pic-fff)" />
    </g>
    <rect x="54" y="87" width="36" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="54" y="95" width="54" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="34" y="110" width="92" height="14" rx="7" fill="var(--pic-card)" opacity="0.45" />
  </>;
}
