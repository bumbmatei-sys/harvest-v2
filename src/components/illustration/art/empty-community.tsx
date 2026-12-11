import { paper, gold, Ground } from "./shared";

/** Two homes side by side; one window is lit in gold. */
export function EmptyCommunity() {
  return <>
    <Ground y={90} from={20} to={100} />
    <rect x="28" y="58" width="32" height="32" style={paper} />
    <path d="M24 60 L44 43 L64 60" />
    <rect x="39" y="74" width="10" height="16" rx="1.5" />
    <rect x="33" y="64" width="8" height="7" rx="1" />
    <rect x="64" y="64" width="28" height="26" style={paper} />
    <path d="M60 66 L78 51 L96 66" />
    <rect x="72" y="71" width="12" height="10" rx="1.5" style={gold} />
  </>;
}
