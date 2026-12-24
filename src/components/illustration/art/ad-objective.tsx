import { Shadow } from "./shared";

/** Goal: a little piece of the app (the approved reference, shape for shape). */
export function AdObjective({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="36" width="108" height="82" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="36" y="45" width="34" height="5" rx="2.5" fill="var(--pic-muted)" />
    <circle cx="80" cy="86" r="23" fill="none" stroke="var(--pic-line)" strokeWidth="8" />
    <circle cx="80" cy="86" r="23" fill="none" stroke="var(--pic-ef4444)" strokeWidth="8" strokeLinecap="round" strokeDasharray="104 200" transform="rotate(-90 80 86)" />
    <path d="M73 87 l5 5 l10 -11" stroke="var(--pic-e11d48)" strokeWidth="3.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
