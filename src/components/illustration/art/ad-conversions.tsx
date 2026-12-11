import { paper, goldLine, Ground } from "./shared";

/** Four rising bars under a gold upward arrow. */
export function AdConversions() {
  return <>
    <Ground y={90} from={26} to={96} />
    <rect x="32" y="68" width="11" height="22" rx="2" style={paper} />
    <rect x="48" y="58" width="11" height="32" rx="2" style={paper} />
    <rect x="64" y="48" width="11" height="42" rx="2" style={paper} />
    <rect x="80" y="38" width="11" height="52" rx="2" style={paper} />
    <path d="M28 52 L46 38 L60 44 L82 22 M74 21 H83 V30" style={{ ...goldLine, strokeWidth: 2.4 }} />
  </>;
}
