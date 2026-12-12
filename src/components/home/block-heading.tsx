import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * A Home block heading from the prototype (`.hv-section`): muted 12px text with an optional "See all" link; no kit item. The link keeps a 44px tap
 * area. Shared by the ministry Home and the personal Home.
 */
export function BlockHeading({ id, title, href, seeAll }: { id: string; title: string; href?: string; seeAll: string }) {
  return <div className="mb-2.5 flex min-h-6 items-center justify-between gap-2">
    <h2 id={id} className="text-muted-foreground text-xs font-normal">{title}</h2>
    {href && <Link href={href} aria-describedby={id} className="text-muted-foreground hover:text-foreground relative inline-flex min-h-8 items-center gap-[5px] rounded-md text-xs whitespace-nowrap outline-none after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {seeAll}<ArrowRight aria-hidden="true" className="size-3.5" />
    </Link>}
  </div>;
}
