import { initialsTones } from "@/components/initials-circle";
import type { FollowUpCaseState } from "@/lib/follow-up-cases";

const soft = "bg-muted text-foreground", blue = initialsTones.blue, green = initialsTones.green;

/** The list's word for where a case is, and its quiet colour. */
export function stateBadge(state: FollowUpCaseState) {
  if (state === "requested" || state === "awaiting_assignment") return { label: "needsSomeone" as const, className: blue };
  if (state === "attempted" || state === "no_response") return { label: "noAnswer" as const, className: soft };
  if (state === "connected") return { label: "connected" as const, className: green };
  if (state === "closed") return { label: "closed" as const, className: soft };
  return { label: state === "assigned" ? "assigned" as const : "withdrawn" as const, className: soft };
}
