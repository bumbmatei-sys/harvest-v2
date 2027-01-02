import { HarvestLogo } from "@/components/brand/harvest-logo";
import { cn } from "@/lib/utils";

/** The "Made with Harvest" line of a public page, with the wheat beside it (founder's wish). The words come from the page's own messages. */
export function MadeWithHarvest({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1.5", className)} data-made-with-harvest=""><HarvestLogo className="size-4" loading="eager" />{children}</span>;
}
