import { paper, gold, dropPath } from "./shared";

/** A funnel gathering three drops into one gold drop below. */
export function AdLeadGeneration() {
  return <>
    <circle cx="46" cy="25" r="3" />
    <circle cx="60" cy="21" r="3" />
    <circle cx="74" cy="25" r="3" />
    <path d="M28 34 H92 L68 60 V80 L52 88 V60 Z" style={paper} />
    <path d="M35 41 H85" />
    <path d={dropPath(60, 92, 3.6)} style={gold} />
  </>;
}
