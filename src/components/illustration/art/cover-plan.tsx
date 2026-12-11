import { paper, gold } from "./shared";

/** A folded map with a dotted route to a gold flag. */
export function CoverPlan() {
  return <>
    <path d="M24 42 L46 36 L72 42 L96 36 V88 L72 94 L46 88 L24 94 Z" style={paper} />
    <path d="M46 36 V88 M72 42 V94" style={{ strokeOpacity: 0.4 }} />
    <circle cx="34" cy="82" r="3.5" style={paper} />
    <path d="M37.5 80 C48 75 44 66 56 63 S70 62 74 57" style={{ fill: "none", strokeDasharray: "3 5" }} />
    <circle cx="56" cy="63" r="2.6" style={paper} />
    <path d="M77 26 V56" />
    <path d="M77 27 H92 L88 32 L92 37 H77 Z" style={gold} />
  </>;
}
