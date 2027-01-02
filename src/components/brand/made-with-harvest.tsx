import { HarvestLogo } from "@/components/brand/harvest-logo";
import { cn } from "@/lib/utils";

/** The wheat inside the words, right before "Harvest": pass to `t.rich` for the message's `<wheat></wheat>` place. */
export const wheat = () => <HarvestLogo className="size-4" loading="eager" />;

/** The "Made with Harvest" line of a public page, with the wheat beside the name (founder, 2 Jan). The words come from the page's own messages. */
export function MadeWithHarvest({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1.5", className)} data-made-with-harvest="">{children}</span>;
}
