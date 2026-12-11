import { paper, gold, ink, Ground } from "./shared";

/** A signpost with two arrows; the one pointing ahead is gold. */
export function AdTraffic() {
  return <>
    <Ground y={90} from={34} to={86} />
    <path d="M60 36 V90" />
    <circle cx="60" cy="33" r="2.5" style={ink} />
    <path d="M62 40 H85 L92 47.5 L85 55 H62 Z" style={gold} />
    <path d="M58 60 H35 L28 67.5 L35 75 H58 Z" style={paper} />
  </>;
}
