import { paper, gold, ink, sparklePath } from "./shared";

/** A round badge with a check; a gold sparkle beside it. */
export function Success() {
  return <>
    <circle cx="58" cy="62" r="24" style={paper} />
    <path d="M47 62 L55 70 L70 54" />
    <path d={sparklePath(86, 34, 8)} style={gold} />
    <path d="M30 32 V40 M26 36 H34" />
    <circle cx="90" cy="82" r="2.2" style={ink} />
  </>;
}
