import { Shadow } from "./shared";

/** Files: a little piece of the app (the approved reference, shape for shape). */
export function EmptyFiles({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0284c7)" style={{ opacity: "var(--pic-tile)" }} />
    <g transform="rotate(-9 62 76)">
      <rect x="40" y="36" width="54" height="72" rx="7" fill="var(--pic-card)" opacity="0.75" />
    </g>
    <g transform="rotate(8 98 76)">
      <rect x="68" y="36" width="54" height="72" rx="7" fill="var(--pic-card)" opacity="0.75" />
    </g>
    <g filter={`url(#${id}-s)`}>
      <rect x="51" y="38" width="58" height="78" rx="8" fill="var(--pic-card)" />
    </g>
    <rect x="58" y="45" width="44" height="28" rx="5" fill="var(--pic-bae6fd)" />
    <path d="M58 70 l12 -13 l8 8 l7 -7 l17 15 a3 3 0 0 1 -3 0 H61 a3 3 0 0 1 -3 -3Z" fill="var(--pic-0284c7)" />
    <circle cx="92" cy="52" r="3.5" fill="var(--pic-ef4444)" />
    <rect x="58" y="81" width="34" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="58" y="90" width="44" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="58" y="99" width="28" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
