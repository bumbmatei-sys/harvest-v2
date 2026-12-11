import { paper, tint, gold } from "./shared";

/** A jar with a lid and slot; a gold coin about to drop in. */
export function EmptyGiving() {
  return <>
    <path d="M44 46 H76 V50 C82 54 84 59 84 66 V84 a6 6 0 0 1 -6 6 H42 a6 6 0 0 1 -6 -6 V66 C36 59 38 54 44 50 Z" style={paper} />
    <path d="M38 74 C48 70 54 78 64 74 S78 70 82 73 V84 a5 5 0 0 1 -5 5 H43 a5 5 0 0 1 -5 -5 Z" style={tint} />
    <rect x="41" y="39" width="38" height="8" rx="3" style={paper} />
    <path d="M53 43 H67" />
    <circle cx="60" cy="25" r="7" style={gold} />
  </>;
}
