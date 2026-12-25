import { Shadow } from "./shared";

/** Notifications: a little piece of the app, in the set's style. */
export function EmptyNotifications({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <g filter={`url(#${id}-s)`}>
      <rect x="24" y="34" width="112" height="34" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="43" cy="51" r="11" fill="var(--pic-2563eb)" />
    <path d="M43 44.500 c-3.600 0 -5 2.600 -5 5.500 c0 3.800 -1.600 4.600 -1.600 5.600 h13.200 c0 -1 -1.600 -1.800 -1.600 -5.600 c0 -2.900 -1.400 -5.500 -5 -5.500 Z" fill="var(--pic-fff)" />
    <circle cx="43" cy="57" r="1.8" fill="var(--pic-fff)" />
    <rect x="60" y="45" width="48" height="4" rx="2.0" fill="var(--pic-muted)" />
    <rect x="60" y="54" width="62" height="4" rx="2.0" fill="var(--pic-line)" />
    <circle cx="125" cy="45" r="4" fill="var(--pic-ef4444)" />
    <rect x="24" y="74" width="112" height="24" rx="9" fill="var(--pic-card)" opacity="0.8" />
    <circle cx="43" cy="86" r="6" fill="var(--pic-94a3b8)" />
    <rect x="60" y="82" width="36" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="60" y="90" width="52" height="4" rx="2.0" fill="var(--pic-line)" />
    <rect x="32" y="104" width="96" height="20" rx="8" fill="var(--pic-card)" opacity="0.55" />
    <circle cx="47" cy="114" r="4.5" fill="var(--pic-94a3b8)" />
    <rect x="62" y="112" width="44" height="4" rx="2.0" fill="var(--pic-line)" />
  </>;
}
