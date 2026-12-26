import { UserRound } from "lucide-react";
import { memberInitials } from "@/lib/community-members";

/** The letters in a member's circle; someone who has not written their name gets the neutral person, never a question mark. */
export function MemberInitials({ name }: { name: string }) {
  return name.trim() ? <>{memberInitials(name)}</> : <UserRound aria-hidden="true" className="size-1/2" />;
}
