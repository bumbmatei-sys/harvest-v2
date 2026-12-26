import { Shadow } from "./shared";

/** What stays a person's own when a ministry closes: their Bible, a note and a heart (docs/design/reference/close-ministry). */
export function MinistryYours({ id }: { id: string }) {
  return <>
    <defs><Shadow id={`${id}-s`} /></defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-4f46e5)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="46" y="28" width="68" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <rect x="28" y="42" width="58" height="72" rx="10" fill="var(--pic-4f46e5)" filter={`url(#${id}-s)`} />
    <rect x="34" y="42" width="4" height="72" fill="var(--pic-fff)" opacity="0.22" />
    <rect x="58.5" y="58" width="5" height="28" rx="2.5" fill="var(--pic-fff)" />
    <rect x="51" y="66" width="20" height="5" rx="2.5" fill="var(--pic-fff)" />
    <rect x="78" y="36" width="54" height="46" rx="10" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <rect x="87" y="46" width="28" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="87" y="56" width="36" height="4" rx="2" fill="var(--pic-line)" />
    <rect x="87" y="64" width="30" height="4" rx="2" fill="var(--pic-line)" />
    <rect x="87" y="72" width="20" height="4" rx="2" fill="var(--pic-a5b4fc)" />
    <rect x="74" y="92" width="62" height="26" rx="13" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <path transform="translate(90 105.5) scale(0.62)" d="M0 9 C-14 0 -10 -10 -4.5 -10 C-1.5 -10 0 -7.5 0 -6 C0 -7.5 1.5 -10 4.5 -10 C10 -10 14 0 0 9Z" fill="var(--pic-ef4444)" />
    <rect x="103" y="100" width="24" height="4" rx="2" fill="var(--pic-muted)" />
    <rect x="103" y="107" width="16" height="4" rx="2" fill="var(--pic-line)" />
  </>;
}
