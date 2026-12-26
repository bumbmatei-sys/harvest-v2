/** Up to two initials for an avatar fallback; never user-facing copy. */
import { initials as nameInitials } from "@/lib/initials";
export function initials(name: string) {
  return nameInitials(name);
}
