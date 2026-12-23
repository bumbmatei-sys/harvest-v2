import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { optionalSession } from "@/server/page-session";
import { AccessError } from "@/server/permissions";
import { allPublishedReadingPlans, getPublishedReadingPlan, listMyReadingPlans, listSavedReadingPlans } from "@/server/reading-plans";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { PlanPage } from "@/components/bible/plans/plan-page";
import { ShareBaseProvider } from "@/components/bible/plans/share-plan";
import { appOriginIfConfigured } from "@/lib/site-address";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** One reading plan, before and after starting it. A followed plan that is no longer published says so. */
export default async function ReadingPlanPage({ params }: { params: Promise<{ planId: string }> }) {
  if (!bibleScreensEnabled()) notFound();
  const planId = (await params).planId.toLowerCase(), session = await optionalSession().catch(() => null), db = getDb();
  const plan = await getPublishedReadingPlan(db, planId).catch((error) => { if (error instanceof AccessError && error.status === 404) return null; throw error; });
  const [mine, saved] = session ? await Promise.all([listMyReadingPlans(db, session.user.id), listSavedReadingPlans(db, session.user.id)]) : [[], []];
  const followed = mine.find((item) => item.planId === planId);
  if (!plan && !followed) notFound();
  // Related: shares a topic first, then a book.
  const score = (other: { topics: string[]; books: string[] }) => plan ? other.topics.filter((topic) => plan.topics.includes(topic)).length * 10 + other.books.filter((book) => plan.books.includes(book)).length : 0;
  const related = plan ? (await allPublishedReadingPlans(db)).filter((other) => other.id !== planId && score(other) > 0).sort((a, b) => score(b) - score(a)).slice(0, 3) : [];
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn={session !== null} tab="bible" titleAligned brand={brand} headerClassName="max-lg:hidden" mainClassName="relative isolate pt-0 pb-6 lg:py-16">
    <ShareBaseProvider value={appOriginIfConfigured() ?? ""}><PlanPage planId={planId} signedIn={session !== null} following={Boolean(followed)} saved={saved.some((item) => item.id === planId)}
      related={related.map(({ id, title, days, cover }) => ({ id, title, days, cover }))}
      plan={plan && { title: plan.title, description: plan.description, ministry: plan.ministry, days: plan.days.length, cover: plan.cover, handle: plan.handle, logo: plan.logo, readers: plan.readers }} /></ShareBaseProvider>
  </DiscoverFrame>;
}
