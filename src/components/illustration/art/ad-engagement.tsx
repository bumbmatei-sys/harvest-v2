import { Shadow } from "./shared";

/** Reactions: a little piece of the app (the approved reference, shape for shape). */
export function AdEngagement({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="40" width="84" height="60" rx="10" fill="var(--pic-card)" />
    </g>
    <circle cx="37" cy="54" r="7" fill="var(--pic-e11d48)" />
    <clipPath id={`${id}-a370540`}>
      <circle cx="37" cy="54" r="7" />
    </clipPath>
    <g clipPath={`url(#${id}-a370540)`}>
      <circle cx="37" cy="52.74" r="2.52" fill="var(--pic-fff)" />
      <ellipse cx="37" cy="59.95" rx="4.76" ry="3.85" fill="var(--pic-fff)" />
    </g>
    <rect x="49" y="52" width="34" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="32" y="69" width="66" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="32" y="78" width="50" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="32" y="87" width="28" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="84" y="52" width="52" height="24" rx="12" fill="var(--pic-ef4444)" />
    </g>
    <path transform="translate(98 64) scale(0.62)" d="M0 9 C-14 0 -10 -10 -4.5 -10 C-1.5 -10 0 -7.5 0 -6 C0 -7.5 1.5 -10 4.5 -10 C10 -10 14 0 0 9Z" fill="var(--pic-fff)" />
    <rect x="109" y="62" width="17" height="4" rx="2.0" fill="var(--pic-fff)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="76" y="86" width="60" height="24" rx="12" fill="var(--pic-card)" />
    </g>
    <path d="M87 94 h12 v7 h-6 l-4 3.500 v-3.500 h-2Z" stroke="var(--pic-2563eb)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="107" y="96" width="19" height="4" rx="2.0" fill="var(--pic-muted)" />
  </>;
}
