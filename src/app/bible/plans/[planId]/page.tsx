import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { optionalSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { getPublishedReadingPlan, listMyReadingPlans } from "@/server/reading-plans";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { PlanDetail } from "@/components/bible/plan-detail";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** One reading plan. A followed plan that is no longer published says so and can still be removed. */
export default async function PlanPage({ params }: { params: Promise<{ planId: string }> }) {
  if (!bibleScreensEnabled()) notFound();
  const planId = (await params).planId.toLowerCase(), session = await optionalSession().catch(() => null), db = getDb();
  const plan = await getPublishedReadingPlan(db, planId).catch((error) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
  const mine = session ? (await listMyReadingPlans(db, session.user.id)).find((item) => item.planId === planId) : undefined;
  if (!plan && !mine) notFound();
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn={session !== null} tab="bible" titleAligned brand={brand} headerClassName="max-lg:hidden" mainClassName="pt-0 pb-10 lg:py-16">
    <PlanDetail planId={planId} signedIn={session !== null} following={Boolean(mine)} done={mine?.done ?? []}
      plan={plan && { title: plan.title, description: plan.description, ministry: plan.ministry, days: plan.days }} />
  </DiscoverFrame>;
}
