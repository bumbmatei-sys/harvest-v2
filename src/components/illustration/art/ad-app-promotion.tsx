import { paper, gold } from "./shared";

/** A phone showing a grid of app tiles; one tile is gold. */
export function AdAppPromotion() {
  return <>
    <rect x="40" y="22" width="40" height="72" rx="8" style={paper} />
    <path d="M55 29 H65 M56 87 H64" />
    {[40, 53, 66].flatMap((y) => [48, 62].map((x) => x === 62 && y === 53
      ? <rect key={`${x}-${y}`} x={x} y={y} width="10" height="10" rx="3" style={gold} />
      : <rect key={`${x}-${y}`} x={x} y={y} width="10" height="10" rx="3" />))}
  </>;
}
