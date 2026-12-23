import { Shadow } from "./shared";

/** Success: a little piece of the app (the approved reference, shape for shape). */
export function Success({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="44" y="30" width="72" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="40" width="92" height="74" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="80" cy="64" r="14" fill="var(--pic-059669)" />
    <path d="M73.500 64.500 l4.500 4.500 l9 -10" stroke="var(--pic-fff)" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="56" y="88" width="48" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="63" y="99" width="34" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="112" y="30" width="26" height="20" rx="9" fill="var(--pic-card)" />
    </g>
    <path transform="translate(125 40) scale(0.5)" d="M0 9 C-14 0 -10 -10 -4.5 -10 C-1.5 -10 0 -7.5 0 -6 C0 -7.5 1.5 -10 4.5 -10 C10 -10 14 0 0 9Z" fill="var(--pic-ef4444)" />
  </>;
}
