import { paper, gold, Ground } from "./shared";

/** Three empty chairs in a row, waiting for people; the middle seat is gold. */
export function EmptyPeople() {
  return <>
    <Ground y={90} from={20} to={100} />
    {[24, 50, 76].map((x) => <g key={x}>
      <rect x={x} y="44" width="20" height="20" rx="4" style={paper} />
      <path d={`M${x + 1} 70 V90 M${x + 19} 70 V90`} />
    </g>)}
    <rect x="22" y="64" width="24" height="6" rx="2" style={paper} />
    <rect x="48" y="64" width="24" height="6" rx="2" style={gold} />
    <rect x="74" y="64" width="24" height="6" rx="2" style={paper} />
  </>;
}
