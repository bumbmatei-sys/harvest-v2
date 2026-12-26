"use client";
import { useId, type ReactNode } from "react";
import type { PhoneTone } from "@/lib/phone-apps";
import { cn } from "@/lib/utils";

/*
 * DRAWING FOR APPROVAL, not for merge: bigger phone-style app icons in two versions (founder, 26 Dec 2026). Our own drawings.
 * Version A: one white symbol on a soft vertical gradient. Version B: layered coloured objects on a light tile.
 * Both are in the page; `html[data-icon-draft="b"]` shows B (globals.css), so the pictures of both come from the same screens.
 */

/** Continuous corners on a 60 by 60 tile. */
const TILE = "M30 0C46.8 0 52.6 1.2 55.7 4.3 58.8 7.4 60 13.2 60 30s-1.2 22.6-4.3 25.7C52.6 58.8 46.8 60 30 60S7.4 58.8 4.3 55.7C1.2 52.6 0 46.8 0 30S1.2 7.4 4.3 4.3C7.4 1.2 13.2 0 30 0Z";
const heart = (x: number, y: number, s: number) => `M${x} ${y + 9 * s}C${x - 4 * s} ${y + 6 * s} ${x - 11 * s} ${y + 2 * s} ${x - 11 * s} ${y - 3.5 * s}c0-${3.5 * s} ${2.7 * s}-${5.8 * s} ${5.8 * s}-${5.8 * s} ${2.3 * s} 0 ${4.2 * s} ${1.3 * s} ${5.2 * s} ${3.2 * s} ${s}-${1.9 * s} ${2.9 * s}-${3.2 * s} ${5.2 * s}-${3.2 * s} ${3.1 * s} 0 ${5.8 * s} ${2.3 * s} ${5.8 * s} ${5.8 * s} 0 ${5.5 * s}-${7 * s} ${9.5 * s}-${11 * s} ${12.5 * s}Z`;
const round = (d: string, stroke: string, width: number) => <path d={d} fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />;
const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => <rect x={x} y={y} width={w} height={h} rx={r} fill={fill} />;
const dot = (x: number, y: number, r: number, fill: string) => <circle cx={x} cy={y} r={r} fill={fill} />;
const person = (x: number, y: number, s: number, fill: string) => <>{dot(x, y, 6.5 * s, fill)}<path d={`M${x - 11 * s} ${y + 19 * s}c0-${7 * s} ${4.5 * s}-${10.5 * s} ${11 * s}-${10.5 * s}s${11 * s} ${3.5 * s} ${11 * s} ${10.5 * s}c0 ${1.2 * s}-${s} ${2 * s}-${2 * s} ${2 * s}h-${18 * s}c-${s} 0-${2 * s}-${.8 * s}-${2 * s}-${2 * s}Z`} fill={fill} /></>;

/** A's symbols: `w` is the white symbol, `k` the tile's colour for the cuts in it. */
type Solid = (w: string, k: string) => ReactNode;
const solid: Record<string, Solid> = {
  people: (w) => <>{person(23, 21, 1.05, w)}<g opacity=".8">{person(43, 25, .82, w)}</g></>,
  projects: (w, k) => <>{box(11, 13, 38, 34, 7, w)}{box(17, 19, 7, 22, 3, k)}{box(26.5, 19, 7, 14, 3, k)}{box(36, 19, 7, 18, 3, k)}</>,
  tasks: (w, k) => <>{dot(30, 30, 20, w)}{round("M20.5 30.5l6.5 6.5 13-13.500", k, 5.5)}</>,
  calendar: (w, k) => <>{box(11, 13, 38, 36, 8, w)}{box(17, 8, 5, 11, 2.500, w)}{box(38, 8, 5, 11, 2.500, w)}<path d="M11 23h38" stroke={k} strokeWidth="3" />{[20, 30, 40].map((x) => <g key={x}>{dot(x, 31.500, 3, k)}{dot(x, 40.500, 3, k)}</g>)}</>,
  finance: (w, k) => <>{box(10, 16, 40, 30, 8, w)}{round("M15 16l24-6c3-.700 5 1 5 4v2", w, 4)}{box(34, 25, 18, 12, 6, k)}{dot(40.500, 31, 2.800, w)}</>,
  giving: (w) => <path d={heart(30, 27, 1.75)} fill={w} />,
  social: (w, k) => <><path d="M11 26c0-3 2-5 5-5h7l19-10c3-1.500 6 .500 6 4v28c0 3.500-3 5.500-6 4l-19-10h-7c-3 0-5-2-5-5Z" fill={w} />{box(18, 37, 8, 14, 4, w)}<path d="M24 22v15" stroke={k} strokeWidth="2.500" /></>,
  newsletter: (w, k) => <>{box(9, 14, 42, 32, 7, w)}{round("M13 20l17 13 17-13", k, 4)}</>,
  forms: (w, k) => <>{box(13, 11, 34, 40, 7, w)}{box(22, 7, 16, 10, 4, w)}{box(24, 10.500, 12, 3, 1.500, k)}{[25, 34, 43].map((y) => <g key={y}>{dot(21, y, 2.800, k)}{box(27, y - 2, 13, 4, 2, k)}</g>)}</>,
  communities: (w) => <>{person(30, 17, 1, w)}<g opacity=".8">{person(14, 28, .72, w)}{person(46, 28, .72, w)}</g></>,
  courses: (w) => <><path d="M30 12L54 23 30 34 6 23Z" fill={w} strokeLinejoin="round" stroke={w} strokeWidth="3" /><path d="M16 33.500v9c0 3 6.500 6 14 6s14-3 14-6v-9L30 40Z" fill={w} />{round("M51 24.500v13", w, 3.500)}{dot(51, 41, 3.500, w)}</>,
  store: (w, k) => <><path d="M13 20h34l3 26c.300 3-2 5-5 5H15c-3 0-5.300-2-5-5Z" fill={w} />{round("M22 23v-6c0-4.500 3.500-8 8-8s8 3.500 8 8v6", w, 4)}{dot(22, 27, 2.600, k)}{dot(38, 27, 2.600, k)}</>,
  events: (w, k) => <><path d="M9 20c0-3 2-5 5-5h32c3 0 5 2 5 5v5c-3 .500-5 2.500-5 5s2 4.500 5 5v5c0 3-2 5-5 5H14c-3 0-5-2-5-5v-5c3-.500 5-2.500 5-5s-2-4.500-5-5Z" fill={w} /><path d="M30 21.500l2.500 5.200 5.700.800-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.800Z" fill={k} /></>,
  docs: (w, k) => <><path d="M15 14c0-3.500 2.500-6 6-6h13l12 12v26c0 3.500-2.500 6-6 6H21c-3.500 0-6-2.500-6-6Z" fill={w} /><path d="M34 8v8c0 2.500 1.500 4 4 4h8Z" fill={k} opacity=".45" />{[28, 35.500].map((y) => <g key={y}>{box(21, y, 19, 4, 2, k)}</g>)}{box(21, 43, 12, 4, 2, k)}</>,
  files: (w, k) => <><path d="M9 17c0-3.500 2.500-6 6-6h9l6 6h15c3.500 0 6 2.500 6 6v20c0 3.500-2.500 6-6 6H15c-3.500 0-6-2.500-6-6Z" fill={w} /><path d="M9 24h42" stroke={k} strokeWidth="3" /></>,
  website: (w, k) => <>{dot(30, 30, 21, w)}<g fill="none" stroke={k} strokeWidth="3"><ellipse cx="30" cy="30" rx="9.500" ry="21" /><path d="M10 23h40M10 37h40" /></g></>,
  reports: (w) => <>{box(11, 30, 10, 20, 4, w)}{box(25, 10, 10, 40, 4, w)}{box(39, 21, 10, 29, 4, w)}</>,
  browser: (w, k) => <>{dot(30, 30, 21, w)}<path d="M41 19L34.500 34.500 19 41l6.500-15.500Z" fill={k} />{dot(30, 30, 3, w)}</>,
  booking: (w, k) => <>{dot(30, 30, 21, w)}{round("M30 18v12.500l8.500 6", k, 5)}</>,
  inbox: (w, k) => <>{box(10, 11, 40, 38, 9, w)}<path d="M10 32h11c1.500 0 2 .800 2.500 2.300.800 2.500 3 4.200 6.500 4.200s5.700-1.700 6.500-4.200c.500-1.500 1-2.300 2.500-2.300h11" fill="none" stroke={k} strokeWidth="3.500" /></>,
  bible: (w, k) => <><path d="M12 14c0-3.500 2.500-6 6-6h27c2 0 3 1 3 3v35c0 2-1 3-3 3v4c1.200 0 2 .800 2 2H18c-3.500 0-6-2.500-6-6Z" fill={w} />{box(18, 44, 26, 5, 2.500, k)}{round("M30 16v18M23 22.500h14", k, 4.500)}</>,
  library: (w, k) => <>{box(10, 12, 10, 37, 3, w)}{box(23, 9, 10, 40, 3, w)}<path d="M36.500 15.500l8-2c2-.500 3.500.500 4 2.500l7 29c.500 2-.500 3.500-2.500 4l-5.500 1.400c-2 .500-3.500-.500-4-2.500l-7-29c-.500-1.700 0-3 0-3.400Z" fill={w} />{[19, 39].map((y) => <g key={y}>{box(10, y, 10, 3, 0, k)}{box(23, y, 10, 3, 0, k)}</g>)}</>,
  notes: (w, k) => <>{box(12, 10, 36, 40, 8, w)}{[21, 29, 37].map((y) => <g key={y}>{box(19, y, y === 37 ? 12 : 22, 4, 2, k)}</g>)}</>,
  saved: (w) => <path d="M17 13c0-3 2-5 5-5h16c3 0 5 2 5 5v35c0 2.800-2.500 4-4.700 2.400L30 44l-8.300 6.400C19.500 52 17 50.800 17 48Z" fill={w} />,
  prayer: (w, k) => <><path d="M28.800 10c-1.800 0-3.200 1.200-3.800 3L17 34l-6 6.500 10.500 10 8-8.500c1-1 1.300-2.200 1.300-3.500V11.500c0-1-.900-1.500-2-1.500ZM31.200 10c1.800 0 3.200 1.200 3.800 3l8 21 6 6.500-10.500 10-8-8.500c-1-1-1.300-2.200-1.300-3.500Z" fill={w} /><path d="M30 13v26" stroke={k} strokeWidth="2" /></>,
  churches: (w, k) => <>{round("M30 7v12M24.500 12h11", w, 4)}<path d="M30 17l14 11v22H16V28Z" fill={w} /><path d="M16 34L8 40v10h8ZM44 34l8 6v10h-8Z" fill={w} /><path d="M24.500 50v-9c0-3.500 2.500-6 5.500-6s5.500 2.500 5.500 6v9Z" fill={k} />{dot(30, 28, 3, k)}</>,
  settings: (w, k) => <><g fill={w}>{[0, 45, 90, 135].map((a) => <rect key={a} x="25.500" y="7" width="9" height="46" rx="3.500" transform={`rotate(${a} 30 30)`} />)}{dot(30, 30, 16.500, w)}</g>{dot(30, 30, 7.500, k)}</>,
  serving: (w) => <><path d={heart(30, 20, 1.1)} fill={w} />{round("M11 39h8c5 0 7 3 12 3h6c4 0 4 5.500 0 5.500h-10M37 46l8-5c4-2.500 7.500 2 4 5l-9 6.500c-2 1.500-4 2-7 2H19l-8 .500", w, 4.500)}</>,
  readingPlans: (w, k) => <><path d="M30 17c-5-4-12-5-19-3v32c7-2 14-1 19 3 5-4 12-5 19-3V14c-7-2-14-1-19 3Z" fill={w} /><path d="M30 19v28" stroke={k} strokeWidth="2.500" />{round("M35.500 29l3.500 3.500 6-7", k, 4)}</>,
  discover: (w, k) => <>{dot(30, 30, 21, w)}<path d="M30 16l4 10 10 4-10 4-4 10-4-10-10-4 10-4Z" fill={k} /></>,
  connect: (w) => <><path d="M9 17c0-4 3-7 7-7h17c4 0 7 3 7 7v9c0 4-3 7-7 7H23l-9 7v-8c-3-.500-5-3-5-6Z" fill={w} /><path d="M44 24c4 .500 7 3 7 7v7c0 3-2 5.500-5 6v7l-9-6H27c-2 0-4-1-5-2.500h13c5.500 0 9-4 9-9.500Z" fill={w} opacity=".8" /></>,
  activity: (w) => round("M9 33h9l6-18 11 32 6-14h10", w, 5.500),
  reminder: (w) => <><path d="M30 8c-9 0-14 7-14 16v9l-5 8c-1 2 0 3.500 2.500 3.500h33c2.500 0 3.500-1.500 2.500-3.500l-5-8v-9c0-9-5-16-14-16Z" fill={w} />{box(23, 47.500, 14, 6, 3, w)}</>,
  more: (w) => <>{[18, 34].flatMap((x) => [18, 34].map((y) => <g key={`${x}-${y}`}>{box(x - 6, y - 6, 14, 14, 4.500, w)}</g>))}</>,
};

/** B's drawings on the light tile: `m` the app's colour, `d` a deeper one, `l` a pale one. */
type Layered = (m: string, d: string, l: string) => ReactNode;
const W = "#fff";
const sheet = (x: number, y: number, w: number, h: number, edge: string) => <rect x={x} y={y} width={w} height={h} rx="4" fill={W} stroke={edge} strokeWidth="1.500" />;
const layered: Record<string, Layered> = {
  people: (m, d, l) => <>{person(40, 20, .95, l)}{person(24, 21, 1.15, m)}</>,
  projects: (m, d, l) => <>{box(8, 11, 44, 38, 7, l)}{box(12, 16, 11, 27, 3.500, d)}{box(25, 16, 11, 18, 3.500, m)}{box(38, 16, 10, 23, 3.500, W)}</>,
  tasks: (m, d, l) => <>{box(10, 10, 34, 40, 6, l)}{[19, 29, 39].map((y) => <g key={y}>{box(22, y - 2, 16, 4, 2, W)}{dot(16.500, y, 3, W)}</g>)}{dot(42, 41, 12, m)}{round("M36.500 41l4 4 7-8", W, 4)}</>,
  calendar: (m) => <><path d="M0 19V30C0 13.200 1.200 7.400 4.300 4.300 7.400 1.200 13.200 0 30 0s22.600 1.200 25.700 4.300C58.800 7.400 60 13.200 60 30V19Z" fill={m} />{box(14, 7, 5, 6, 2.500, W)}{box(41, 7, 5, 6, 2.500, W)}<text x="30" y="48" textAnchor="middle" fontSize="28" fontWeight="600" fill="#1c1d22" suppressHydrationWarning>{new Date().getDate()}</text></>,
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
const badge = (k: string, x = 42, y = 41) => <>{dot(x, y, 10.500, k)}{dot(x, y, 8, "#fff")}{round(`M${x} ${y - 4}v8M${x - 4} ${y}h8`, k, 3)}</>;
Object.assign(solid, {
  gift: (w, k) => <>{box(10, 20, 40, 11, 4, w)}{box(13, 33, 34, 18, 5, w)}{box(27, 20, 6, 31, 0, k)}<path d="M30 20c-3-9-13-12-14-5-.700 4 3 5 7 5ZM30 20c3-9 13-12 14-5 .700 4-3 5-7 5Z" fill={w} /></>,
  personAdd: (w, k) => <>{person(25, 19, 1.35, w)}{badge(k)}</>,
  expense: (w, k) => <><path d="M15 12c0-3 2-5 5-5h20c3 0 5 2 5 5v40l-5-4-5 4-5-4-5 4-5-4-5 4Z" fill={w} />{[18, 26, 34].map((y) => <g key={y}>{box(21, y, y === 34 ? 11 : 18, 4, 2, k)}</g>)}</>,
  followUp: (w) => <>{round("M46 36c-2.500 8-10.500 13-19 11-9-2-14.500-11-12.500-20s11-14.500 20-12.500c4 1 7 3 9.500 6", w, 6.500)}<path d="M50 12v17H33Z" fill={w} stroke={w} strokeWidth="2" strokeLinejoin="round" /></>,
  invite: (w, k) => <>{box(8, 14, 40, 30, 7, w)}{round("M12 20l16 12 16-12", k, 4)}{badge(k, 43, 42)}</>,
  qr: (w, k) => <>{[[11, 11], [33, 11], [11, 33]].map(([x, y]) => <g key={`${x}-${y}`}>{box(x, y, 16, 16, 4, w)}{box(x + 5, y + 5, 6, 6, 1.500, k)}</g>)}{box(33, 33, 7, 7, 2, w)}{box(42, 33, 7, 7, 2, w)}{box(33, 42, 7, 7, 2, w)}{box(42, 42, 7, 7, 2, w)}</>,
  upload: (w) => <><path d="M30 8l15 16h-9v15c0 1.500-1 2.500-2.500 2.500h-7c-1.500 0-2.500-1-2.500-2.500V24h-9Z" fill={w} />{round("M12 39v7c0 3 2 5 5 5h26c3 0 5-2 5-5v-7", w, 5)}</>,
  organization: (w, k) => <>{box(13, 9, 24, 42, 4, w)}{box(39, 24, 11, 27, 3, w)}{[16, 25, 34].map((y) => <g key={y}>{box(18, y, 5, 5, 1.500, k)}{box(27, y, 5, 5, 1.500, k)}</g>)}{box(21, 42, 8, 9, 1.500, k)}</>,
  pipeline: (w) => <>{box(8, 12, 44, 10, 5, w)}{box(14, 25, 32, 10, 5, w)}{box(21, 38, 18, 10, 5, w)}</>,
} satisfies Record<string, Solid>);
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
export const appIconId = (id: string | undefined) => { const key = id && (alias[id] ?? id); return key && solid[key] ? key : null; };

/** One app's icon: the same drawing wherever the app is shown, at any size. */
export function AppIconArt({ id, tone, className }: { id: string; tone: PhoneTone; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, ""), key = appIconId(id)!;
  const t = `var(--hv-tile-${tone})`, mix = (part: number, other: string) => `color-mix(in srgb, ${t} ${part}%, ${other})`;
  return <svg aria-hidden="true" data-app-icon={key} viewBox="0 0 60 60" className={cn("shrink-0", className)}>
    <defs>
      <linearGradient id={`${uid}a`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: mix(94, "black") }} /><stop offset="1" style={{ stopColor: mix(72, "black") }} /></linearGradient>
      <linearGradient id={`${uid}b`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#eceef3" /></linearGradient>
    </defs>
    <g data-icon-version="a"><path d={TILE} fill={`url(#${uid}a)`} />{solid[key]("#fff", mix(84, "black"))}</g>
    <g data-icon-version="b"><path d={TILE} fill={`url(#${uid}b)`} stroke="rgba(0,0,0,.08)" strokeWidth="1" />{layered[key](mix(88, "black"), mix(64, "black"), mix(34, "white"))}</g>
  </svg>;
}
