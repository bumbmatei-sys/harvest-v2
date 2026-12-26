import { Shadow } from "./shared";

/** One more check before the Harvest team area: a person's card with a tick (docs/design/reference/harvest-team, `lock`). */
export function TeamCheck({ id }: { id: string }) {
  return <>
    <defs><Shadow id={`${id}-s`} /></defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="48" y="26" width="64" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <rect x="36" y="36" width="88" height="84" rx="14" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <circle cx="80" cy="62" r="15" fill="var(--pic-dbeafe)" />
    <circle cx="80" cy="58" r="5.5" fill="var(--pic-2563eb)" />
    <path d="M69.5 71.5a10.5 9 0 0 1 21 0" fill="var(--pic-2563eb)" />
    <rect x="54" y="86" width="52" height="6" rx="3" fill="var(--pic-muted)" />
    <rect x="62" y="97" width="36" height="5" rx="2.5" fill="var(--pic-line)" />
    <circle cx="116" cy="102" r="17" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <circle cx="116" cy="102" r="12.5" fill="var(--pic-059669)" />
    <path d="M110 102.5l4.2 4.2 8-9" fill="none" stroke="var(--pic-fff)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
