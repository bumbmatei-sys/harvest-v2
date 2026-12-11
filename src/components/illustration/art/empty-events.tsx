import { paper, gold, ink } from "./shared";

/** A calendar page with one date circled in gold. */
export function EmptyEvents() {
  return <>
    <rect x="30" y="32" width="60" height="56" rx="7" style={paper} />
    <path d="M30 46 H90" />
    <path d="M46 26 V37 M74 26 V37" />
    {[56, 67, 78].flatMap((y) => [42, 54, 66, 78].map((x) => x === 66 && y === 67 ? null : <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" style={ink} />))}
    <circle cx="66" cy="67" r="5.5" style={gold} />
  </>;
}
