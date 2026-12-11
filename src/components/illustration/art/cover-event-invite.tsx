import { paper, gold } from "./shared";

/** An admission ticket with a gold stub mark. */
export function CoverEventInvite() {
  return <>
    <g transform="rotate(-8 60 60)">
      <path d="M28 42 H92 a4 4 0 0 1 4 4 V54 a6 6 0 0 0 0 12 V74 a4 4 0 0 1 -4 4 H28 a4 4 0 0 1 -4 -4 V66 a6 6 0 0 0 0 -12 V46 a4 4 0 0 1 4 -4 Z" style={paper} />
      <path d="M74 46 V74" style={{ strokeDasharray: "2 4" }} />
      <path d="M34 53 H62 M34 60 H56 M34 67 H60" />
      <circle cx="85" cy="60" r="5" style={gold} />
    </g>
  </>;
}
