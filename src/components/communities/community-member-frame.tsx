import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Archive, ShieldAlert } from "lucide-react";
import { getDb } from "@/db/client";
import { forumContext } from "@/server/community-forum";
import { readPointsSummary } from "@/server/community-points";
import { unreadCount } from "@/server/community-notifications";
import { moderationCount } from "@/server/community-moderation";
import { communityChatEnabled } from "@/server/community-chat";
import { eventsEnabled } from "@/server/events";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { harvestPaused } from "@/server/community-takedown";
import { communityLiveEnabled, listLiveEvents } from "@/server/community-live";
import { memberLiveStates } from "@/lib/community-live-view";
import { CommunityShell, type CommunityEmbed } from "@/components/communities/community-shell";
import { communityShareLink } from "@/lib/site-address";
import { communityPhoneCached } from "@/server/community-phone-cache";
import { hostedCommunity } from "@/server/community-joining";
import { PublicFrame } from "@/components/connect/public-frame";
import { pageSession } from "@/server/page-session";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

/**
 * C09: the member area's frame, shared by the community's own address (its layout) and the ministry app (`embed`, founder 6 Dec 2026). Only active
 * members with a valid grant (or a host role) reach it; everyone else goes to the community's public page, which answers exactly as it does for anyone
 * (no hint that member content exists). Inside the ministry app that page is the one under the ministry's address.
 */
export async function CommunityMemberFrame({ user, slug, embed, children }: { user: string; slug: string; embed?: CommunityEmbed; children: React.ReactNode }) {
  const ctx = await forumContext(getDb(), user, slug);
  if (!ctx) {
    // 0184: a member of a community Harvest paused sees a notice (owners and admins also see the reason); everyone else gets the public page as before.
    const paused = await harvestPaused(getDb(), user, slug);
    if (!paused) redirect(embed ? embed.base : `/communities/${encodeURIComponent(slug)}`);
    const t = await getTranslations("CommunityTakedown.paused");
    const notice = <Alert data-harvest-paused><ShieldAlert aria-hidden="true" /><AlertTitle><h1>{t("title")}</h1></AlertTitle>
      <AlertDescription><p>{t("body", { name: paused.name })}</p>{paused.manager && paused.reason && <p>{t("reason", { reason: paused.reason })}</p>}</AlertDescription></Alert>;
    return embed ? notice : <PublicFrame personal notice={false}>{notice}</PublicFrame>;
  }
  const moderation = ctx.canModerate ? await moderationCount(getDb(), user, ctx.slug) : null;
  const unread = await unreadCount(getDb(), user, ctx.slug);
  // C19: members see the Points tab while the community has points on (the summary answers "not found" otherwise); hosts always see it.
  const points = ["owner", "admin", "moderator"].includes(ctx.role) || await readPointsSummary(getDb(), user, ctx.tenantId, ctx.id).then(() => true, () => false);
  // Community Live: the Live tab shows while a stream is in the member window (24 hours before until 7 days after) or a replay is up; never in production.
  const live = communityLiveEnabled() && (await listLiveEvents(getDb(), user, ctx.slug)).some((event) => memberLiveStates.includes(event.state));
  const phone = await communityPhoneCached(getDb(), user, ctx.slug), canSetUp = Boolean(await hostedCommunity(getDb(), user, ctx.slug));
  // The ministry app's view has no account button of its own.
  const account = { name: embed ? "" : (await pageSession("personal")).user.name, unified: unifiedNavEnabled() };
  return <CommunityShell notes={freeCatalogEnabled()} phone={phone} canManage={["owner", "admin"].includes(ctx.role)} canSetUp={canSetUp} live={live} slug={ctx.slug} name={ctx.name} chat={communityChatEnabled() && ctx.chatEnabled} events={eventsEnabled()} shelf={freeCatalogEnabled()} points={points} moderation={moderation}
    notifications={{ unread, prefs: ctx.prefs }} account={account} embed={embed} link={ctx.archived ? undefined : communityShareLink(ctx.slug)} canLeave={ctx.role !== "owner"} invite={!ctx.archived && ctx.memberInvites}>
    {ctx.archived && <Alert className="mx-4 mt-3 mb-1 w-auto lg:mx-6 lg:mt-4" data-community-archived=""><Archive aria-hidden="true" /><AlertDescription>{(await getTranslations("CommunityArchive"))("memberNotice")}</AlertDescription></Alert>}
    {children}</CommunityShell>;
}
