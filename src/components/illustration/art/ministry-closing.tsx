import { PageCard, Shadow } from "./shared";

/** Closing a ministry: its page and a calendar that still has days left (docs/design/reference/close-ministry, shape for shape). */
export function MinistryClosing({ id }: { id: string }) {
  return <>
    <defs><Shadow id={`${id}-s`} /></defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <PageCard shadow={`${id}-s`} face="var(--pic-94a3b8)" />
    <rect x="56" y="106" width="34" height="7" rx="3.5" fill="var(--pic-line)" />
    <rect x="92" y="72" width="46" height="46" rx="10" fill="var(--pic-card)" filter={`url(#${id}-s)`} />
    <path d="M92 86v-4a10 10 0 0 1 10-10h26a10 10 0 0 1 10 10v4z" fill="var(--pic-ef4444)" />
    {[0, 1, 2, 3].flatMap((x) => [0, 1].map((y) => <circle key={`${x}${y}`} cx={101 + x * 9.4} cy={95 + y * 10} r="2.7" fill={x + 4 * y < 2 ? "var(--pic-muted)" : "var(--pic-line)"} />))}
    <circle cx="129.2" cy="105" r="5" fill="none" stroke="var(--pic-ef4444)" strokeWidth="2" />
  </>;
}
