import { paper, gold } from "./shared";

/** A lectern holding a sheet of notes, with a gold ribbon hanging from its desk. */
export function CoverSermonNotes() {
  return <>
    <path d="M44 44 L48 28 H76 L78 44" style={paper} />
    <path d="M53 34 H72 M52 39 H68" />
    <path d="M30 44 H90 L84 56 H36 Z" style={paper} />
    <rect x="55" y="56" width="10" height="28" style={paper} />
    <path d="M44 84 H76 a3 3 0 0 1 3 3 V91 H41 V87 a3 3 0 0 1 3 -3 Z" style={paper} />
    <path d="M71 55.5 H78 V70 L74.5 66.5 L71 70 Z" style={gold} />
  </>;
}
