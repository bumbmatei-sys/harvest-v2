import { Shadow } from "./shared";

/** Tasks and lists: a little piece of the app (the approved reference, shape for shape). */
export function EmptyList({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="44" y="32" width="72" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="42" width="92" height="74" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="44" y="51" width="34" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="44" y="63" width="12" height="12" rx="4" fill="var(--pic-7c3aed)" />
    <path d="M47 69 l2.200 2.200 l4 -4.400" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="63" y="67" width="48" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="44" y="79" width="12" height="12" rx="4" fill="var(--pic-7c3aed)" />
    <path d="M47 85 l2.200 2.200 l4 -4.400" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="63" y="83" width="38" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="45" y="96" width="10" height="10" rx="3" fill="none" stroke="var(--pic-ef4444)" strokeWidth="2" />
    <rect x="63" y="99" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
  </>;
}
