/** Derived from Shadcn UI Kit item avatar5 (free), registry retrieved 2026-12-04, approved 2026-12-03 (Harvest Mobile M3). Kit code; local changes: docs/ui-sources.md. */
import Link from "next/link";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { sectionAccent, sectionAccentClasses } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((part) => part[0]).join("").slice(0, 2).toLocaleUpperCase();

/**
 * "Your communities" on the phone Home: one rounded-square avatar tile per community with its name under it, in the section accent cycle
 * (prototype `.hv-community-shortcut`: 56px tile, 18px corners, 11px label, 8px apart). Each tile opens the community. A community with a
 * picture (0188) shows it in the tile; the kit's fallback keeps the initials while it loads, or when there is none.
 */
export function CommunityShortcuts({ tenantId, communities }: { tenantId: string; communities: readonly { id: string; name: string; picture: string | null }[] }) {
  return <ul data-home-communities className="-mx-1 flex gap-[18px] overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
    {communities.map((community, index) => {
      const tone = sectionAccentClasses[sectionAccent(index)];
      return <li key={community.id} className="shrink-0">
        <Link href={`/workspaces/${tenantId}/communities/${community.id}/edit`} className="flex w-[79px] flex-col items-center gap-2 rounded-2xl text-center text-[11px] text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <Avatar aria-hidden="true" className="size-14 rounded-[18px] border">
            {community.picture && <AvatarImage src={community.picture} alt="" className="object-cover" data-community-picture />}
            <AvatarFallback className={cn("rounded-[18px] text-base font-semibold", tone.soft, tone.icon)}>{initials(community.name)}</AvatarFallback>
          </Avatar>
          <span className="line-clamp-2 w-full break-words">{community.name}</span>
        </Link>
      </li>;
    })}
  </ul>;
}
