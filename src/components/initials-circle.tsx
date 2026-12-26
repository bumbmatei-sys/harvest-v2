/** Harvest-owned: a person's initials on one of the four drawn colour pairs (#972), the same one for a name every time. Built on the shared avatar; no kit code. */
import { UserRound } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { nameInitials, seriesIndex } from "@/lib/personal-home";
import { cn } from "@/lib/utils";

/** Fill and text of the four pairs (tokens in theme-registry.ts), for chips and icon circles that match the initials. */
export const initialsTones = {
  blue: "bg-[var(--initials-blue-bg)] text-[var(--initials-blue)]",
  green: "bg-[var(--initials-green-bg)] text-[var(--initials-green)]",
  orange: "bg-[var(--initials-orange-bg)] text-[var(--initials-orange)]",
  violet: "bg-[var(--initials-violet-bg)] text-[var(--initials-violet)]",
} as const;
const series = [initialsTones.blue, initialsTones.green, initialsTones.orange, initialsTones.violet];

export function InitialsCircle({ name, className, children }: { name: string; className?: string; /** Drawn instead of the initials. */ children?: React.ReactNode }) {
  return <Avatar aria-hidden="true" className={cn("size-10", className)}><AvatarFallback className={cn("text-sm font-semibold", series[seriesIndex(name)])}>{children ?? (name.trim() ? nameInitials(name) : <UserRound className="size-1/2" />)}</AvatarFallback></Avatar>;
}
