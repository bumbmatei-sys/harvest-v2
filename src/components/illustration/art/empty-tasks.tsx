import { Shadow } from "./shared";

/** Tasks: a little piece of the app, in the set's style. */
export function EmptyTasks({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-0d9488)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="42" y="30" width="76" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="28" y="40" width="104" height="82" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="40" y="52" width="14" height="14" rx="4" fill="var(--pic-10b981)" />
    <path d="M43.500 59 l2.500 2.500 l4.500 -5" stroke="var(--pic-fff)" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="62" y="54" width="46" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="62" y="62" width="28" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="40" y="74" width="14" height="14" rx="4" fill="var(--pic-line)" />
    <rect x="62" y="76" width="56" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="62" y="84" width="36" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="40" y="96" width="14" height="14" rx="4" fill="var(--pic-line)" />
    <rect x="62" y="98" width="38" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="62" y="106" width="48" height="4" rx="2.0" fill="var(--pic-line)" />
    <circle cx="124" cy="108" r="12" fill="var(--pic-0d9488)" />
    <path d="M124 102.500 v11 M118.500 108 h11" stroke="var(--pic-fff)" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
