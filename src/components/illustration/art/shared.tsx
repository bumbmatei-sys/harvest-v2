// Shared parts of the drawings (founder, 23 Dec 2026, "option A"; docs/design/reference/drawings). Every colour is a `--pic-*` theme token
// (theme-registry.ts). Ids come from the caller, so many drawings on one page never share one.

/** The one soft shadow of a white card. Its region is the whole picture: a region tied to a very small card cuts the shadow to a faint square. */
export function Shadow({ id }: { id: string }) {
  return <filter id={id} x="0" y="0" width="160" height="150" filterUnits="userSpaceOnUse">
    <feDropShadow dx="0" dy="4" stdDeviation="5" floodColor="var(--pic-flood)" style={{ floodOpacity: "var(--pic-shadow)" }} />
  </filter>;
}

/** A two-stop fill, top to bottom or corner to corner. */
export function Gradient({ id, from, to, diagonal = false }: { id: string; from: string; to: string; diagonal?: boolean }) {
  return <linearGradient id={id} x1="0" y1="0" x2={diagonal ? "1" : "0"} y2="1"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient>;
}

/** A little public page: a header picture, a face and three lines. */
export function PageCard({ shadow, face }: { shadow: string; face: string }) {
  return <>
    <rect x="44" y="30" width="72" height="18" rx="9" fill="var(--pic-card)" opacity="0.55" />
    <rect x="32" y="39" width="82" height="80" rx="10" fill="var(--pic-card)" filter={`url(#${shadow})`} />
    <rect x="39" y="46" width="68" height="24" rx="6" fill="var(--pic-e0e7ff)" />
    <path d="M44 70l13-13 9 9 12-15 19 19z" fill="var(--pic-a5b4fc)" />
    <circle cx="50" cy="53" r="3.4" fill="var(--pic-f59e0b)" />
    <circle cx="73" cy="73" r="9" fill="var(--pic-card)" />
    <circle cx="73" cy="73" r="7" fill={face} />
    <rect x="56" y="87" width="34" height="5" rx="2.5" fill="var(--pic-muted)" />
    <rect x="48" y="97" width="50" height="4" rx="2" fill="var(--pic-line)" />
  </>;
}
