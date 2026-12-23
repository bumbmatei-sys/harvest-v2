/** Harvest-owned composition, no kit code: ListingOwnedCard (product-cards8) with two outline Buttons and Badges (badge1) under it, and the shared EmptyState (empty-state15) with the illustration system. Notes: docs/ui-sources.md. */
"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { MessageCircle, MessagesSquare, UsersRound } from "lucide-react";
import { usePhoneList } from "@/hooks/use-phone-list";
import { EmptyState } from "@/components/empty-state";
import { ListingOwnedCard } from "@/components/discover/listing-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type JoinedCommunity = { slug: string; name: string; role: string; chat: { unread: number; messages: number } | null };

/**
 * One joined community on phones (Harvest Mobile M13, Eden 26 card as on Your access): the cover card opens the community, and when its chat is on,
 * Chat and Messages open straight into the chat and private messages with their unread counts (the existing chat state read).
 */
export function JoinedCommunityCard({ community }: { community: JoinedCommunity }) {
  const t = useTranslations("MyCommunities.phone"), roles = useTranslations("CommunityEditor.roles");
  const base = `/communities/${encodeURIComponent(community.slug)}`, count = (value: number) => value > 99 ? "99+" : String(value);
  return <ListingOwnedCard item={{ type: "community", name: community.name, category: null }} href={`${base}/forum`} line={roles(community.role as "owner")}>
    {community.chat && <div className="relative z-10 mt-3 grid grid-cols-2 gap-2" data-joined-chat="">
      <Button asChild variant="outline" className="min-h-11 rounded-full">
        <Link href={`${base}/chat`} prefetch={false} aria-label={community.chat.unread ? t("chatUnread", { count: community.chat.unread }) : undefined}>
          <MessagesSquare aria-hidden="true" />{t("chat")}
          {community.chat.unread > 0 && <Badge aria-hidden="true" className="min-w-5 justify-center rounded-full tabular-nums">{count(community.chat.unread)}</Badge>}
        </Link>
      </Button>
      <Button asChild variant="outline" className="min-h-11 rounded-full">
        <Link href={`${base}/messages`} prefetch={false} aria-label={community.chat.messages ? t("messagesUnread", { count: community.chat.messages }) : undefined}>
          <MessageCircle aria-hidden="true" />{t("messages")}
          {community.chat.messages > 0 && <Badge aria-hidden="true" className="min-w-5 justify-center rounded-full tabular-nums">{count(community.chat.messages)}</Badge>}
        </Link>
      </Button>
    </div>}
  </ListingOwnedCard>;
}

/** The phone list's one empty or no-match state, rendered only where the phone list shows (desktop keeps each section's own line). */
export function MyCommunitiesPhoneEmpty({ searched }: { searched: boolean }) {
  const t = useTranslations("MyCommunities.phone");
  if (!usePhoneList()) return null;
  return <EmptyState {...(searched ? { icon: UsersRound, size: "compact" as const } : { illustration: "emptyCommunity" as const })} title={t(searched ? "noMatch" : "empty")} headingLevel={2}
    action={<Button asChild className="min-h-11"><Link href="/discover?type=community" prefetch={false}>{t("explore")}</Link></Button>} />;
}
