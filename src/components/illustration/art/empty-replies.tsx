import { Shadow } from "./shared";

/** Automatic messages: a little piece of the app, in the set's style. */
export function EmptyReplies({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0d9488)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="22" y="36" width="90" height="34" rx="12" fill="var(--pic-card)" />
    </g>
    <circle cx="39" cy="53" r="9" fill="var(--pic-f97316)" />
    <rect x="54" y="45" width="44" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="54" y="55" width="48" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="54" y="62" width="26" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="48" y="82" width="90" height="34" rx="12" fill="var(--pic-card)" />
    </g>
    <rect x="48" y="82" width="90" height="34" rx="12" fill="var(--pic-d1fae5)" />
    <rect x="60" y="92" width="56" height="4" rx="2.0" fill="var(--pic-10b981)" />
    <rect x="60" y="102" width="40" height="4" rx="2.0" fill="var(--pic-10b981)" />
    <circle cx="126" cy="82" r="11" fill="var(--pic-0d9488)" />
    <path d="M128 74.500 L120.500 84 H125.500 L123.500 90 L131.500 80 H126.500 Z" fill="var(--pic-fff)" />
  </>;
}
