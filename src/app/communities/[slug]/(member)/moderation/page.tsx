import { notFound } from "next/navigation";
import { searchWords } from "@/lib/community-lists";
import { getDb } from "@/db/client";
import { heldItems, moderationAppeals, moderationHistory, moderationMembers, moderationQueue } from "@/server/community-moderation";
import { chatModeration, communityChatEnabled } from "@/server/community-chat";
import { communitiesEnabled } from "@/server/communities-mode";
import { dmReports } from "@/server/community-dm";
import { AccessError } from "@/server/permissions";
import { pageSession } from "@/server/page-session";
import { ModerationPanel } from "@/components/communities/moderation-panel";
import type { DmReport } from "@/components/communities/dm-report-sheet";
import { communityRank } from "@/lib/moderation";

// C12a: hosts only. Everyone else gets the neutral not-found answer from the services.
export default async function ModerationPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<{ q?: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug } = await params, db = getDb(), me = session.user.id;
  const memberQuery = searchWords((await searchParams)?.q);
  // Members who are not hosts (and non-members, whom the layout redirects) get not found.
  const notHost = (error: unknown): never => { if (error instanceof AccessError && error.status === 404) notFound(); throw error; };
  const { context, items: queue } = await moderationQueue(db, me, slug).catch(notHost);
  const [held, members, history, appeals, chatHeld] = await Promise.all([heldItems(db, me, slug), moderationMembers(db, me, slug, memberQuery), moderationHistory(db, me, slug), moderationAppeals(db, me, slug),
    communityChatEnabled() && context.chatEnabled ? chatModeration(db, me, slug, "held").catch(error => {
      if (error instanceof AccessError && error.status === 404) return null;
      throw error;
    }) : null]);
  // Only owners and admins may read a reported private message, so only they are shown the reports.
  const dms = communityChatEnabled() && context.chatEnabled && communityRank(context.role) >= 2 ? await dmReports(db, me, slug) : null;
  return <ModerationPanel slug={context.slug} me={me} role={context.role} queue={queue.filter(item => item.targetType !== "message" || communityChatEnabled() && context.chatEnabled)} chatHeld={chatHeld?.items} held={held.items} members={members.members} moreMembers={members.more} memberQuery={memberQuery} history={history.entries} appeals={appeals.items} dmReports={dms?.outcome === "ok" ? dms.items as DmReport[] : []} />;
}
