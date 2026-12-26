import { cn } from "@/lib/utils";

/** A ring that fills clockwise from the top. `share` is 0 to 1; the words beside or inside it say the number, so the ring itself is decoration. */
export function ProgressRing({ share, size, width = 3, toneClass = "stroke-primary", className }: { share: number; size: number; width?: number; toneClass?: string; className?: string }) {
  const radius = size / 2 - width, circumference = 2 * Math.PI * radius, centre = size / 2;
  return <svg aria-hidden="true" viewBox={`0 0 ${size} ${size}`} className={cn("size-full -rotate-90", className)}>
    <circle cx={centre} cy={centre} r={radius} fill="none" strokeWidth={width} className="stroke-border" />
    {share > 0 && <circle cx={centre} cy={centre} r={radius} fill="none" strokeWidth={width} strokeLinecap="round" className={cn("transition-[stroke-dashoffset] duration-200", toneClass)}
      strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(1, share))} />}
  </svg>;
}
