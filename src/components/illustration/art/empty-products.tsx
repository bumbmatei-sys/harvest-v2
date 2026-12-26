import { Shadow } from "./shared";

/** Products: a little piece of the app, in the set's style. */
export function EmptyProducts({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-ea580c)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="36" width="52" height="86" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="31" y="43" width="38" height="44" rx="6" fill="var(--pic-e0e7ff)" />
    <rect x="42" y="52" width="16" height="26" rx="2" fill="var(--pic-4f46e5)" />
    <rect x="33" y="95" width="30" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="31" y="104" width="24" height="10" rx="5" fill="var(--pic-d1fae5)" />
    <rect x="36" y="107" width="14" height="4" rx="2.0" fill="var(--pic-10b981)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="84" y="36" width="52" height="86" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="91" y="43" width="38" height="44" rx="6" fill="var(--pic-ede9fe)" />
    <path d="M100 58 H120 L117 76 H103 Z" fill="var(--pic-f97316)" />
    <path d="M105 60 C105 50 115 50 115 60" stroke="var(--pic-ea580c)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="93" y="95" width="34" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="91" y="104" width="24" height="10" rx="5" fill="var(--pic-d1fae5)" />
    <rect x="96" y="107" width="14" height="4" rx="2.0" fill="var(--pic-10b981)" />
  </>;
}
