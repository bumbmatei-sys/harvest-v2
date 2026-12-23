import { Shadow } from "./shared";

/** Weekly update: a little piece of the app (the approved reference, shape for shape). */
export function CoverWeeklyUpdate({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0284c7)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="46" y="26" width="68" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="38" y="34" width="84" height="90" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="46" y="42" width="68" height="30" rx="5" fill="var(--pic-0284c7)" />
    <path d="M46 70 l16 -14 l10 9 l9 -7 l33 14 a4 4 0 0 1 -1 0 H50Z" fill="var(--pic-7dd3fc)" />
    <rect x="46" y="80" width="40" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="46" y="91" width="30" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="46" y="99" width="30" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="46" y="107" width="22" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="86" y="90" width="28" height="22" rx="4" fill="var(--pic-line)" />
  </>;
}
