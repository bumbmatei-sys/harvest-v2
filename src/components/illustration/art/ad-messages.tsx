import { Shadow } from "./shared";

/** Messages: a little piece of the app (the approved reference, shape for shape). */
export function AdMessages({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0284c7)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="22" y="40" width="78" height="26" rx="11" fill="var(--pic-card)" />
    </g>
    <rect x="33" y="48" width="52" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="33" y="56" width="34" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="62" y="72" width="76" height="24" rx="11" fill="var(--pic-0284c7)" />
    </g>
    <rect x="73" y="82" width="50" height="4" rx="2.0" fill="var(--pic-fff)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="22" y="102" width="100" height="20" rx="10" fill="var(--pic-card)" />
    </g>
    <rect x="32" y="110" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
    <circle cx="128" cy="112" r="10" fill="var(--pic-ef4444)" />
    <path d="M128 116.500 v-9 M124.300 111 l3.700 -3.700 l3.700 3.700" stroke="var(--pic-fff)" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
