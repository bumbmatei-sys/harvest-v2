import { paper, gold, cut } from "./shared";

/** A blank sheet with a folded corner and a gold plus. */
export function CoverBlank() {
  return <>
    <path d="M42 26 H70 L84 40 V88 a4 4 0 0 1 -4 4 H42 a4 4 0 0 1 -4 -4 V30 a4 4 0 0 1 4 -4 Z" style={paper} />
    <path d="M70 26 V36 a4 4 0 0 0 4 4 H84" />
    <circle cx="61" cy="64" r="10" style={gold} />
    <path d="M61 59 V69 M56 64 H66" style={cut} />
  </>;
}
