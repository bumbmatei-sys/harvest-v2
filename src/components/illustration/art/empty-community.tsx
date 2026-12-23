import { Shadow } from "./shared";

/** Communities: a little piece of the app (the approved reference, shape for shape). */
export function EmptyCommunity({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="20" y="38" width="82" height="34" rx="10" fill="var(--pic-card)" />
    </g>
    <circle cx="35" cy="55" r="8.5" fill="var(--pic-059669)" />
    <clipPath id={`${id}-a350550`}>
      <circle cx="35" cy="55" r="8.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a350550)`}>
      <circle cx="35" cy="53.47" r="3.06" fill="var(--pic-fff)" />
      <ellipse cx="35" cy="62.225" rx="5.78" ry="4.675" fill="var(--pic-fff)" />
    </g>
    <rect x="50" y="49" width="42" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="50" y="58" width="30" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="58" y="78" width="84" height="34" rx="10" fill="var(--pic-059669)" />
    </g>
    <circle cx="127" cy="95" r="8.5" fill="var(--pic-065f46)" />
    <clipPath id={`${id}-a1270950`}>
      <circle cx="127" cy="95" r="8.5" />
    </clipPath>
    <g clipPath={`url(#${id}-a1270950)`}>
      <circle cx="127" cy="93.47" r="3.06" fill="var(--pic-fff)" />
      <ellipse cx="127" cy="102.225" rx="5.78" ry="4.675" fill="var(--pic-fff)" />
    </g>
    <rect x="68" y="89" width="42" height="4" rx="2.0" fill="var(--pic-fff)" />
    <rect x="68" y="98" width="30" height="4" rx="2.0" fill="var(--pic-white-60)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="82" width="24" height="20" rx="10" fill="var(--pic-card)" />
    </g>
    <path transform="translate(38 92) scale(0.55)" d="M0 9 C-14 0 -10 -10 -4.5 -10 C-1.5 -10 0 -7.5 0 -6 C0 -7.5 1.5 -10 4.5 -10 C10 -10 14 0 0 9Z" fill="var(--pic-ef4444)" />
  </>;
}
