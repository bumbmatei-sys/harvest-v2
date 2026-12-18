import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A Home block heading from the prototype (`.hv-section`): muted 12px text with an optional "See all" link; no kit item. The link keeps a 44px tap
 * area. Shared by the ministry Home and the personal Home.
 */
export function BlockHeading({ id, title, href, seeAll, badge, plain, hideLinkOnPhone }: { id: string; /** The unified phone shows the count badge instead of the link (Needs attention). */ hideLinkOnPhone?: boolean; title: string; href?: string; seeAll: string; /** A count shown as a pill beside the link (Needs attention). */ badge?: number; /** The link as plain text with no arrow (the reference's "+ Add"). */ plain?: boolean }) {
  return <div className="mb-2.5 flex min-h-6 items-center justify-between gap-2 [[data-unified-phone]_&]:max-lg:mx-px [[data-unified-phone]_&]:max-lg:mb-[9px] [[data-unified-phone]_&]:max-lg:min-h-[29px]">
    <h2 id={id} className="text-muted-foreground text-xs font-normal [[data-unified-phone]_&]:max-lg:text-foreground [[data-unified-phone]_&]:max-lg:text-base [[data-unified-phone]_&]:max-lg:font-bold [[data-unified-phone]_&]:max-lg:tracking-[-0.4px]">{title}</h2>
    {href && <Link href={href} aria-describedby={id} className={cn(hideLinkOnPhone && "max-lg:hidden", "text-muted-foreground hover:text-foreground [[data-unified-phone]_&]:max-lg:text-[var(--hv-link)] [[data-unified-phone]_&]:max-lg:hover:text-[var(--hv-link)] [[data-unified-phone]_&]:max-lg:text-[13px] [[data-unified-phone]_&]:max-lg:font-semibold [[data-unified-phone]_&_svg]:max-lg:hidden relative inline-flex min-h-8 items-center gap-[5px] rounded-md text-xs whitespace-nowrap outline-none after:absolute after:-inset-x-2 after:-inset-y-1.5 after:content-[''] focus-visible:ring-[3px] focus-visible:ring-ring/50")}>
      {seeAll}{!plain && <ArrowRight aria-hidden="true" className="size-3.5" />}
    </Link>}
    {badge !== undefined && badge > 0 && <span data-home-badge className="bg-[var(--hv-avatar)] text-foreground inline-flex min-w-5 items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-medium">{badge}</span>}
  </div>;
}
