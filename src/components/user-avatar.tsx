/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): components/user-avatar.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
import { UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { memberInitials } from "@/lib/community-members";
import { cn } from "@/lib/utils";

/** Initials in a round avatar, or the person's own photo when they have set one (alt text is empty: the name is always next to it). */
export default function UserAvatar({ name, emoji, image, className }: { name: string; emoji?: string | null; image?: string | null; className?: string }) {
  return <Avatar size="default" className={cn("size-10", className)}>
    {image && <AvatarImage src={image} alt="" />}
    <AvatarFallback aria-hidden="true">{emoji || (name.trim() ? memberInitials(name) : <UserRound className="size-[55%]" />)}</AvatarFallback>
  </Avatar>;
}
