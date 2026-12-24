import { Shadow } from "./shared";

/** Plan: a little piece of the app (the approved reference, shape for shape). */
export function CoverPlan({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="38" width="112" height="78" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="34" y="47" width="34" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="34.0" y="62" width="40" height="9" rx="4.5" fill="var(--pic-059669)" />
    <rect x="56.0" y="76" width="46" height="9" rx="4.5" fill="var(--pic-0d9488)" />
    <rect x="86.0" y="90" width="40" height="9" rx="4.5" fill="var(--pic-ef4444)" />
    <rect x="80" y="60" width="1.5" height="44" rx="0.75" fill="var(--pic-line)" />
    <rect x="104" y="60" width="1.5" height="44" rx="0.75" fill="var(--pic-line)" />
    <path d="M34 109 H126" stroke="var(--pic-line)" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
