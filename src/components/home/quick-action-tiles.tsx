/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-01, approved 2026-12-01 (Harvest Mobile M1), through the + menu's tiles in create-menu.tsx (button-group15 outline button); re-approved for M10 and M19 on 2026-12-11. Local changes: docs/ui-sources.md. */
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";

export type QuickActionTile = { id: string; label: string; icon: LucideIcon; href: string };

/**
 * A Home's row of square action tiles (Eden 31): the + menu's outline tiles squared, four to a row, icon in the section accent cycle over a short
 * label. The personal Home shows a fixed set; the ministry Home shows the person's own choice (M19). `pill` (the free app's Home, FA-8; prototype
 * "Your space") draws the same outline buttons as 44px pills, two to a row, the icon before the label.
 */
export function QuickActionTiles({ tiles, labelledBy, testId, shape = "tile" }: { tiles: readonly QuickActionTile[]; labelledBy: string; testId?: string; shape?: "tile" | "pill" | "card" }) {
  const pill = shape === "pill";
  if (shape === "card") return <ul aria-labelledby={labelledBy} className="grid grid-cols-2 gap-2.5" data-testid={testId} data-shape={shape}>
    {tiles.map(({ id, label, icon: Icon, href }, index) => { const accent = sectionAccentClasses[sectionAccent(index)];
      return <li key={id} className="min-w-0"><Link href={href} prefetch={false} data-quick-action={id} className="bg-card flex min-h-11 items-center gap-[11px] rounded-[17px] border p-[13px] text-sm font-[550] shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span aria-hidden="true" className={`grid size-9 shrink-0 place-items-center rounded-xl ${accent.soft ?? ""}`}><Icon className={`size-[18px] ${accent.icon}`} /></span><span className="min-w-0 truncate">{label}</span></Link></li>; })}
  </ul>;
  return <ul aria-labelledby={labelledBy} className={pill ? "grid grid-cols-2 gap-2.5" : "grid grid-cols-4 gap-2"} data-testid={testId} data-shape={shape}>
    {tiles.map(({ id, label, icon: Icon, href }, index) => <li key={id} className="min-w-0">
      <Button asChild variant="outline" className={pill ? "h-11 w-full min-w-0 justify-start gap-2.5 rounded-full bg-card px-4 text-sm font-normal has-[>svg]:px-4"
        : "aspect-square h-auto min-h-11 w-full min-w-0 flex-col gap-1.5 whitespace-normal rounded-2xl bg-card px-1 py-2 text-xs font-normal"}>
        <Link href={href} prefetch={false} data-quick-action={id}>
          <Icon aria-hidden="true" className={`size-5 shrink-0 ${sectionAccentClasses[sectionAccent(index)].icon}`} />
          <span className="max-w-full truncate">{label}</span>
        </Link>
      </Button>
    </li>)}
  </ul>;
}
