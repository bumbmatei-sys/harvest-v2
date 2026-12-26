import { Shadow } from "./shared";

/** A booked meeting: the month with the day taken and a green check (docs/design/reference/booking, A_MEET, shape for shape). */
export function SuccessBooked({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="48" y="26" width="64" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="36" width="92" height="84" rx="14" fill="var(--pic-card)" />
    </g>
    <path d="M34 58v-8a14 14 0 0 1 14-14h64a14 14 0 0 1 14 14v8z" fill="var(--pic-2563eb)" />
    <circle cx="50" cy="72" r="4" fill="var(--pic-muted)" />
    <circle cx="50" cy="88" r="4" fill="var(--pic-line)" />
    <circle cx="50" cy="104" r="4" fill="var(--pic-line)" />
    <circle cx="65" cy="72" r="4" fill="var(--pic-line)" />
    <circle cx="65" cy="88" r="4" fill="var(--pic-line)" />
    <circle cx="65" cy="104" r="4" fill="var(--pic-muted)" />
    <circle cx="80" cy="72" r="4" fill="var(--pic-line)" />
    <circle cx="80" cy="104" r="4" fill="var(--pic-line)" />
    <circle cx="95" cy="72" r="4" fill="var(--pic-muted)" />
    <circle cx="95" cy="88" r="4" fill="var(--pic-line)" />
    <circle cx="95" cy="104" r="4" fill="var(--pic-line)" />
    <circle cx="110" cy="72" r="4" fill="var(--pic-line)" />
    <circle cx="110" cy="88" r="4" fill="var(--pic-line)" />
    <circle cx="110" cy="104" r="4" fill="var(--pic-muted)" />
    <rect x="69" y="77" width="22" height="22" rx="8" fill="var(--pic-e0e7ff)" />
    <circle cx="80" cy="88" r="5" fill="var(--pic-2563eb)" />
    <g filter={`url(#${id}-s)`}>
      <circle cx="118" cy="112" r="17" fill="var(--pic-card)" />
    </g>
    <circle cx="118" cy="112" r="12.5" fill="var(--pic-059669)" />
    <path d="M112 112.5l4.2 4.2 8-9" fill="none" stroke="var(--pic-fff)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
