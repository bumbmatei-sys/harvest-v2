import { paper, gold } from "./shared";

/** A lighthouse sending light both ways; the lamp is gold. */
export function AdAwareness() {
  return <>
    <path d="M24 92 q6 -4 12 0 t12 0 t12 0 t12 0 t12 0 t12 0" />
    <path d="M50 88 L54 48 H66 L70 88 Z" style={paper} />
    <path d="M52 72 H68 M51.2 80 H68.8" />
    <path d="M50 38 L60 29 L70 38 Z" style={paper} />
    <rect x="52" y="38" width="16" height="10" rx="1.5" style={paper} />
    <rect x="55.5" y="40.5" width="9" height="5" rx="1" style={gold} />
    <path d="M46 40 L28 34 M46 46 L28 52 M74 40 L92 34 M74 46 L92 52" />
  </>;
}
