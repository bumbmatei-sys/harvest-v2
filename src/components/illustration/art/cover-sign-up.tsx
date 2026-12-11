import { paper, tint, gold } from "./shared";

/** A clipboard with two fields and a button; the clip is gold. */
export function CoverSignUp() {
  return <>
    <rect x="32" y="30" width="56" height="62" rx="6" style={paper} />
    <path d="M49 25 H71 a3 3 0 0 1 3 3 V37 H46 V28 a3 3 0 0 1 3 -3 Z" style={gold} />
    <rect x="41" y="46" width="38" height="9" rx="2.5" />
    <rect x="41" y="61" width="38" height="9" rx="2.5" />
    <rect x="41" y="77" width="20" height="8" rx="4" style={tint} />
  </>;
}
