import { paper, gold, cut } from "./shared";

/** A spiral notepad with three checkbox rows; the first box is ticked in gold. */
export function CoverMeetingNotes() {
  return <>
    <rect x="32" y="30" width="56" height="62" rx="6" style={paper} />
    {[44, 53, 62, 71, 80].map((x) => <path key={x} d={`M${x} 25 V35`} />)}
    <rect x="40" y="44" width="9" height="9" rx="2" style={gold} />
    <path d="M42.3 48.5 L44.3 50.5 L47.3 46.8" style={cut} />
    <path d="M56 48.5 H80" />
    <rect x="40" y="59" width="9" height="9" rx="2" />
    <path d="M56 63.5 H76" />
    <rect x="40" y="74" width="9" height="9" rx="2" />
    <path d="M56 78.5 H72" />
  </>;
}
