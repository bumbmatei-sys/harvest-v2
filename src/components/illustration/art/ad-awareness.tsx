import { Shadow } from "./shared";

/** Be known: a little piece of the app (the approved reference, shape for shape). */
export function AdAwareness({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="50" y="26" width="60" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="42" y="34" width="76" height="92" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="53" cy="45" r="6" fill="var(--pic-2563eb)" />
    <clipPath id={`${id}-a530450`}>
      <circle cx="53" cy="45" r="6" />
    </clipPath>
    <g clipPath={`url(#${id}-a530450)`}>
      <circle cx="53" cy="43.92" r="2.16" fill="var(--pic-fff)" />
      <ellipse cx="53" cy="50.1" rx="4.08" ry="3.3" fill="var(--pic-fff)" />
    </g>
    <rect x="63" y="43" width="28" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="49" y="56" width="62" height="42" rx="5" fill="var(--pic-2563eb)" />
    <path d="M58 82 a22 22 0 0 1 44 0Z" fill="var(--pic-white-25)" />
    <path d="M66 82 a14 14 0 0 1 28 0Z" fill="var(--pic-white-40)" />
    <circle cx="80" cy="79" r="5" fill="var(--pic-fff)" />
    <rect x="49" y="105" width="30" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="85" y="103" width="26" height="9" rx="4.5" fill="var(--pic-ef4444)" />
  </>;
}
