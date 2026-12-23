import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { bibleScreensEnabled } from "@/server/bible-mode";
import { optionalSession } from "@/server/page-session";
import { listMyReadingPlans, listPublishedReadingPlans } from "@/server/reading-plans";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { PlanList } from "@/components/bible/plan-list";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { toolMainClass } from "@/components/personal/tool-screen-classes";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/** Bible > Plans (U04-06): the plans a person follows, then the approved plans of ministries. Reading the list needs no account. */
export default async function PlansPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!bibleScreensEnabled()) notFound();
  const session = await optionalSession().catch(() => null), db = getDb();
  // The public list is paged; an address that is not a page number shows the first one.
  const at = (await searchParams).page, page = at && /^[1-9][0-9]{0,3}$/.test(at) ? at : undefined;
  const [published, mine] = await Promise.all([listPublishedReadingPlans(db, page), session ? listMyReadingPlans(db, session.user.id) : []]);
  const brand = (await getTranslations("Invitations"))("personalBrand"), t = await getTranslations("ReadingPlans");
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "bible", page: "plans", signedIn: session !== null, name: session?.user.name, returnTo: "/bible/plans" };
  const following = new Set(mine.map((plan) => plan.planId));
  return <DiscoverFrame signedIn={session !== null} tab="bible" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={freePhoneHeaderClass(phone.unified)} mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="mx-auto w-full max-w-2xl">
      <h1 className="max-lg:sr-only lg:mb-6 text-page-title font-semibold tracking-tight">{t("title")}</h1>
      <PlanList
        yours={mine.map((plan) => ({ id: plan.planId, title: plan.title ?? t("unavailable"), subtitle: plan.days ? t("progress", { done: plan.done.filter((day) => day <= plan.days!.length).length, total: plan.days.length }) : "" }))}
        others={published.plans.filter((plan) => !following.has(plan.id)).map((plan) => ({ id: plan.id, title: plan.title, subtitle: t("listLine", { ministry: plan.ministry, days: plan.days }) }))}
        next={published.next ? `/bible/plans?page=${published.next}` : null} />
    </div>
  </DiscoverFrame>;
}
