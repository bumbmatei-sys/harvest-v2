import { Shadow } from "./shared";

/** Notes: a little piece of the app, in the set's style. */
export function EmptyNotes({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-d97706)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="46" y="30" width="68" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="36" y="40" width="82" height="84" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="48" y="54" width="40" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="48" y="68" width="58" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="48" y="78" width="52" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="48" y="88" width="58" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="48" y="98" width="36" height="4" rx="2.0" fill="var(--pic-line)" />
    <g transform="rotate(45 122 100)">
      <rect x="116" y="70" width="12" height="42" rx="3" fill="var(--pic-f59e0b)" />
      <rect x="116" y="70" width="12" height="9" rx="3" fill="var(--pic-e11d48)" />
      <path d="M116 112 L122 124 L128 112 Z" fill="var(--pic-d97706)" />
    </g>
  </>;
}
