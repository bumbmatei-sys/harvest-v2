import { Shadow } from "./shared";

/** Reports: a little piece of the app, in the set's style. */
export function EmptyChart({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-6366f1)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="40" y="30" width="80" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="40" width="112" height="82" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="36" y="52" width="36" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="36" y="62" width="24" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="38" y="96" width="12" height="16" rx="3" fill="var(--pic-a5b4fc)" />
    <rect x="58" y="86" width="12" height="26" rx="3" fill="var(--pic-a5b4fc)" />
    <rect x="78" y="92" width="12" height="20" rx="3" fill="var(--pic-a5b4fc)" />
    <rect x="98" y="74" width="12" height="38" rx="3" fill="var(--pic-6366f1)" />
    <rect x="36" y="112" width="88" height="2" rx="1" fill="var(--pic-line)" />
    <path d="M44 88 L64 78 L84 82 L104 64" stroke="var(--pic-4f46e5)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="104" cy="64" r="4.5" fill="var(--pic-4f46e5)" />
  </>;
}
