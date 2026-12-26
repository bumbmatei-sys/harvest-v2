import { Shadow } from "./shared";

/** Sign-up: a little piece of the app (the approved reference, shape for shape). */
export function CoverSignUp({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="46" y="28" width="68" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="38" y="36" width="84" height="88" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="38" y="36" width="84" height="14" rx="9" fill="var(--pic-2563eb)" />
    <rect x="38" y="43" width="84" height="7" rx="0" fill="var(--pic-2563eb)" />
    <rect x="48" y="58" width="24" height="3.5" rx="1.75" fill="var(--pic-muted)" />
    <rect x="48" y="65" width="64" height="12" rx="4" fill="none" stroke="var(--pic-line)" strokeWidth="2" />
    <rect x="48" y="82" width="30" height="3.5" rx="1.75" fill="var(--pic-muted)" />
    <rect x="48" y="89" width="64" height="12" rx="4" fill="none" stroke="var(--pic-line)" strokeWidth="2" />
    <rect x="48" y="107" width="34" height="10" rx="5.0" fill="var(--pic-ef4444)" />
  </>;
}
