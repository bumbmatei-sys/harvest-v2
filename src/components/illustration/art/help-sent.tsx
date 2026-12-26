import { Shadow } from "./shared";

/** A report has arrived (the approved Help drawing, shape for shape). */
export function HelpSent({ id }: { id: string }) {
  const lift = `url(#${id}-s)`;
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="48" y="28" width="64" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={lift}><rect x="34" y="40" width="78" height="62" rx="14" fill="var(--pic-card)" /></g>
    <rect x="45" y="52" width="40" height="6" rx="3" fill="var(--pic-muted)" />
    <rect x="45" y="64" width="56" height="5" rx="2.5" fill="var(--pic-line)" />
    <rect x="45" y="75" width="48" height="5" rx="2.5" fill="var(--pic-line)" />
    <rect x="45" y="86" width="26" height="6" rx="3" fill="var(--pic-a5b4fc)" />
    <g filter={lift}><rect x="68" y="88" width="62" height="28" rx="14" fill="var(--pic-2563eb)" /></g>
    <circle cx="84" cy="102" r="3" fill="var(--pic-fff)" />
    <circle cx="99" cy="102" r="3" fill="var(--pic-fff)" />
    <circle cx="114" cy="102" r="3" fill="var(--pic-fff)" />
    <g filter={lift}><circle cx="118" cy="48" r="14" fill="var(--pic-card)" /></g>
    <circle cx="118" cy="48" r="10" fill="var(--pic-059669)" />
    <path d="M113.3 48.3l3.3 3.3 6.2-7" fill="none" stroke="var(--pic-fff)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
