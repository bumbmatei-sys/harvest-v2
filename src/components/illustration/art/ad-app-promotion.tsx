import { Shadow } from "./shared";

/** App: a little piece of the app (the approved reference, shape for shape). */
export function AdAppPromotion({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-ea580c)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="56" y="26" width="48" height="98" rx="11" fill="var(--pic-334155)" />
    </g>
    <rect x="60" y="30" width="40" height="90" rx="8" fill="var(--pic-card)" />
    <rect x="66" y="40" width="28" height="28" rx="8" fill="var(--pic-ef4444)" />
    <path transform="translate(80 54) scale(1)" d="M0 9 C-14 0 -10 -10 -4.5 -10 C-1.5 -10 0 -7.5 0 -6 C0 -7.5 1.5 -10 4.5 -10 C10 -10 14 0 0 9Z" fill="var(--pic-fff)" />
    <rect x="66" y="76" width="28" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="70" y="86" width="20" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="66" y="99" width="28" height="10" rx="5.0" fill="var(--pic-ea580c)" />
  </>;
}
