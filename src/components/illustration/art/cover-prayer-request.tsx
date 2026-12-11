import { paper, gold, heartPath } from "./shared";

/** A folded card, written on one side, with a gold heart on the other. */
export function CoverPrayerRequest() {
  return <>
    <path d="M28 40 L58 33 V87 L28 91 Z" style={paper} />
    <path d="M58 33 L92 40 V91 L58 87 Z" style={paper} />
    <path d="M35 52 L51 49 M35 61 L51 58 M35 70 L46 68" />
    <path d={heartPath(75, 62, 9)} style={gold} />
  </>;
}
