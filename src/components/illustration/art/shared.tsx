import type { CSSProperties } from "react";

// Shared paint for the illustration system (founder exception, 11 Dec 2026). Every colour is a theme token: lines and outlines inherit
// `--illustration-line` from the <Illustration> root, the one gold accent shape uses `--illustration-accent`, and paper-like faces use the card surface.
// No hex colours in this folder (checked in tests/unit/illustrations.test.ts).

/** A face of an object (a page, a card, a body): the card surface, outlined by the inherited line. */
export const paper: CSSProperties = { fill: "var(--surface-card)" };
/** A quiet tinted face (a back sheet, a shadowed side): the line colour at low strength, no outline. */
export const tint: CSSProperties = { fill: "var(--illustration-line)", fillOpacity: 0.14, stroke: "none" };
/** The one gold accent shape of a picture. */
export const gold: CSSProperties = { fill: "var(--illustration-accent)", stroke: "none" };
/** A gold accent drawn as a line (sound waves, a route arrow). */
export const goldLine: CSSProperties = { fill: "none", stroke: "var(--illustration-accent)" };
/** Small solid marks (dots, rivets) in the line colour. */
export const ink: CSSProperties = { fill: "var(--illustration-line)", stroke: "none" };
/** A line drawn in the card colour, used to cut a mark out of a gold shape (a plus, a check). */
export const cut: CSSProperties = { fill: "none", stroke: "var(--surface-card)" };

/** The ground line most objects stand on. */
export function Ground({ y = 92, from = 26, to = 94 }: { y?: number; from?: number; to?: number }) {
  return <path d={`M${from} ${y} H${to}`} />;
}

/** A heart of width about 2*size centred on (cx, cy). */
export function heartPath(cx: number, cy: number, size: number) {
  const s = size / 8;
  return `M${cx} ${cy + 6 * s} C${cx - 8 * s} ${cy} ${cx - 10 * s} ${cy - 4 * s} ${cx - 8 * s} ${cy - 7 * s} C${cx - 6 * s} ${cy - 10 * s} ${cx - 2 * s} ${cy - 10 * s} ${cx} ${cy - 6 * s} C${cx + 2 * s} ${cy - 10 * s} ${cx + 6 * s} ${cy - 10 * s} ${cx + 8 * s} ${cy - 7 * s} C${cx + 10 * s} ${cy - 4 * s} ${cx + 8 * s} ${cy} ${cx} ${cy + 6 * s} Z`;
}

/** A four-point sparkle of radius r centred on (cx, cy). */
export function sparklePath(cx: number, cy: number, r: number) {
  return `M${cx} ${cy - r} Q${cx} ${cy} ${cx + r} ${cy} Q${cx} ${cy} ${cx} ${cy + r} Q${cx} ${cy} ${cx - r} ${cy} Q${cx} ${cy} ${cx} ${cy - r} Z`;
}

/** A drop of height about 3*r with its point at (cx, top). */
export function dropPath(cx: number, top: number, r: number) {
  return `M${cx} ${top} C${cx} ${top} ${cx - r} ${top + 1.4 * r} ${cx - r} ${top + 2 * r} A${r} ${r} 0 0 0 ${cx + r} ${top + 2 * r} C${cx + r} ${top + 1.4 * r} ${cx} ${top} ${cx} ${top} Z`;
}
