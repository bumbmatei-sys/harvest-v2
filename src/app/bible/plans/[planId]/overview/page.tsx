import { OverviewScreen } from "@/components/bible/plans/overview-screen";
import { PlanFrame } from "@/components/bible/plans/plan-frame";
import { followedPlanPage } from "@/server/reading-plan-page";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function PlanOverviewPage({ params }: { params: Promise<{ planId: string }> }) {
  const { id, session, mine } = await followedPlanPage((await params).planId);
  return <PlanFrame owner={session.user.id}>
    <OverviewScreen initial={{ id, title: mine.title ?? "", cover: mine.cover, days: mine.days, startDate: mine.startDate, done: mine.done, parts: mine.parts }} />
  </PlanFrame>;
}
