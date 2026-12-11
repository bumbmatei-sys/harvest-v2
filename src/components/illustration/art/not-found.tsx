import { paper, gold } from "./shared";

/** A compass with its needle turned aside; the north half is gold. */
export function NotFound() {
  return <>
    <circle cx="60" cy="60" r="30" style={paper} />
    <circle cx="60" cy="60" r="24" />
    <path d="M60 30 V35 M60 85 V90 M30 60 H35 M85 60 H90" />
    <g transform="rotate(35 60 60)">
      <path d="M60 41 L66.5 60 H53.5 Z" style={gold} />
      <path d="M53.5 60 H66.5 L60 79 Z" style={paper} />
      <circle cx="60" cy="60" r="2" style={paper} />
    </g>
  </>;
}
