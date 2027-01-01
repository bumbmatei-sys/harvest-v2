import { Shadow } from "./shared";

/** Ministers: a person's profile card with an open Bible. */
export function EmptyMinisters({ id }: { id: string }) {
  return <>
    <defs>
      <Shadow id={`${id}-s`} />
    </defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill="var(--pic-7c3aed)" style={{ opacity: "var(--pic-tile)" }} />
    <rect x="44" y="30" width="72" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <g filter={`url(#${id}-s)`}>
      <rect x="36" y="39" width="76" height="80" rx="10" fill="var(--pic-card)" />
    </g>
    <circle cx="74" cy="61" r="15" fill="var(--pic-ede9fe)" />
    <circle cx="74" cy="57" r="6" fill="var(--pic-7c3aed)" />
    <path d="M63.500 72c1-6 5.500-8 10.500-8s9.500 2 10.500 8c-3 2.600-6.500 4-10.500 4s-7.500-1.400-10.500-4z" fill="var(--pic-7c3aed)" />
    <rect x="54" y="83" width="40" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="48" y="93" width="52" height="4" rx="2" fill="var(--pic-line)" />
    <rect x="48" y="102" width="34" height="4" rx="2" fill="var(--pic-line)" />
    <g filter={`url(#${id}-s)`}>
      <path d="M82 96c8-4 17-3 22 1 5-4 14-5 22-1v27c-8-3-17-2-22 2-5-4-14-5-22-2z" fill="var(--pic-ea580c)" />
      <path d="M85 97.500c7-2.500 14-1.500 19 2v22c-5-3-12-3.500-19-2zM123 97.500c-7-2.500-14-1.500-19 2v22c5-3 12-3.500 19-2z" fill="var(--pic-fff)" />
    </g>
    <path d="M114 103v13M109.500 107.500h9" stroke="var(--pic-ea580c)" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M89.500 106h10M89.500 111h10" stroke="var(--pic-94a3b8)" strokeWidth="2.2" strokeLinecap="round" />
  </>;
}
