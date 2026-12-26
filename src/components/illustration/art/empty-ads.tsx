import { Shadow } from "./shared";

/** Ads: a little piece of the app, in the set's style. */
export function EmptyAds({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="36" y="30" width="74" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="28" y="38" width="80" height="86" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="36" y="46" width="64" height="38" rx="6" fill="var(--pic-e0e7ff)" />
    <path d="M42 78 L56 62 L66 72 L76 58 L94 78 Z" fill="var(--pic-a5b4fc)" />
    <circle cx="48" cy="56" r="4" fill="var(--pic-f59e0b)" />
    <rect x="36" y="92" width="52" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="36" y="102" width="40" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="36" y="110" width="28" height="9" rx="4.5" fill="var(--pic-2563eb)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="100" y="62" width="36" height="36" rx="18" fill="var(--pic-card)" />
    </g>
    <path d="M108 76 L112 76 L124 69 V91 L112 84 L108 84 Z" fill="var(--pic-2563eb)" />
    <path d="M128 75 C131 78 131 82 128 85" stroke="var(--pic-2563eb)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M113 85 L115 92" stroke="var(--pic-2563eb)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
