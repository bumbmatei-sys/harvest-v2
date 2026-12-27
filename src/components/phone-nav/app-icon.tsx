"use client";
import { useId } from "react";
import { cn } from "@/lib/utils";
import { iconArt } from "./app-icon-art";
import { TILE_PATH } from "./tile-shape";

/** The ministry app menu's icons; an app with no drawing keeps the plain tile. */
export const hasAppIcon = (id: string) => id === "calendar" || Object.hasOwn(iconArt, id);

const stops = (token: string) => <><stop offset=".1" style={{ stopColor: `var(--hv-icon-${token}-from)` }} /><stop offset=".9" style={{ stopColor: `var(--hv-icon-${token}-to)` }} /></>;

/** The tile every icon stands on: a calm flat gradient and a hairline rim, dark in dark mode and white in light. */
function TileBase({ uid }: { uid: string }) {
  return <>
    <linearGradient id={`${uid}tile`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: "var(--hv-icon-tile-top)" }} /><stop offset="1" style={{ stopColor: "var(--hv-icon-tile-bottom)" }} /></linearGradient>
    <path d={TILE_PATH} fill={`url(#${uid}tile)`} />
    <path d={TILE_PATH} fill="none" stroke="var(--hv-icon-rim)" transform="translate(.5 .5) scale(.983)" />
  </>;
}

/** One app's icon at any size. Every use has its own gradient and clip ids. */
export function AppIconArt({ id, className }: { id: string; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const art = iconArt[id], today = new Date();
  return <svg aria-hidden="true" data-app-icon={id} viewBox="0 0 60 60" className={cn("shrink-0", className)}>
    <TileBase uid={uid} />
    {art ? <>
      <defs>{art.grads.map(([local, token, height]) => height
        ? <linearGradient key={local} id={`${uid}${local}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={height}>{stops(token)}</linearGradient>
        : <linearGradient key={local} id={`${uid}${local}`} x2="0" y2="1">{stops(token)}</linearGradient>)}</defs>
      {art.body(uid)}
    </> : <>
      {/* The calendar shows the real day, which the server and the phone may not agree on. */}
      <text x="30" y="17.5" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--hv-icon-mark)" suppressHydrationWarning>{today.toLocaleDateString("en", { weekday: "short" }).toUpperCase()}</text>
      <text x="30" y="49" textAnchor="middle" fontSize="34" fontWeight="400" letterSpacing="-1" fill="var(--hv-icon-ink)" suppressHydrationWarning>{today.getDate()}</text>
    </>}
  </svg>;
}
