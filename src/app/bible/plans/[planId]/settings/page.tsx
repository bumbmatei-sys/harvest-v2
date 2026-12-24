import { redirect } from "next/navigation";
import { PlanFrame } from "@/components/bible/plans/plan-frame";
import { SettingsScreen } from "@/components/bible/plans/settings-screen";
import { followedPlanPage } from "@/server/reading-plan-page";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function PlanSettingsPage({ params }: { params: Promise<{ planId: string }> }) {
  const { id, session, mine } = await followedPlanPage((await params).planId);
  if (!mine.days) redirect(`/bible/plans/${id}/overview`);
  return <PlanFrame owner={session.user.id}>
    <SettingsScreen plan={{ id, title: mine.title ?? "", cover: mine.cover, total: mine.days.length, done: mine.done, startDate: mine.startDate, reminderAt: mine.reminderAt }} />
  </PlanFrame>;
}
