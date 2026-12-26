import { Shadow } from "./shared";

/** Waiting: a little piece of the app, in the set's style. */
export function EmptyWaiting({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-f59e0b)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="46" y="24" width="68" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="38" y="30" width="84" height="52" rx="10" fill="var(--pic-card)" />
    </g>
    <path d="M68.5 38 H91.5 C91.5 48 84 51.5 82 56 C84 60.5 91.5 64 91.5 74 H68.5 C68.5 64 76 60.5 78 56 C76 51.5 68.5 48 68.5 38 Z" fill="var(--pic-e0e7ff)" />
    <path d="M69 74 C70 68.5 76 66.5 80 64.5 C84 66.5 90 68.5 91 74 Z" fill="var(--pic-f59e0b)" />
    <rect x="64" y="35" width="32" height="5" rx="2.5" fill="var(--pic-d97706)" />
    <rect x="64" y="72" width="32" height="5" rx="2.5" fill="var(--pic-d97706)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="88" width="108" height="17" rx="7" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="96.5" r="4.8" fill="var(--pic-f97316)" />
    <rect x="48" y="94.5" width="44" height="4" rx="2" fill="var(--pic-muted)" />
    <circle cx="122" cy="96.5" r="5" fill="var(--pic-10b981)" />
    <path d="M119.8 96.6 l1.6 1.6 l2.9 -3.2" stroke="var(--pic-fff)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="109" width="108" height="17" rx="7" fill="var(--pic-card)" />
    </g>
    <circle cx="38" cy="117.5" r="4.8" fill="var(--pic-6366f1)" />
    <rect x="48" y="115.5" width="34" height="4" rx="2" fill="var(--pic-muted)" />
    <circle cx="122" cy="117.5" r="5" fill="var(--pic-10b981)" />
    <path d="M119.8 117.6 l1.6 1.6 l2.9 -3.2" stroke="var(--pic-fff)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
