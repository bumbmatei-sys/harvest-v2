import { gold } from "./shared";

/** Signal arcs crossed out by a line; the signal's dot is gold. */
export function Offline() {
  return <>
    <path d="M32.4 61.9 A36 36 0 0 1 87.6 61.9 M41.6 69.6 A24 24 0 0 1 78.4 69.6 M50.8 77.3 A12 12 0 0 1 69.2 77.3" />
    <circle cx="60" cy="87" r="4.5" style={gold} />
    <path d="M36 36 L84 84" style={{ stroke: "var(--illustration-backdrop)", strokeWidth: 7 }} />
    <path d="M36 36 L84 84" />
  </>;
}
