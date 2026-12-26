import { PageCard, Shadow } from "./shared";

/** A ministry open again: its page, with a check (docs/design/reference/close-ministry). */
export function MinistryOpen({ id }: { id: string }) {
  return <>
    <defs><Shadow id={`${id}-s`} /></defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-059669)" style={{ opacity: "var(--pic-tile)" }} />
    <PageCard shadow={`${id}-s`} face="var(--pic-2563eb)" />
    <rect x="56" y="106" width="34" height="7" rx="3.5" fill="var(--pic-2563eb)" />
    <circle cx="118" cy="92" r="17" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <circle cx="118" cy="92" r="12.5" fill="var(--pic-059669)" />
    <path d="M112 92.5l4.2 4.2 8-9" fill="none" stroke="var(--pic-fff)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
