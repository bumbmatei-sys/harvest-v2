import { Shadow } from "./shared";

/** Newsletter statistics: a little piece of the app, in the set's style. */
export function EmptyNewsletter({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-4f46e5)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="32" width="108" height="60" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="42" y="44" width="76" height="40" rx="6" fill="var(--pic-e0e7ff)" />
    <path d="M44 47 L80 68 L116 47" stroke="var(--pic-4f46e5)" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <g filter={`url(#${id}-s)`}>
      <rect x="26" y="100" width="50" height="26" rx="8" fill="var(--pic-card)" />
    </g>
    <rect x="36" y="107" width="22" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="36" y="116" width="30" height="4" rx="2.0" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="84" y="100" width="50" height="26" rx="8" fill="var(--pic-card)" />
    </g>
    <rect x="92" y="114" width="7" height="6" rx="1.5" fill="var(--pic-a5b4fc)" />
    <rect x="103" y="109" width="7" height="11" rx="1.5" fill="var(--pic-a5b4fc)" />
    <rect x="114" y="105" width="7" height="15" rx="1.5" fill="var(--pic-4f46e5)" />
  </>;
}
