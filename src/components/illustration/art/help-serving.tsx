import { Shadow } from "./shared";

/** News: who serves (the approved Help drawing, shape for shape). */
export function HelpServing({ id }: { id: string }) {
  const lift = `url(#${id}-s)`;
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-d97706)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={lift}><rect x="30" y="34" width="100" height="34" rx="12" fill="var(--pic-card)" /></g>
    <circle cx="47" cy="51" r="9" fill="var(--pic-2563eb)" />
    <rect x="62" y="45" width="34" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="62" y="54" width="22" height="4" rx="2" fill="var(--pic-line)" />
    <rect x="104" y="45" width="18" height="12" rx="6" fill="var(--pic-d1fae5)" />
    <g filter={lift}><rect x="30" y="76" width="100" height="34" rx="12" fill="var(--pic-card)" /></g>
    <circle cx="47" cy="93" r="9" fill="var(--pic-7c3aed)" />
    <rect x="62" y="87" width="28" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="62" y="96" width="38" height="4" rx="2" fill="var(--pic-line)" />
    <rect x="104" y="87" width="18" height="12" rx="6" fill="var(--pic-f59e0b)" opacity="0.45" />
  </>;
}
