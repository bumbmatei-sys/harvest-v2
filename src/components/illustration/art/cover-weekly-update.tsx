import { paper, tint, gold } from "./shared";

/** A newsletter page on a stack, with a gold masthead. */
export function CoverWeeklyUpdate() {
  return <>
    <rect x="38" y="22" width="52" height="66" rx="5" style={tint} transform="rotate(6 64 55)" />
    <rect x="32" y="26" width="52" height="66" rx="5" style={paper} />
    <rect x="39" y="33" width="38" height="8" rx="2" style={gold} />
    <rect x="39" y="47" width="17" height="15" rx="2" style={tint} />
    <rect x="39" y="47" width="17" height="15" rx="2" />
    <path d="M61 50 H77 M61 55 H73 M61 60 H75" />
    <path d="M39 70 H77 M39 77 H69 M39 84 H73" />
  </>;
}
