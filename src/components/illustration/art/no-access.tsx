import { paper, gold } from "./shared";

/** A closed padlock with a gold keyhole. */
export function NoAccess() {
  return <>
    <path d="M46 54 V44 a14 14 0 0 1 28 0 V54" />
    <rect x="36" y="54" width="48" height="38" rx="8" style={paper} />
    <path d="M60 64 a5 5 0 0 1 2.6 9.3 L64 82 H56 l1.4 -8.7 A5 5 0 0 1 60 64 Z" style={gold} />
  </>;
}
