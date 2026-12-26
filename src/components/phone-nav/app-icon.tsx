"use client";
import { useId, type ReactNode } from "react";
import { TILE_PATH } from "./tile-shape";
import { cn } from "@/lib/utils";

/*
 * DRAWING FOR APPROVAL, not for merge: bigger phone-style app icons (founder, 26 Dec 2026, version B): vivid layered objects on a tile that is
 * near-black in dark mode and white in light mode. Our own drawings; every colour is a theme token (theme-registry.ts).
 */

const heart = (x: number, y: number, s: number) => `M${x} ${y + 9 * s}C${x - 4 * s} ${y + 6 * s} ${x - 11 * s} ${y + 2 * s} ${x - 11 * s} ${y - 3.5 * s}c0-${3.5 * s} ${2.7 * s}-${5.8 * s} ${5.8 * s}-${5.8 * s} ${2.3 * s} 0 ${4.2 * s} ${1.3 * s} ${5.2 * s} ${3.2 * s} ${s}-${1.9 * s} ${2.9 * s}-${3.2 * s} ${5.2 * s}-${3.2 * s} ${3.1 * s} 0 ${5.8 * s} ${2.3 * s} ${5.8 * s} ${5.8 * s} 0 ${5.5 * s}-${7 * s} ${9.5 * s}-${11 * s} ${12.5 * s}Z`;
const round = (d: string, stroke: string, width: number) => <path d={d} fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />;
const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />;
const dot = (x: number, y: number, r: number, fill: string) => <circle cx={x} cy={y} r={r} fill={fill} />;
const person = (x: number, y: number, s: number, fill: string) => <>{dot(x, y, 6.5 * s, fill)}<path d={`M${x - 11 * s} ${y + 19 * s}c0-${7 * s} ${4.5 * s}-${10.5 * s} ${11 * s}-${10.5 * s}s${11 * s} ${3.5 * s} ${11 * s} ${10.5 * s}c0 ${1.2 * s}-${s} ${2 * s}-${2 * s} ${2 * s}h-${18 * s}c-${s} 0-${2 * s}-${.8 * s}-${2 * s}-${2 * s}Z`} fill={fill} /></>;

/** The drawings: `m` the app's colour, `d` and `l` its two companions (all vivid). */
type Layered = (m: string, d: string, l: string) => ReactNode;
const W = "#fff";
const sheet = (x: number, y: number, w: number, h: number, edge: string) => <rect x={x} y={y} width={w} height={h} rx="4" fill={W} stroke={edge} strokeWidth="1.500" />;
const layered: Record<string, Layered> = {
  people: (m, d, l) => <>{person(40, 20, .95, l)}{person(24, 21, 1.15, m)}</>,
  projects: (m, d, l) => <>{box(8, 11, 44, 38, 7, l)}{box(12, 16, 11, 27, 3.500, d)}{box(25, 16, 11, 18, 3.500, m)}{box(38, 16, 10, 23, 3.500, W)}</>,
  tasks: (m, d, l) => <>{box(10, 10, 34, 40, 6, l)}{[19, 29, 39].map((y) => <g key={y}>{box(22, y - 2, 16, 4, 2, W)}{dot(16.500, y, 3, W)}</g>)}{dot(42, 41, 12, m)}{round("M36.500 41l4 4 7-8", W, 4)}</>,
  calendar: () => <><text x="30" y="17" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--hv-icon-red)" suppressHydrationWarning>{new Date().toLocaleDateString("en", { weekday: "short" }).toUpperCase()}</text><text x="30" y="49" textAnchor="middle" fontSize="34" fontWeight="500" fill="var(--hv-icon-ink)" suppressHydrationWarning>{new Date().getDate()}</text></>,
  finance: (m, d, l) => <>{sheet(17, 9, 27, 24, m)}{box(22, 14, 16, 3.500, 1.700, l)}{box(8, 20, 44, 31, 8, m)}{box(34, 29, 19, 13, 6.500, d)}{dot(41, 35.500, 3, W)}</>,
  giving: (m, d, l) => <><path d={heart(36, 21, 1.15)} fill={l} /><path d={heart(26, 30, 1.6)} fill={m} />{round("M15 25c.500-3 2.500-4.800 5-5", W, 2.500)}</>,
  social: (m, d, l) => <><path d="M10 25c0-3 2-4 4-4h8l18-10c2.500-1 5 0 5 3v28c0 3-2.500 4-5 3L22 35h-8c-2 0-4-1-4-4Z" fill={m} />{box(16, 34, 9, 16, 4, d)}{box(40, 9, 8, 38, 4, l)}{round("M51 22c2 1.500 2 10 0 12", d, 3)}</>,
  newsletter: (m, d, l) => <>{box(8, 19, 44, 31, 6, d)}{sheet(14, 8, 32, 30, m)}{box(20, 15, 20, 3.500, 1.700, m)}{box(20, 22, 14, 3.500, 1.700, l)}<path d="M8 25l22 15 22-15v19c0 3.500-2.500 6-6 6H14c-3.500 0-6-2.500-6-6Z" fill={m} /></>,
  forms: (m, d, l) => <>{box(11, 9, 38, 44, 7, m)}{box(15, 14, 30, 35, 4, W)}{box(21, 6, 18, 10, 4, d)}{[24, 33, 42].map((y, i) => <g key={y}>{box(19, y - 3, 6, 6, 2, i < 2 ? m : l)}{box(29, y - 1.800, 12, 3.600, 1.800, l)}</g>)}</>,
  communities: (m, d, l) => <>{person(14, 22, .8, l)}{person(46, 22, .8, l)}{person(30, 20, 1.15, m)}</>,
  courses: (m, d, l) => <><path d="M17 31v11c0 4 6 7 13 7s13-3 13-7V31l-13 6Z" fill={d} /><path d="M30 10L54 22 30 34 6 22Z" fill={m} stroke={m} strokeWidth="3" strokeLinejoin="round" />{round("M50 24v14", d, 3)}{box(47, 37, 6, 9, 3, l)}</>,
  store: (m, d, l) => <>{box(11, 26, 38, 25, 4, l)}{box(25, 33, 11, 18, 2.500, d)}<path d="M12 10h36l4 14c0 3.500-2.500 6-5.500 6S41 28 41 25c0 3-2.500 5-5.500 5S30 28 30 25c0 3-2.500 5-5.500 5S19 28 19 25c0 3-2.500 5-5.500 5S8 27.500 8 24Z" fill={m} /></>,
  events: (m, d, l) => <g transform="rotate(-10 30 30)">{box(13, 10, 36, 25, 5, l)}<path d="M8 25c0-3 2-4.500 4.500-4.500h35c2.500 0 4.500 1.500 4.500 4.500v5c-3 .500-5 2-5 4.500s2 4 5 4.500v5c0 3-2 4.500-4.500 4.500h-35C10 48.500 8 47 8 44v-5c3-.500 5-2 5-4.500S11 30.500 8 30Z" fill={m} /><path d="M39 23v23" stroke={W} strokeWidth="2" strokeDasharray="3 3" />{box(18, 30, 15, 4, 2, W)}{box(18, 37, 10, 4, 2, W)}</g>,
  docs: (m, d, l) => <>{box(19, 7, 29, 38, 5, l)}<path d="M12 17c0-3 2-5 5-5h16l10 10v27c0 3-2 5-5 5H17c-3 0-5-2-5-5Z" fill={m} /><path d="M33 12v6c0 2.500 1.500 4 4 4h6Z" fill={d} />{box(18, 28, 19, 3.500, 1.700, W)}{box(18, 35, 19, 3.500, 1.700, W)}{box(18, 42, 11, 3.500, 1.700, W)}</>,
  files: (m, d) => <><path d="M8 15c0-3 2-5 5-5h11l6 6h17c3 0 5 2 5 5v22H8Z" fill={d} />{box(14, 18, 32, 20, 3, W)}<path d="M8 27c0-3 2-5 5-5h34c3 0 5 2 5 5v18c0 3-2 5-5 5H13c-3 0-5-2-5-5Z" fill={m} /></>,
  website: (m, d, l) => <>{box(7, 11, 46, 38, 7, l)}<path d="M7 22v-4c0-4.500 2.500-7 7-7h32c4.500 0 7 2.500 7 7v4Z" fill={d} />{[13.500, 19.500, 25.500].map((x) => <g key={x}>{dot(x, 16.500, 2, W)}</g>)}{box(13, 27, 17, 17, 3, m)}{box(34, 28, 13, 4, 2, d)}{box(34, 36, 13, 4, 2, W)}</>,
  reports: (m, d, l) => <>{box(9, 9, 42, 42, 8, l)}{box(15, 31, 8, 14, 3, m)}{box(26, 16, 8, 29, 3, d)}{box(37, 24, 8, 21, 3, m)}</>,
  browser: (m, d) => <>{dot(30, 30, 23, m)}{dot(30, 30, 18, W)}<path d="M41 19L33 33 27 27Z" fill="#d0473f" /><path d="M19 41l8-14 6 6Z" fill={d} />{dot(30, 30, 2.500, W)}</>,
  booking: (m, d, l) => <>{box(9, 11, 36, 36, 7, l)}{box(9, 11, 36, 10, 5, m)}{box(16, 7, 5, 9, 2.500, d)}{box(33, 7, 5, 9, 2.500, d)}{dot(41, 41, 13, m)}{round("M41 34v7.500l5 3.500", W, 3.500)}</>,
  inbox: (m, d, l) => <>{sheet(15, 9, 30, 30, m)}{box(21, 16, 18, 3.500, 1.700, l)}{box(21, 23, 13, 3.500, 1.700, l)}<path d="M8 31h13c1 4 4.500 6.500 9 6.500s8-2.500 9-6.500h13v13c0 4-3 7-7 7H15c-4 0-7-3-7-7Z" fill={m} /></>,
  bible: (m, d, l) => <>{box(12, 8, 37, 44, 5, d)}{box(16, 45, 33, 5, 1.500, l)}<path d="M17 8h32v36H17c-2 0-4 .700-5 2V13c0-3 2-5 5-5Z" fill={m} />{round("M31 15v20M24 22h14", W, 4)}{box(37, 44, 6, 12, 1, "#c79a1e")}</>,
  library: (m, d, l) => <>{box(9, 14, 11, 33, 2.500, d)}{box(21, 9, 11, 38, 2.500, m)}<path d="M34 17l10-3 9 31-10 3Z" fill={l} />{box(9, 20, 11, 3, 0, W)}{box(21, 16, 11, 3, 0, W)}{box(6, 47, 48, 5, 2.500, d)}</>,
  notes: (m, d, l) => <>{box(10, 9, 36, 43, 6, l)}{box(10, 9, 36, 10, 5, m)}{box(17, 26, 22, 3.500, 1.700, d)}{box(17, 34, 16, 3.500, 1.700, d)}<path d="M46 23l6 6-18 18-8 2 2-8Z" fill={m} stroke={W} strokeWidth="1.500" strokeLinejoin="round" /></>,
  saved: (m, d, l) => <>{box(10, 12, 32, 38, 6, l)}<path d="M22 8h20c2.500 0 4 1.500 4 4v38c0 2-2 3-3.700 1.700L32 44l-10.300 7.700C20 53 18 52 18 50V12c0-2.500 1.500-4 4-4Z" fill={m} /><path d="M32 17l2.600 5.400 5.900.800-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900-4.300-4.100 5.900-.800Z" fill={W} /></>,
  prayer: (m, d, l) => <>{dot(30, 27, 20, l)}<path d="M29 12c-1.800 0-3 1-3.500 2.800L18 34l-4 4.500 9.500 9 5-6c.800-1 1.500-2.300 1.500-3.800V13c0-.600-.400-1-1-1Z" fill={m} /><path d="M31 12c1.800 0 3 1 3.500 2.800L42 34l4 4.500-9.500 9-5-6c-.800-1-1.500-2.300-1.500-3.800V13c0-.600.400-1 1-1Z" fill={d} />{box(9, 41, 17, 9, 3, d)}{box(34, 41, 17, 9, 3, m)}</>,
  churches: (m, d, l) => <>{box(8, 35, 44, 16, 2, l)}{round("M30 6v11M25 11h10", d, 3.500)}<path d="M18 29h24v22H18Z" fill={W} stroke={d} strokeWidth="1.500" /><path d="M30 15l16 15H14Z" fill={m} /><path d="M25 51V42c0-3 2.200-5.500 5-5.500s5 2.500 5 5.500v9Z" fill={d} />{dot(30, 26, 3, W)}</>,
  settings: (m, d, l) => <><g fill={m}>{[0, 45, 90, 135].map((a) => <rect key={a} x="25.500" y="7" width="9" height="46" rx="3.500" transform={`rotate(${a} 30 30)`} />)}{dot(30, 30, 17, m)}</g>{dot(30, 30, 11, l)}{dot(30, 30, 5.500, d)}</>,
  serving: (m, d) => <><path d={heart(30, 20, 1.2)} fill={m} />{box(7, 37, 10, 16, 3, d)}{round("M19 40c6-1 9 3 14 3h5c4 0 4 5.500 0 5.500h-9M38 47l8-5c4-2.500 7 2 3.500 5L42 52c-2 1.500-4 2-6.500 2H19", d, 4.500)}</>,
  readingPlans: (m, d, l) => <><path d="M30 17c-5-4-13-5-21-3v34c8-2 16-1 21 3Z" fill={l} /><path d="M30 17c5-4 13-5 21-3v34c-8-2-16-1-21 3Z" fill={W} stroke={d} strokeWidth="1.500" /><path d="M36 14v18l5-4 5 4V13c-3-.500-7 0-10 1Z" fill={m} />{box(14, 24, 11, 3.500, 1.700, d)}{box(14, 32, 11, 3.500, 1.700, d)}</>,
  discover: (m, d) => <>{dot(30, 30, 22, m)}{dot(30, 30, 17, W)}<path d="M30 16l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill={d} /></>,
  connect: (m, d, l) => <><path d="M24 24c0-3 2-5 5-5h18c3 0 5 2 5 5v11c0 3-2 5-5 5v8l-9-8h-9c-3 0-5-2-5-5Z" fill={l} /><path d="M8 15c0-3 2-5 5-5h20c3 0 5 2 5 5v12c0 3-2 5-5 5H22l-9 8v-8c-3 0-5-2-5-5Z" fill={m} />{[16, 23, 30].map((x) => <g key={x}>{dot(x, 21, 2.500, W)}</g>)}</>,
  activity: (m, d, l) => <>{box(8, 10, 44, 40, 8, l)}{round("M13 32h8l5-14 9 26 5-12h8", d, 4.500)}</>,
  reminder: (m, d) => <><path d="M30 8c-9 0-14 7-14 16v9l-5 8c-1 2 0 3.500 2.500 3.500h33c2.500 0 3.500-1.500 2.500-3.500l-5-8v-9c0-9-5-16-14-16Z" fill={m} />{box(23, 47, 14, 6, 3, d)}{dot(44, 15, 7, "#d0473f")}</>,
  more: (m, d, l) => <>{box(12, 12, 16, 16, 5, m)}{box(32, 12, 16, 16, 5, l)}{box(12, 32, 16, 16, 5, l)}{box(32, 32, 16, 16, 5, d)}</>,
};

/** Kinds of thing (the + menu) whose symbol would be lost under their app's. */
const plus = (m: string, x = 42, y = 42) => <>{dot(x, y, 11, m)}{round(`M${x} ${y - 5}v10M${x - 5} ${y}h10`, W, 3.500)}</>;
Object.assign(layered, {
  gift: (m, d, l) => <>{box(13, 31, 34, 21, 5, m)}{box(10, 20, 40, 11, 4, d)}{box(27, 20, 6, 32, 0, W)}<path d="M30 20c-3-9-13-12-14-5-.700 4 3 5 7 5ZM30 20c3-9 13-12 14-5 .700 4-3 5-7 5Z" fill={l} stroke={d} strokeWidth="2" /></>,
  personAdd: (m, d) => <>{person(25, 19, 1.35, m)}{plus(d)}</>,
  expense: (m, d, l) => <><path d="M15 12c0-3 2-5 5-5h20c3 0 5 2 5 5v40l-5-4-5 4-5-4-5 4-5-4-5 4Z" fill={l} />{[18, 26].map((y) => <g key={y}>{box(21, y, 18, 4, 2, m)}</g>)}{box(21, 36, 9, 5, 2.500, d)}{box(32, 36, 7, 5, 2.500, d)}</>,
  followUp: (m, d, l) => <>{dot(30, 30, 22, l)}{round("M45 35c-2.500 8-10 12-18 10-8.500-2-13-10-11-18.500s10-13 18.500-11c4 1 6.500 3 8.500 5.500", m, 5.500)}<path d="M49 12v16H33Z" fill={d} stroke={d} strokeWidth="2" strokeLinejoin="round" /></>,
  invite: (m, d) => <>{box(8, 14, 40, 30, 7, m)}{round("M12 20l16 12 16-12", W, 3.500)}{plus(d, 43, 42)}</>,
  qr: (m, d) => <>{[[11, 11, m], [33, 11, d], [11, 33, d]].map(([x, y, c]) => <g key={`${x}-${y}`}>{box(x as number, y as number, 16, 16, 4, c as string)}{box((x as number) + 5, (y as number) + 5, 6, 6, 1.500, W)}</g>)}{box(33, 33, 7, 7, 2, m)}{box(42, 33, 7, 7, 2, d)}{box(33, 42, 7, 7, 2, d)}{box(42, 42, 7, 7, 2, m)}</>,
  upload: (m, d, l) => <>{box(8, 34, 44, 18, 6, l)}<path d="M30 7l15 16h-9v17H24V23h-9Z" fill={m} />{dot(43, 45, 3, d)}</>,
  organization: (m, d, l) => <>{box(39, 22, 12, 30, 3, l)}{box(12, 9, 25, 43, 4, m)}{[16, 25, 34].map((y) => <g key={y}>{box(17, y, 5, 5, 1.500, W)}{box(27, y, 5, 5, 1.500, W)}</g>)}{box(20, 42, 9, 10, 1.500, d)}</>,
  pipeline: (m, d, l) => <>{box(8, 11, 44, 11, 5.500, l)}{box(14, 25, 32, 11, 5.500, m)}{box(21, 39, 18, 11, 5.500, d)}</>,
} satisfies Record<string, Layered>);

const alias: Record<string, string> = {
  learning: "courses", task: "tasks", note: "docs", document: "docs", personalNote: "notes", message: "inbox", newMessage: "inbox", personalReminder: "reminder",
  person: "personAdd", campaign: "projects", event: "calendar", fundraiser: "giving", form: "forms",
};
export const appIconId = (id: string | undefined) => { const key = id && (alias[id] ?? id); return key && layered[key] ? key : null; };

/** Each icon's colour and two companions (theme tokens `--hv-icon-*`); chosen so that no two neighbours in the grid share one. */
type Hue = "blue" | "green" | "orange" | "red" | "pink" | "purple" | "indigo" | "teal" | "yellow" | "gray";
const companions: Record<Hue, [Hue, Hue]> = {
  blue: ["indigo", "teal"], green: ["teal", "yellow"], orange: ["red", "yellow"], red: ["pink", "orange"], pink: ["red", "orange"],
  purple: ["indigo", "pink"], indigo: ["blue", "teal"], teal: ["blue", "green"], yellow: ["orange", "blue"], gray: ["gray", "gray"],
};
const hues: Record<string, Hue> = {
  people: "blue", projects: "yellow", tasks: "purple", calendar: "red", finance: "green", giving: "pink", social: "orange", newsletter: "blue", forms: "red",
  communities: "green", courses: "indigo", readingPlans: "orange", store: "purple", events: "red", docs: "orange", files: "blue", website: "green", reports: "purple",
  booking: "red", browser: "teal", inbox: "teal", bible: "yellow", library: "indigo", notes: "yellow", saved: "purple", prayer: "pink", churches: "teal", settings: "gray",
  serving: "red", discover: "blue", connect: "teal", activity: "orange", reminder: "purple", more: "gray",
  personAdd: "blue", gift: "green", expense: "green", followUp: "purple", invite: "blue", qr: "red", upload: "blue", organization: "blue", pipeline: "blue",
};

/** One app's icon: the same drawing wherever the app is shown, at any size. */
export function AppIconArt({ id, className }: { id: string; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ""), key = appIconId(id)!;
  const hue = hues[key] ?? "gray", [second, third] = companions[hue];
  const color = (name: Hue) => `var(--hv-icon-${name})`;
  return <svg aria-hidden="true" data-app-icon={key} viewBox="0 0 60 60" className={cn("shrink-0", className)}>
    <defs><clipPath id={`${uid}c`}><path d={TILE_PATH} /></clipPath>
      <linearGradient id={`${uid}t`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--hv-icon-tile-top)" }} /><stop offset="1" style={{ stopColor: "var(--hv-icon-tile-bottom)" }} /></linearGradient></defs>
    <path d={TILE_PATH} fill={`url(#${uid}t)`} />
    {/* The rim is drawn inside the shape: half of a 2px line. */}
    <path d={TILE_PATH} fill="none" stroke="var(--hv-icon-rim)" strokeWidth="2" clipPath={`url(#${uid}c)`} />
    <g transform="translate(30 30) scale(.93) translate(-30 -30)">{layered[key](color(hue), color(second), color(third))}</g>
  </svg>;
}
