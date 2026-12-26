import { Shadow } from "./shared";

/** News: a book saved to read offline (the approved Help drawing, shape for shape). */
export function HelpOffline({ id }: { id: string }) {
  const lift = `url(#${id}-s)`;
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={lift}><rect x="40" y="30" width="74" height="94" rx="10" fill="var(--pic-4f46e5)" /></g>
    <rect x="46" y="30" width="4" height="94" rx="0" fill="var(--pic-fff)" opacity="0.25" />
    <rect x="62" y="50" width="38" height="6" rx="3" fill="var(--pic-fff)" />
    <rect x="62" y="62" width="26" height="5" rx="2.5" fill="var(--pic-fff)" opacity="0.6" />
    <g filter={lift}><rect x="76" y="84" width="56" height="28" rx="14" fill="var(--pic-card)" /></g>
    <circle cx="90" cy="98" r="8" fill="var(--pic-059669)" />
    <path d="M90 93.5v7.5m-3.3-3 3.3 3.3 3.3-3.3" fill="none" stroke="var(--pic-fff)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="103" y="93" width="22" height="4" rx="2" fill="var(--pic-muted)" />
    <rect x="103" y="100" width="15" height="4" rx="2" fill="var(--pic-line)" />
  </>;
}
