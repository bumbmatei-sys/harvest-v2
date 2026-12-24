/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): components/user-avatar.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
import { UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarTone } from "@/lib/avatar-tone";
import { memberInitials } from "@/lib/community-members";
import { cn } from "@/lib/utils";

/** Initials in a round avatar, or the person's own photo when they have set one (alt text is empty: the name is always next to it). */
/** `colored`: the initials on one of four tile colours, the same one for a name every time (where a plain circle would vanish on a white card). */
const tones = ["bg-[var(--hv-tile-blue)]", "bg-[var(--hv-tile-violet)]", "bg-[var(--hv-tile-orange)]", "bg-[var(--hv-tile-green)]"];
export default function UserAvatar({ name, emoji, image, className, colored = false }: { name: string; emoji?: string | null; image?: string | null; className?: string; colored?: boolean }) {
  return <Avatar size="default" className={cn("size-10", className)}>
    {image && <AvatarImage src={image} alt="" />}
    <AvatarFallback aria-hidden="true" className={colored ? cn("font-semibold text-[var(--hv-tile-fg)]", tones[avatarTone(name) - 1]) : undefined}>{emoji || (name.trim() ? memberInitials(name) : <UserRound className="size-[55%]" />)}</AvatarFallback>
  </Avatar>;
}
