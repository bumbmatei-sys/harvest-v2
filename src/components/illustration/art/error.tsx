import { Shadow } from "./shared";

/** Error: a little piece of the app (the approved reference, shape for shape). */
export function ErrorArt({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-e11d48)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="44" y="30" width="72" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="34" y="40" width="92" height="74" rx="9" fill="var(--pic-card)" />
    </g>
    <path d="M75.500 51 Q80 44 84.500 51 L95 70 Q98 76 91 76 H69 Q62 76 65 70Z" fill="var(--pic-ef4444)" />
    <rect x="78.5" y="55" width="3" height="10" rx="1.5" fill="var(--pic-fff)" />
    <circle cx="80" cy="70" r="1.9" fill="var(--pic-fff)" />
    <rect x="56" y="85" width="48" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="64" y="97" width="32" height="10" rx="5.0" fill="var(--pic-ef4444)" />
  </>;
}
