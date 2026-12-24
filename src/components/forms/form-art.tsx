/** Harvest-owned: the two drawn pictures of the visitor form, taken from the approved drawings (docs/design/reference/form-page/draw.cjs). Decorative. */
import { useId } from "react";
import { FORM_ART } from "@/lib/theme-registry";

const card = "var(--card)", soft = "var(--muted)", mid = "color-mix(in srgb, var(--foreground) 18%, var(--card))", ink = "color-mix(in srgb, var(--foreground) 80%, var(--card))";
const bar = (x: number, y: number, width: number, height: number, fill: string, radius = height / 2) => <rect x={x} y={y} width={width} height={height} rx={radius} style={{ fill }} />;

export function FormArt({ kind }: { kind: "thanks" | "closed" }) {
  const id = useId(), shadow = `url(#${id})`;
  const badge = (x: number, fill: string) => <><circle cx={x} cy={kind === "thanks" ? 186 : 182} r="31" style={{ fill: "var(--background)" }} /><circle cx={x} cy={kind === "thanks" ? 186 : 182} r="25" fill={fill} /></>;
  return <svg width="250" height="236" viewBox="0 0 250 236" className="overflow-visible" aria-hidden="true" focusable="false" data-form-art={kind}>
    <defs><filter id={id} x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="10" stdDeviation="14" floodColor={FORM_ART.shadow} floodOpacity="0.22" /></filter></defs>
    {kind === "thanks" ? <>
      <g transform="rotate(-8 80 120)" filter={shadow} opacity="0.92"><rect x="26" y="34" width="140" height="170" rx="20" style={{ fill: card }} />{bar(44, 56, 58, 8, soft)}{bar(44, 76, 104, 24, soft, 8)}{bar(44, 110, 104, 24, soft, 8)}</g>
      <g transform="rotate(4 140 118)" filter={shadow}><rect x="62" y="16" width="152" height="188" rx="22" style={{ fill: card }} />
        <circle cx="88" cy="44" r="11" fill={FORM_ART.accent} />{bar(107, 36, 62, 7, ink)}{bar(107, 49, 40, 6, mid)}
        {bar(78, 70, 120, 28, soft, 9)}{bar(88, 81, 54, 6, mid)}{bar(78, 106, 120, 28, soft, 9)}{bar(88, 117, 74, 6, mid)}
        <rect x="78" y="146" width="15" height="15" rx="5" fill={FORM_ART.accent} /><path d="M82 153.6l2.8 2.8 4.8-5.2" fill="none" stroke={FORM_ART.tick} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />{bar(101, 150, 66, 7, mid)}
        {bar(78, 172, 15, 15, soft, 5)}{bar(101, 176, 48, 7, soft)}</g>
      <g filter={shadow}>{badge(205, FORM_ART.done)}<path d="M194.5 186.8l7.2 7.2 14-15" fill="none" stroke={FORM_ART.tick} strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" /></g>
    </> : <>
      <rect x="62" y="16" width="140" height="180" rx="22" fill={FORM_ART.tick} fillOpacity="0.2" stroke={FORM_ART.tick} strokeOpacity="0.7" strokeWidth="2" strokeDasharray="7 8" strokeLinecap="round" transform="rotate(5 130 106)" />
      <g transform="rotate(-6 110 120)" filter={shadow}><rect x="38" y="30" width="148" height="178" rx="22" style={{ fill: card }} />
        <circle cx="64" cy="58" r="11" style={{ fill: soft }} />{bar(83, 50, 60, 7, mid)}{bar(83, 63, 38, 6, soft)}
        {bar(54, 84, 116, 28, soft, 9)}{bar(54, 120, 116, 28, soft, 9)}{bar(54, 160, 74, 7, soft)}{bar(54, 176, 50, 7, soft)}</g>
      <g filter={shadow}>{badge(196, FORM_ART.closed)}
        <g transform="translate(182 168) scale(1.17)" fill="none" stroke={FORM_ART.tick} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71" /><path d="M8 2v3M2 8h3M16 19v3M19 16h3" /></g></g>
    </>}
  </svg>;
}
