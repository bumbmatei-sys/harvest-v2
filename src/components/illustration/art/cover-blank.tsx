import { Shadow } from "./shared";

/** Blank page: a little piece of the app (the approved reference, shape for shape). */
export function CoverBlank({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-2563eb)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="52" y="30" width="56" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="44" y="38" width="72" height="84" rx="9" fill="var(--pic-card)" />
    </g>
    <circle cx="80" cy="80" r="13" fill="var(--pic-2563eb)" />
    <path d="M80 74 V86 M74 80 H86" stroke="var(--pic-fff)" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </>;
}
