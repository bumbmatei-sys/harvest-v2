import { Shadow } from "./shared";

/** The days a closed ministry waits: an hourglass over them (docs/design/reference/close-ministry). */
export function MinistryWaiting({ id }: { id: string }) {
  return <>
    <defs><Shadow id={`${id}-s`} /></defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-d97706)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="48" y="28" width="64" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <rect x="46" y="34" width="68" height="66" rx="12" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <rect x="62" y="42" width="36" height="5" rx="2.5" fill="var(--pic-d97706)" />
    <rect x="62" y="87" width="36" height="5" rx="2.5" fill="var(--pic-d97706)" />
    <path d="M66 47h28c0 12-10 14-10 20s10 8 10 20H66c0-12 10-14 10-20s-10-8-10-20z" fill="var(--pic-e0e7ff)" />
    <path d="M71 53h18c-2 6-7 8-9 13-2-5-7-7-9-13z" fill="var(--pic-f59e0b)" />
    <path d="M67 87c1-7 7-9 13-11 6 2 12 4 13 11z" fill="var(--pic-f59e0b)" />
    <rect x="30" y="106" width="100" height="18" rx="9" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    {[0, 1, 2, 3, 4, 5, 6].map((day) => <rect key={day} x={39 + day * 12} y="112" width="8" height="6" rx="3" fill={day < 2 ? "var(--pic-d97706)" : "var(--pic-line)"} />)}
  </>;
}
