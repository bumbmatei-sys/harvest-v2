/** Derived from Shadcn UI Kit item avatar5 (free), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import { Plus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toLocaleUpperCase();

/**
 * "Your communities" on the phone Home: one rounded-square avatar tile per community with its name under it, in the section accent cycle
 * (prototype `.hv-community-shortcut`: 56px tile, 18px corners, 8px apart; the label is 12px, the Phase 0 minimum, not the prototype's 11px). Each tile opens the community. A community with a
 * picture (0188) shows it in the tile; the kit's fallback keeps the initials while it loads, or when there is none. A community with its own `href` opens
 * there (the personal Home opens the member's community page); otherwise the tile opens the ministry's community editor.
 */
export function CommunityShortcuts({ tenantId, communities, join }: { tenantId?: string; communities: readonly { id: string; name: string; picture: string | null; href?: string }[];
  /** A last tile that opens `href` (the personal Home's Join tile, which opens community Discover). */ join?: { href: string; label: string } }) {
  return <ul data-home-communities className="-mx-1 flex gap-[18px] overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {communities.map((community, index) => {
      const tone = sectionAccentClasses[sectionAccent(index)];
      return <li key={community.id} className="shrink-0">
        <Link href={community.href ?? `/workspaces/${tenantId}/communities/${community.id}/edit`} className="flex w-[79px] flex-col items-center gap-2 [[data-personal-home]_&]:gap-[5px] rounded-2xl text-center text-xs text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Avatar aria-hidden="true" className="size-14 rounded-[18px] border">
            {community.picture && <AvatarImage src={community.picture} alt="" className="object-cover" data-community-picture />}
            <AvatarFallback className={cn("rounded-[18px] text-base font-semibold", tone.soft, tone.icon)}>{initials(community.name)}</AvatarFallback>
          </Avatar>
          <span className="line-clamp-2 w-full break-words">{community.name}</span>
        </Link>
      </li>;
    })}
    {join && <li className="shrink-0">
      <Link href={join.href} prefetch={false} data-home-join="" className="flex w-[79px] flex-col items-center gap-2 [[data-personal-home]_&]:gap-[5px] rounded-2xl text-center text-xs text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-[18px] border border-dashed text-muted-foreground"><Plus className="size-5" /></span>
        <span className="line-clamp-2 w-full break-words">{join.label}</span>
      </Link>
    </li>}
  </ul>;
}
