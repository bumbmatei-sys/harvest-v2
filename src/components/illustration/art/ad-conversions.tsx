import { Shadow } from "./shared";

/** Results: a little piece of the app (the approved reference, shape for shape). */
export function AdConversions({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="36" width="108" height="82" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="36" y="45" width="28" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="36" y="55" width="18" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="106" y="45" width="20" height="11" rx="5.5" fill="var(--pic-d1fae5)" />
    <path d="M110 53 l4 -4.500 l3 2.500 l5 -4.500" stroke="var(--pic-059669)" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M36 100 L52 88 L68 93 L86 76 L102 80 L124 64 V108 H36Z" fill="var(--pic-7c3aed)" opacity=".14" />
    <path d="M36 100 L52 88 L68 93 L86 76 L102 80 L124 64" stroke="var(--pic-7c3aed)" strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="124" cy="64" r="5" fill="var(--pic-ef4444)" stroke="var(--pic-fff)" strokeWidth="2" />
  </>;
}
