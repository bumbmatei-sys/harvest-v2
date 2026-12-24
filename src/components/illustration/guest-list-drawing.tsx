/** Founder's option A drawing, shapes copied from docs/design/reference/drawings ("Volunteers"): three answer rows, two ticked. Decorative and still. */
import { useId } from "react";
import { GUEST_LIST_DRAWING as colour } from "@/lib/theme-registry";

export function GuestListDrawing() {
  const id = useId();
  return <svg viewBox="0 0 160 150" width="176" height="165" aria-hidden="true" focusable="false" data-guest-list-drawing="">
    <defs><filter id={`${id}shadow`} x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="4" stdDeviation="5" floodColor={colour.shadow} floodOpacity="0.16" /></filter></defs>
    <rect x="10" y="18" width="140" height="116" rx="28" fill={colour.tile} className="opacity-[.13] dark:opacity-[.26]" />
    {[46, 76, 106].map((y, row) => <g key={y}>
      <rect x="24" y={y - 12} width="112" height="24" rx="8" fill={colour.card} filter={`url(#${id}shadow)`} />
      <clipPath id={`${id}face${row}`}><circle cx="38" cy={y} r="7.5" /></clipPath>
      <circle cx="38" cy={y} r="7.5" fill={colour.people[row]} />
      <g clipPath={`url(#${id}face${row})`} fill={colour.face}><circle cx="38" cy={y - 1.35} r="2.7" /><ellipse cx="38" cy={y + 6.375} rx="5.1" ry="4.125" /></g>
      <rect x="52" y={y - 2} width="44" height="4" rx="2" fill={colour.bar} />
      {row < 2 ? <><circle cx="122" cy={y} r="7" fill={colour.tick} /><path d={`M118.8 ${y}l2.5 2.5l4.5-5`} stroke={colour.face} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></>
        : <circle cx="122" cy={y} r="6" fill="none" stroke={colour.line} strokeWidth="2" />}
    </g>)}
  </svg>;
}
