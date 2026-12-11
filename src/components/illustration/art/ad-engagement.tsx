import { paper, gold, heartPath } from "./shared";

/** Two speech bubbles; the reply carries a gold heart. */
export function AdEngagement() {
  return <>
    <path d="M30 30 H66 a6 6 0 0 1 6 6 V54 a6 6 0 0 1 -6 6 H44 L36 67 V60 H30 a6 6 0 0 1 -6 -6 V36 a6 6 0 0 1 6 -6 Z" style={paper} />
    <path d="M33 40 H60 M33 49 H52" />
    <path d="M54 56 H86 a6 6 0 0 1 6 6 V78 a6 6 0 0 1 -6 6 H82 V91 L74 84 H54 a6 6 0 0 1 -6 -6 V62 a6 6 0 0 1 6 -6 Z" style={paper} />
    <path d={heartPath(70, 71, 7)} style={gold} />
  </>;
}
