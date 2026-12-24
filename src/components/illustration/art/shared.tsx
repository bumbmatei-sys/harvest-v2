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
