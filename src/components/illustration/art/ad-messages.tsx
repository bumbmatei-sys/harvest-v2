import { paper, gold } from "./shared";

/** A paper plane leaving a dotted trail; its under-wing is gold. */
export function AdMessages() {
  return <>
    <path d="M22 88 C28 82 34 78 42 76" style={{ fill: "none", strokeDasharray: "3 5" }} />
    <path d="M26 58 L94 30 L76 86 L58 68 Z" style={paper} />
    <path d="M58 68 L62 84 L69 75 Z" style={gold} />
    <path d="M94 30 L58 68" />
  </>;
}
