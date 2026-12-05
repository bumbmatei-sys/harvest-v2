import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { ChallengeDetail } from "@/components/communities/challenge-detail";
import { communitiesEnabled } from "@/server/communities-mode";
import { forumContext } from "@/server/community-forum";
import { readCommunityPoints } from "@/server/community-points";
import { orPublicPage } from "@/server/community-member-page";
import { pageSession } from "@/server/page-session";

export const metadata = { title: "Challenge", robots: { index: false, follow: false } };

// C19: one challenge with the member's own progress and the join step. An unknown, malformed or other community's id answers the same 404.
export default async function ChallengePage({ params }: { params: Promise<{ slug: string; challengeId: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession("personal"), { slug, challengeId } = await params;
  if (!z.uuid().safeParse(challengeId).success) notFound();
  const db = getDb(), ctx = await forumContext(db, session.user.id, slug);
  if (!ctx) notFound();
  const report = await readCommunityPoints(db, session.user.id, ctx.tenantId, ctx.id, "all").catch(orPublicPage(slug));
  const challenge = report.challenges.find((row) => row.id === challengeId);
  if (!report.settings.enabled || !challenge) notFound();
  return <ChallengeDetail base={`/communities/${slug}/points`} challenge={challenge} now={Date.parse(new Date().toISOString())} target={{ tenantId: ctx.tenantId, communityId: ctx.id }} />;
}
