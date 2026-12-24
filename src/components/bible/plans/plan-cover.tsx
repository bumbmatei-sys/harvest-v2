/** A plan's cover: the ministry's picture, or one Harvest draws from the title in the palette's illustration colours (the art family of CatalogTypeArt). */
/* eslint-disable @next/next/no-img-element -- the cover address redirects to a short-lived signed one; not optimisable */
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export const planCoverSrc = (id: string, cover: string) => `/api/reading-plans/${id}/cover?v=${cover}`;

/** The same plan always gets the same colour family (one of the palette's five). */
const slot = (id: string) => [...id].reduce((sum, letter) => (sum + letter.charCodeAt(0)) % 997, 0) % 5 + 1;

export function PlanCover({ id, title, cover, className, src }: { id: string; title: string; cover: string | null; className?: string; src?: string }) {
  const address = src ?? (cover ? planCoverSrc(id, cover) : null);
  if (address) return <img src={address} alt="" loading="lazy" decoding="async" data-plan-cover="picture" className={cn("size-full object-cover", className)} />;
  const n = slot(id);
  const style = { "--from": `var(--art-${n}-from)`, "--to": `var(--art-${n}-to)`, "--glow": `var(--art-${n}-glow)`, "--ink": `var(--art-${n}-ink)`,
    backgroundImage: "radial-gradient(120% 140% at 92% -10%, color-mix(in oklab, var(--glow) 46%, transparent), transparent 58%), radial-gradient(90% 120% at -5% 110%, color-mix(in oklab, var(--to) 80%, transparent), transparent 60%), linear-gradient(135deg, var(--from), var(--to))" } as CSSProperties;
  // Decorative: every place that shows a cover names the plan in text beside it.
  return <span aria-hidden="true" data-plan-cover="drawn" className={cn("@container relative isolate flex size-full items-center justify-center overflow-hidden text-center", className)} style={style}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax slice" className="absolute inset-0 -z-10 size-full" focusable="false">
      <circle cx="88" cy="92" r="30" style={{ fill: "var(--ink)", fillOpacity: 0.07 }} />
      <path d="M0 74 C 25 62, 55 88, 100 66 L100 100 L0 100 Z" style={{ fill: "var(--ink)", fillOpacity: 0.09 }} />
      <path d="M0 82 C 30 74, 62 92, 100 78 M0 90 C 32 82, 66 100, 100 88" style={{ fill: "none", stroke: "var(--ink)", strokeOpacity: 0.16, strokeWidth: 0.6 }} />
    </svg>
    {/* The title only where the box is big enough to read it. */}
    <span className="hidden max-w-[86%] font-serif text-[11cqw] leading-[1.15] font-semibold text-balance break-words text-[var(--ink)] @[6.5rem]:line-clamp-4">{title}</span>
  </span>;
}
