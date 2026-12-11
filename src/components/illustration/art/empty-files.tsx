import { paper, tint, gold } from "./shared";

/** A folder with a sheet peeking out; a gold label on the front. */
export function EmptyFiles() {
  return <>
    <path d="M26 44 a4 4 0 0 1 4 -4 h16 l6 6 h38 a4 4 0 0 1 4 4 v38 a4 4 0 0 1 -4 4 H30 a4 4 0 0 1 -4 -4 Z" style={tint} />
    <path d="M26 44 a4 4 0 0 1 4 -4 h16 l6 6 h38 a4 4 0 0 1 4 4 v6" style={{ fill: "none" }} />
    <rect x="38" y="32" width="44" height="32" rx="3" style={paper} />
    <path d="M45 41 H71 M45 48 H63" />
    <path d="M26 58 a4 4 0 0 1 4 -4 h60 a4 4 0 0 1 4 4 v30 a4 4 0 0 1 -4 4 H30 a4 4 0 0 1 -4 -4 Z" style={paper} />
    <rect x="51" y="68" width="18" height="6" rx="3" style={gold} />
  </>;
}
