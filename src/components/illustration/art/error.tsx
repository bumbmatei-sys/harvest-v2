import { paper, gold, ink } from "./shared";

/** A window torn across the middle; a small gold bolt above it. */
export function ErrorArt() {
  return <>
    <path d="M24 46 a6 6 0 0 1 6 -6 h60 a6 6 0 0 1 6 6 v18 l-9 -5 l-10 6 l-9 -6 l-9 6 l-10 -6 l-9 6 l-9 -6 l-7 4 Z" style={paper} />
    <path d="M24 51 H96" />
    {[31, 37, 43].map((x) => <circle key={x} cx={x} cy="45.5" r="1.6" style={ink} />)}
    <path d="M24 76 l7 -4 l9 6 l9 -6 l10 6 l9 -6 l9 6 l10 -6 l9 5 V86 a6 6 0 0 1 -6 6 H30 a6 6 0 0 1 -6 -6 Z" style={paper} />
    <path d="M66 84 H84" />
    <path d="M84 14 L77 26 H83 L79 36 L91 22 H85 L89 14 Z" style={gold} />
  </>;
}
