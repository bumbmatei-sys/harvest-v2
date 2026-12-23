/** Derived from Shadcn UI Kit item sheet6 (free), registry retrieved 2026-12-11, approved 2026-12-01 (Harvest Mobile M22, reused 2026-12-11). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export type StoreTool = { id: string; label: string; icon: LucideIcon; href: string; tone: 0 | 1 | 2 | 3; external?: boolean };
/** The create menu's tints (create-menu.tsx), in the prototype's order: sage, blue, violet, sand. */
const toneClass = { 0: "text-accent-sage", 1: "text-accent-blue", 2: "text-accent-violet", 3: "text-accent-sand" } as const;

/**
 * The seller's Tools (Eden 27 and 33): the kit's grid of outline tile buttons, three square tiles to a row, the name at the top and a tinted icon
 * at the bottom (on desktop one compact row of tiles that fills the width, icon first). Each tile opens an existing screen; the public store page opens in a new tab.
 */
export function StoreTools({ title, tools }: { title: string; tools: readonly StoreTool[] }) {
  return (
    <section className="space-y-3" aria-labelledby="store-tools" data-store-tools="">
      <h2 id="store-tools" className="text-lg font-semibold tracking-tight">{title}</h2>
      <ul className="grid grid-cols-3 gap-3 lg:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))]">
        {tools.map(({ id, label, icon: Icon, href, tone, external }) => (
          <li key={id} className="min-w-0">
            <Button asChild variant="outline" className="bg-card shadow-soft h-auto aspect-square w-full flex-col items-start justify-between gap-2 rounded-2xl p-3 text-start whitespace-normal lg:aspect-auto lg:min-h-14 lg:flex-row lg:items-center lg:justify-start lg:gap-3">
              <Link href={href} prefetch={false} data-store-tool={id} {...(external ? { target: "_blank", rel: "noopener" } : {})}>
                <span className="text-[13px] leading-snug font-medium break-words sm:text-sm">{label}</span>
                <Icon aria-hidden="true" className={`size-5 lg:order-first ${toneClass[tone]}`} />
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
