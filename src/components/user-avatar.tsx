/** Layout and behaviour modelled on bumbmatei-sys/chat-app (Shadcn UI Kit, premium, founder-supplied 19 Nov 2026): components/user-avatar.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. */
import { UserRound } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarTone } from "@/lib/avatar-tone";
import { memberInitials } from "@/lib/community-members";
import { cn } from "@/lib/utils";

/** Initials in a round avatar, or the person's own photo when they have set one (alt text is empty: the name is always next to it). */
/** `colored`: the initials on one of four tile colours, the same one for a name every time (where a plain circle would vanish on a white card). */
// The tile hues, deepened so the white initials keep 4.5:1 on every theme.
const tones = ["bg-[color-mix(in_srgb,var(--hv-tile-blue)_76%,black)]", "bg-[color-mix(in_srgb,var(--hv-tile-violet)_76%,black)]", "bg-[color-mix(in_srgb,var(--hv-tile-orange)_76%,black)]", "bg-[color-mix(in_srgb,var(--hv-tile-green)_76%,black)]"];
export default function UserAvatar({ name, emoji, image, className, colored = false }: { name: string; emoji?: string | null; image?: string | null; className?: string; colored?: boolean }) {
  return <Avatar size="default" className={cn("size-10", className)}>
    {image && <AvatarImage src={image} alt="" />}
    <AvatarFallback aria-hidden="true" className={colored ? cn("font-semibold text-[var(--hv-tile-fg)]", tones[avatarTone(name) - 1]) : undefined}>{emoji || (name.trim() ? memberInitials(name) : <UserRound className="size-[55%]" />)}</AvatarFallback>
  </Avatar>;
}
