import { Shadow } from "./shared";

/** Bookings: a person's row, open times with one taken, and a clock (docs/design/reference/booking, A_NOBOOK, shape for shape). */
export function EmptyBookings({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="48" y="26" width="64" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="32" y="36" width="96" height="78" rx="14" fill="var(--pic-card)" />
    </g>
    <circle cx="50" cy="54" r="9.5" fill="var(--pic-2563eb)" />
    <circle cx="50" cy="51.4" r="3.3" fill="var(--pic-fff)" />
    <path d="M44.2 59.6c.7-3.7 3-5.1 5.8-5.1s5.1 1.4 5.8 5.1a9.5 9.5 0 0 1-11.6 0z" fill="var(--pic-fff)" />
    <rect x="66" y="48" width="40" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="66" y="57" width="26" height="4" rx="2" fill="var(--pic-line)" />
    {[0, 1, 2].flatMap((x) => [0, 1].map((y) => x === 1 && y === 1 ? null : <g key={`${x}-${y}`}>
      <rect x={41 + x * 27} y={72 + y * 17} width="24" height="12" rx="6" fill="var(--pic-line)" />
      <rect x={48 + x * 27} y={76.3 + y * 17} width="10" height="3.4" rx="1.7" fill="var(--pic-muted)" />
    </g>))}
    <g filter={`url(#${id}-s)`}>
      <rect x="66" y="87.5" width="28" height="15" rx="7.5" fill="var(--pic-ef4444)" />
    </g>
    <rect x="74" y="93.2" width="12" height="3.6" rx="1.8" fill="var(--pic-fff)" />
    <g filter={`url(#${id}-s)`}>
      <circle cx="129" cy="113" r="15" fill="var(--pic-card)" />
    </g>
    <circle cx="129" cy="113" r="9.5" fill="none" stroke="var(--pic-2563eb)" strokeWidth="2.6" />
    <path d="M129 107.8v5.7l3.6 2.2" fill="none" stroke="var(--pic-2563eb)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
