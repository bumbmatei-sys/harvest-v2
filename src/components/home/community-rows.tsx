import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ProfileAvatar } from "@/components/phone-nav/phone-header";

/**
 * "My communities" on the personal phone Home, as the navigation reference draws it: one row per joined community with the shared gradient avatar, its name and a chevron.
 * Each row opens the community's forum. (The reference's "N members" line needs a member count a member cannot read under row-level security; it is not drawn until a safe count exists.)
 */
export function CommunityRows({ communities, join }: { communities: readonly { id: string; name: string; href: string }[]; /** The last row: join another community. */ join?: { href: string; label: string } }) {
  return <ul data-home-communities="" className="divide-y-0">
    {communities.map((community) => <li key={community.id}>
      <Link href={community.href} prefetch={false} className="flex min-h-14 items-center gap-3 rounded-[12px] py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <ProfileAvatar name={community.name} size="row" />
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{community.name}</span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-count)]" />
      </Link>
    </li>)}
    {join && <li><Link href={join.href} prefetch={false} data-home-join="" className="flex min-h-14 items-center rounded-[12px] py-2 text-sm font-medium text-[var(--hv-accent-text)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{join.label}</Link></li>}
  </ul>;
}
