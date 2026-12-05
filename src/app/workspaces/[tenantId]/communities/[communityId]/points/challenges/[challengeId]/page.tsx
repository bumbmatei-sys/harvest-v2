import { notFound } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db/client";
import { AccessState } from "@/components/access-state";
import { ChallengeDetail } from "@/components/communities/challenge-detail";
import { communityPointsHref } from "@/lib/navigation";
import { communitiesEnabled } from "@/server/communities-mode";
import { readCommunityPoints } from "@/server/community-points";
import { pointsHostCommunity } from "@/server/community-points-host";
import { AccessError } from "@/server/permissions";
import { pageSession } from "@/server/page-session";

export const metadata = { title: "Challenge" };

// C19, ministry side: one challenge inside the ministry shell. An unknown or other community's id answers the same 404 as a member's.
export default async function CommunityChallengePage({ params }: { params: Promise<{ tenantId: string; communityId: string; challengeId: string }> }) {
  if (!communitiesEnabled()) notFound();
  const session = await pageSession(), { tenantId, communityId, challengeId } = await params;
  if (![tenantId, communityId, challengeId].every((id) => z.uuid().safeParse(id).success)) return <AccessState />;
  const db = getDb();
  if (!(await pointsHostCommunity(db, session.user.id, tenantId, communityId))) return <AccessState />;
  const report = await readCommunityPoints(db, session.user.id, tenantId, communityId, "all").catch((error: unknown) => { if (error instanceof AccessError) return null; throw error; });
  if (!report) return <AccessState />;
  const challenge = report.challenges.find((row) => row.id === challengeId);
  if (!report.settings.enabled || !challenge) notFound();
  return <ChallengeDetail shell base={communityPointsHref(tenantId, communityId)} challenge={challenge} now={Date.parse(new Date().toISOString())} target={{ tenantId, communityId }} />;
}
