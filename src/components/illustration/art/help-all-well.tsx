import { Shadow } from "./shared";

/** No known issues (the approved Help drawing, shape for shape). */
export function HelpAllWell({ id }: { id: string }) {
  const lift = `url(#${id}-s)`;
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="46" y="28" width="68" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={lift}><rect x="32" y="40" width="96" height="22" rx="11" fill="var(--pic-card)" /></g>
    <circle cx="45" cy="51" r="6" fill="var(--pic-2563eb)" />
    <path d="M42.2 51.2l2 2 3.7-4.2" fill="none" stroke="var(--pic-fff)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="58" y="46.5" width="40" height="4" rx="2" fill="var(--pic-muted)" />
    <rect x="58" y="53.5" width="54" height="3.5" rx="1.7" fill="var(--pic-line)" />
    <g filter={lift}><rect x="32" y="67" width="96" height="22" rx="11" fill="var(--pic-card)" /></g>
    <circle cx="45" cy="78" r="6" fill="var(--pic-7c3aed)" />
    <path d="M42.2 78.2l2 2 3.7-4.2" fill="none" stroke="var(--pic-fff)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="58" y="73.5" width="30" height="4" rx="2" fill="var(--pic-muted)" />
    <rect x="58" y="80.5" width="48" height="3.5" rx="1.7" fill="var(--pic-line)" />
    <g filter={lift}><rect x="32" y="94" width="96" height="22" rx="11" fill="var(--pic-card)" /></g>
    <circle cx="45" cy="105" r="6" fill="var(--pic-059669)" />
    <path d="M42.2 105.2l2 2 3.7-4.2" fill="none" stroke="var(--pic-fff)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="58" y="100.5" width="46" height="4" rx="2" fill="var(--pic-muted)" />
    <rect x="58" y="107.5" width="34" height="3.5" rx="1.7" fill="var(--pic-line)" />
  </>;
}
