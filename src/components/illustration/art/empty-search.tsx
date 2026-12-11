import { paper } from "./shared";

/** A blank card under a magnifying glass with a gold handle. */
export function EmptySearch() {
  return <>
    <rect x="26" y="30" width="48" height="56" rx="6" style={paper} />
    <path d="M34 42 H62 M34 51 H54 M34 60 H58" />
    <path d="M79 79 L91 91" style={{ stroke: "var(--illustration-accent)", strokeWidth: 7 }} />
    <circle cx="70" cy="68" r="14" style={paper} />
    <path d="M63 63 a8 8 0 0 1 7 -4" />
  </>;
}
