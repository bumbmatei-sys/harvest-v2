import { redirect } from "next/navigation";
import { PlanFrame } from "@/components/bible/plans/plan-frame";
import { StartScreen } from "@/components/bible/plans/start-screen";
import { readingPlanPage } from "@/server/reading-plan-page";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function StartPlanPage({ params }: { params: Promise<{ planId: string }> }) {
  const { id, session, plan, mine } = await readingPlanPage((await params).planId);
  if (mine) redirect(`/bible/plans/${id}/overview`);
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(`/bible/plans/${id}/start`)}`);
  return <PlanFrame owner={session.user.id}><StartScreen planId={id} title={plan!.title} /></PlanFrame>;
}
