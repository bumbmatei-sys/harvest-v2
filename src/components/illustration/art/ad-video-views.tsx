import { paper, gold } from "./shared";

/** A screen on a stand with a gold play button and a progress bar. */
export function AdVideoViews() {
  return <>
    <rect x="26" y="32" width="68" height="46" rx="6" style={paper} />
    <path d="M60 78 V86 M48 88 H72" />
    <path d="M55 45 L70 54 L55 63 Z" style={{ ...gold, stroke: "var(--illustration-accent)", strokeLinejoin: "round" }} />
    <path d="M34 70 H86" style={{ strokeOpacity: 0.35 }} />
    <path d="M34 70 H54" />
  </>;
}
