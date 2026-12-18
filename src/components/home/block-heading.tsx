import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * A Home block heading from the prototype (`.hv-section`): muted 12px text with an optional "See all" link; no kit item. The link keeps a 44px tap
 * area. Shared by the ministry Home and the personal Home.
 */
export function BlockHeading({ id, title, href, seeAll, badge, plain }: { id: string; title: string; href?: string; seeAll: string; /** A count shown as a pill beside the link (Needs attention). */ badge?: number; /** The link as plain text with no arrow (the reference's "+ Add"). */ plain?: boolean }) {
  return <div className="mb-2.5 flex min-h-6 items-center justify-between gap-2">
    <h2 id={id} className="text-muted-foreground text-xs font-normal">{title}</h2>
    {href && <Link href={href} aria-describedby={id} className="text-muted-foreground hover:text-foreground relative inline-flex min-h-8 items-center gap-[5px] rounded-md text-xs whitespace-nowrap outline-none after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50">
      {seeAll}{!plain && <ArrowRight aria-hidden="true" className="size-3.5" />}
    </Link>}
    {badge !== undefined && badge > 0 && <span data-home-badge className="bg-[var(--hv-blue)] text-primary-foreground inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold">{badge}</span>}
  </div>;
}
