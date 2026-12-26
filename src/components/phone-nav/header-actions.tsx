/** Harvest-owned composition of shadcn `ButtonGroup`, no kit code of its own (founder, 22 Dec 2026: header buttons joined as in the Claude app). Styling: `.phone-actions` in globals.css. */
import { ButtonGroup } from "@/components/ui/button-group";
import { cn } from "@/lib/utils";

/**
 * The action buttons of a phone header that stand together: one group of filled segments 2px apart, the outer ends fully round and the inner corners slightly round,
 * no border. Each direct child is one segment of at least 44px; a lone child is a circle.
 */
export function PhoneHeaderActions({ className, ...props }: React.ComponentProps<typeof ButtonGroup>) {
  return <ButtonGroup className={cn("phone-actions", className)} {...props} />;
}
