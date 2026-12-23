import { Shadow } from "./shared";

/** No access: a little piece of the app (the approved reference, shape for shape). */
export function NoAccess({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="44" y="30" width="72" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="40" width="92" height="74" rx="9" fill="var(--pic-card)" />
    </g>
    <path d="M73 62 V56 Q73 49 80 49 Q87 49 87 56 V62" stroke="var(--pic-7c3aed)" strokeWidth="3.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="68" y="61" width="24" height="18" rx="5" fill="var(--pic-7c3aed)" />
    <circle cx="80" cy="69" r="2.6" fill="var(--pic-fff)" />
    <rect x="79" y="69" width="2" height="5" rx="1" fill="var(--pic-fff)" />
    <circle cx="62" cy="97" r="3.6" fill="var(--pic-muted)" />
    <circle cx="74" cy="97" r="3.6" fill="var(--pic-muted)" />
    <circle cx="86" cy="97" r="3.6" fill="var(--pic-muted)" />
    <circle cx="98" cy="97" r="3.6" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <rect x="108" y="32" width="30" height="20" rx="9" fill="var(--pic-card)" />
    </g>
    <rect x="116" y="40.5" width="14" height="3" rx="1.5" fill="var(--pic-ef4444)" />
  </>;
}
