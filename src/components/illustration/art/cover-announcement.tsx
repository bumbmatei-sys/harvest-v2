import { paper, goldLine } from "./shared";

/** A megaphone with gold sound waves. */
export function CoverAnnouncement() {
  return <>
    <rect x="28" y="52" width="10" height="16" rx="3" style={paper} />
    <path d="M38 53 L72 38 V82 L38 67 Z" style={paper} />
    <ellipse cx="72" cy="60" rx="4" ry="22" style={paper} />
    <path d="M46 70 L50 86 H57 L54 73" />
    <path d="M84 50 a14 14 0 0 1 0 20 M91 43 a24 24 0 0 1 0 34" style={goldLine} />
  </>;
}
