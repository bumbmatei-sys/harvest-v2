import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * The Harvest mark: the plain gold pixel wheat, transparent, no tile (founder decisions of 12 Dec 2026; `docs/design/reference/harvest-logo-concepts/`).
 * Decorative: the product name always sits beside it (a caller that makes it the only name passes `role` and `aria-label`). Size it with a `size-*` class;
 * the file is 512px so it stays sharp at 3x. The installed app icon is the blue tile (`public/icons/`, built by `scripts/build-brand-assets.ts`); this is the
 * in-app mark everywhere else.
 */
export function HarvestLogo({ className, ...props }: Omit<React.ComponentProps<typeof Image>, "src" | "alt" | "width" | "height">) {
  return <Image src="/brand/harvest-wheat.png" width={96} height={96} alt="" aria-hidden={props.role ? undefined : true} {...props} className={cn("size-6 shrink-0 object-contain", className)} />;
}
