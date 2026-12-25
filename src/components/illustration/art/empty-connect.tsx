import { Shadow } from "./shared";

/** An account to connect: a little piece of the app, in the set's style. */
export function EmptyConnect({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0284c7)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="20" y="52" width="48" height="52" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="44" cy="72" r="11" fill="var(--pic-0284c7)" />
    <circle cx="44" cy="69" r="4" fill="var(--pic-fff)" />
    <path d="M37 79.500 c1 -4.500 3.700 -6 7 -6 s6 1.500 7 6 Z" fill="var(--pic-fff)" />
    <rect x="30" y="90" width="28" height="4" rx="2.0" fill="var(--pic-muted)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="92" y="52" width="48" height="52" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="105" y="61" width="22" height="22" rx="7" fill="var(--pic-7dd3fc)" />
    <path d="M110 72 h12 M116 66 v12" stroke="var(--pic-fff)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="102" y="90" width="28" height="4" rx="2.0" fill="var(--pic-muted)" />
    <path d="M70 78 H90" stroke="var(--pic-0284c7)" strokeWidth="3" strokeDasharray="1 6" fill="none" strokeLinecap="round" />
  </>;
}
