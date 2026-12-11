import { paper, gold } from "./shared";

/** An empty tray with one envelope above it; the envelope's seal is gold. */
export function EmptyMessages() {
  return <>
    <path d="M24 70 L32 56 H88 L96 70 V86 a4 4 0 0 1 -4 4 H28 a4 4 0 0 1 -4 -4 Z" style={paper} />
    <path d="M24 70 H44 l4 7 h24 l4 -7 H96" />
    <rect x="40" y="26" width="40" height="26" rx="4" style={paper} />
    <path d="M41 28 L60 42 L79 28" />
    <circle cx="60" cy="42" r="4" style={gold} />
  </>;
}
