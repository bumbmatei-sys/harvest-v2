import { Shadow } from "./shared";

/** Live: a little piece of the app, in the set's style. */
export function EmptyLive({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="40" y="30" width="80" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="28" y="38" width="104" height="64" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="36" y="46" width="88" height="48" rx="6" fill="var(--pic-312e81)" />
    <circle cx="80" cy="70" r="13" fill="var(--pic-card)" />
    <path d="M76 63 L88 70 L76 77 Z" fill="var(--pic-e11d48)" />
    <rect x="42" y="51" width="28" height="11" rx="5.5" fill="var(--pic-ef4444)" />
    <circle cx="49" cy="56.5" r="2.4" fill="var(--pic-fff)" />
    <rect x="55" y="54.5" width="11" height="4" rx="2.0" fill="var(--pic-fff)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="108" width="92" height="18" rx="8" fill="var(--pic-card)" />
    </g>
    <circle cx="46" cy="117" r="5" fill="var(--pic-f97316)" />
    <rect x="56" y="113" width="40" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="56" y="119" width="58" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
