import { Shadow } from "./shared";

/** Signing in again before closing: a lock (docs/design/reference/close-ministry). */
export function MinistryLock({ id }: { id: string }) {
  return <>
    <defs><Shadow id={`${id}-s`} /></defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="46" y="30" width="68" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <rect x="40" y="38" width="80" height="82" rx="12" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <path d="M70 66v-6a10 10 0 0 1 20 0v6" fill="none" stroke="var(--pic-94a3b8)" strokeWidth="4.5" strokeLinecap="round" />
    <rect x="63" y="65" width="34" height="27" rx="8" fill="var(--pic-2563eb)" />
    <circle cx="80" cy="76" r="3.4" fill="var(--pic-fff)" />
    <rect x="78.5" y="77" width="3" height="8" rx="1.5" fill="var(--pic-fff)" />
    {[0, 1, 2, 3, 4].map((dot) => <circle key={dot} cx={62 + dot * 9} cy="105" r="2.8" fill={dot < 3 ? "var(--pic-muted)" : "var(--pic-line)"} />)}
  </>;
}
