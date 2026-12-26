import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { nextDay } from "@/lib/reading-plan";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { optionalSession } from "@/server/page-session";
import { allPublishedReadingPlans, listMyReadingPlans, listSavedReadingPlans, type MyReadingPlan, type PublishedReadingPlan } from "@/server/reading-plans";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { PlansScreen, type FoundPlan, type RunningPlan } from "@/components/bible/plans/plans-screen";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { toolMainClass } from "@/components/personal/tool-screen-classes";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("plans") }; }

const card = (plan: PublishedReadingPlan): FoundPlan => ({ id: plan.id, title: plan.title, ministry: plan.ministry, days: plan.days, cover: plan.cover, topics: plan.topics, books: plan.books, publishedAt: plan.publishedAt });
const running = (plan: MyReadingPlan): RunningPlan => ({ id: plan.planId, title: plan.title, cover: plan.cover, days: plan.days?.length ?? 0,
  day: nextDay(plan.done, plan.days?.length ?? 0), read: plan.done.length, finishedAt: plan.finishedAt, stars: plan.stars });

/** Bible > Plans: find a plan, the running ones, the saved ones and the completed ones. Finding and reading about a plan needs no account. */
export default async function PlansPage() {
  if (!bibleScreensEnabled()) notFound();
  const session = await optionalSession().catch(() => null), db = getDb();
  const [published, mine, saved] = await Promise.all([allPublishedReadingPlans(db), session ? listMyReadingPlans(db, session.user.id) : [], session ? listSavedReadingPlans(db, session.user.id) : []]);
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "bible", page: "plans", signedIn: session !== null, name: session?.user.name, returnTo: "/bible/plans" };
  return <DiscoverFrame signedIn={session !== null} tab="bible" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)} mainClassName={`pt-4 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <Suspense>
      <PlansScreen signedIn={session !== null} plans={published.map(card)} saved={saved.map(card)}
        running={mine.filter((plan) => !plan.finishedAt).map(running)} completed={mine.filter((plan) => plan.finishedAt).map(running)} />
    </Suspense>
  </DiscoverFrame>;
}
