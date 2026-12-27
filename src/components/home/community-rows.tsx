import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ProfileAvatar } from "@/components/phone-nav/phone-header";

/**
 * "My communities" on the personal phone Home, as the navigation reference draws it: one row per joined community with the shared gradient avatar, its name and a chevron.
 * Each row opens the community's forum. The "N new" badge is that community's unread notices (the same source as the bell). The reference's "N members" line waits for a safe member count (a member cannot read others' memberships under row-level security).
 */
export function CommunityRows({ communities, join }: { communities: readonly { id: string; name: string; href: string; /** Unread notices: the "N new" badge. */ unread?: number }[]; /** The last row: join another community. */ join?: { href: string; label: string } }) {
  const t = useTranslations("PersonalHome");
  return <ul data-home-communities="" className="divide-y-0">
    {communities.map((community) => <li key={community.id}>
      <Link href={community.href} prefetch={false} className="flex min-h-14 items-center gap-3 rounded-[12px] py-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        <ProfileAvatar name={community.name} size="row" image={null} />
        <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{community.name}</span>
        {(community.unread ?? 0) > 0 && <Badge data-community-new="" variant="secondary" className="shrink-0 rounded-[7px] bg-[color-mix(in_srgb,var(--hv-accent-text)_13%,transparent)] px-2 py-1 text-xs font-medium text-[var(--hv-accent-text)]">{t("communityNew", { count: community.unread ?? 0 })}</Badge>}
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-[var(--hv-count)]" />
      </Link>
    </li>)}
    {join && <li><Link href={join.href} prefetch={false} data-home-join="" className="flex min-h-14 items-center rounded-[12px] py-2 text-sm font-medium text-[var(--hv-accent-text)] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{join.label}</Link></li>}
  </ul>;
}
