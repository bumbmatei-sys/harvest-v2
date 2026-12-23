import { Shadow } from "./shared";

/** Event invitation: a little piece of the app (the approved reference, shape for shape). */
export function CoverEventInvite({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="44" width="112" height="62" rx="11" fill="var(--pic-card)" />
    </g>
    <rect x="34" y="54" width="30" height="42" rx="7" fill="var(--pic-ede9fe)" />
    <rect x="34" y="54" width="30" height="13" rx="6" fill="var(--pic-ef4444)" />
    <rect x="34" y="61" width="30" height="6" rx="0" fill="var(--pic-ef4444)" />
    <rect x="43" y="76" width="12" height="6" rx="3.0" fill="var(--pic-7c3aed)" />
    <rect x="45" y="87" width="8" height="4" rx="2.0" fill="var(--pic-c4b5fd)" />
    <rect x="74" y="57" width="46" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="74" y="68" width="34" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="74" y="84" width="26" height="10" rx="5.0" fill="var(--pic-7c3aed)" />
    <rect x="104" y="84" width="22" height="10" rx="5.0" fill="var(--pic-line)" />
  </>;
}
