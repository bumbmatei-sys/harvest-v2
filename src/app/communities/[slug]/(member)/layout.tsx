import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { communitiesEnabled } from "@/server/communities-mode";
import { forumContext } from "@/server/community-forum";
import { readPointsSummary } from "@/server/community-points";
import { unreadCount } from "@/server/community-notifications";
import { moderationCount } from "@/server/community-moderation";
import { pageSession } from "@/server/page-session";
import { communityChatEnabled } from "@/server/community-chat";
import { eventsEnabled } from "@/server/events";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { CommunityShell } from "@/components/communities/community-shell";
import { getTranslations } from "next-intl/server";
import { ShieldAlert } from "lucide-react";
import { harvestPaused } from "@/server/community-takedown";
import { PublicFrame } from "@/components/connect/public-frame";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

// C09: the member area. Only active members with a valid grant (or a host role) reach it; everyone else gets the
// public page, which answers exactly as it does for anyone (no hint that member content exists).
export default async function MemberLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params;
  const ctx = await forumContext(getDb(), session.user.id, slug);
  if (!ctx) {
    // 0184: a member of a community Harvest paused sees a notice (owners and admins also see the reason); everyone else gets the public page as before.
    const paused = await harvestPaused(getDb(), session.user.id, slug);
    if (!paused) redirect(`/communities/${encodeURIComponent(slug)}`);
    const t = await getTranslations("CommunityTakedown.paused");
    return <PublicFrame personal notice={false}>
      <Alert data-harvest-paused><ShieldAlert aria-hidden="true" /><AlertTitle><h1>{t("title")}</h1></AlertTitle>
        <AlertDescription><p>{t("body", { name: paused.name })}</p>{paused.manager && paused.reason && <p>{t("reason", { reason: paused.reason })}</p>}</AlertDescription></Alert>
    </PublicFrame>;
  }
  const moderation = ctx.canModerate ? await moderationCount(getDb(), session.user.id, ctx.slug) : null;
  const unread = await unreadCount(getDb(), session.user.id, ctx.slug);
  // C19: members see the Points tab while the community has points on (the summary answers "not found" otherwise); hosts always see it.
  const points = ["owner", "admin", "moderator"].includes(ctx.role) || await readPointsSummary(getDb(), session.user.id, ctx.tenantId, ctx.id).then(() => true, () => false);
  return <CommunityShell slug={ctx.slug} name={ctx.name} chat={communityChatEnabled() && ctx.chatEnabled} events={eventsEnabled()} shelf={freeCatalogEnabled()} points={points} moderation={moderation} notifications={{ unread, prefs: ctx.prefs }}>{children}</CommunityShell>;
}
