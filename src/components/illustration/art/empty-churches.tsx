import { Shadow } from "./shared";

/** Churches: a church on a card with its place marked by a pin. */
export function EmptyChurches({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="40" y="32" width="80" height="20" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="42" width="92" height="74" rx="9" fill="var(--pic-card)" />
    </g>
    <path d="M70 56h6M73 53v14" stroke="var(--pic-4f46e5)" strokeWidth="3" strokeLinecap="round" />
    <path d="M55 83 73 66l18 17z" fill="var(--pic-ef4444)" />
    <rect x="60" y="81" width="26" height="25" fill="var(--pic-dbeafe)" />
    <rect x="47" y="90" width="13" height="16" rx="2" fill="var(--pic-a5b4fc)" />
    <rect x="86" y="90" width="13" height="16" rx="2" fill="var(--pic-a5b4fc)" />
    <path d="M68 106V95a5 5 0 0 1 10 0v11z" fill="var(--pic-4f46e5)" />
    <circle cx="73" cy="84" r="3.5" fill="var(--pic-f59e0b)" />
    <rect x="42" y="106" width="62" height="3" rx="1.5" fill="var(--pic-10b981)" />
    <path d="M114 40c-9 0-16 6.8-16 15.4C98 66 114 80 114 80s16-14 16-24.6C130 46.8 123 40 114 40z" fill="var(--pic-f97316)" filter={`url(#${id}-s)`} />
    <circle cx="114" cy="55.5" r="6" fill="var(--pic-fff)" />
  </>;
}
