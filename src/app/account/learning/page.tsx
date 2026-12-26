import { PageTitle } from "@/components/shell/page-chips";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";
import { freeCreateOptions } from "@/server/free-create";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { CoursesListTable } from "@/components/catalog/learning/courses-list";
import { LearningPathCard } from "@/components/catalog/learning/learning-path-card";
import { ProgressStatisticsCard } from "@/components/catalog/learning/progress-statistics-card";
import { toolHeaderClass, toolMainClass } from "@/components/personal/tool-screen-classes";
import { cn } from "@/lib/utils";
import { MyLearningPhone } from "@/components/catalog/learning/my-learning-phone";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { unifiedNavEnabled } from "@/server/unified-nav";
import { personalAppGates } from "@/components/phone-nav/personal-app-gates";
import { freePhoneHeaderClass } from "@/components/phone-nav/free-header-class";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { pageTitle } from "@/lib/page-title";

export const dynamic = "force-dynamic";
export async function generateMetadata() { return { robots: { index: false, follow: false }, title: await pageTitle("learning") }; }

/**
 * My learning (Library, Learning; Harvest Mobile "Your learning"): the signed-in person's own courses across ministries from public.catalog_my_learning,
 * in the kit academy layout. Continue learning and the progress figures, then every course. Only real counts; nothing is shown that the person has not got.
 */
export default async function MyLearning() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("MyLearning");
  const courses = await listMyLearning(getDb(), session.user.id);
  // The free app's shell: the rail on desktop (Library current), the top bar and dock on phones (Library tab, Learning page).
  const create = unifiedNavEnabled() ? await freeCreateOptions(getDb(), session.user.id) : undefined;
  const phone: FreePhoneProps = { unified: unifiedNavEnabled(), apps: personalAppGates(), tab: "library", page: "learning", title: (await getTranslations("FreeShell"))("pageTitle.library"), signedIn: true, name: session.user.name, returnTo: "/account/learning", create };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="library" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName={cn(freePhoneHeaderClass(phone.unified), toolHeaderClass)}
    mainClassName={`pt-6 pb-10 lg:py-16 ${toolMainClass} ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="lg:space-y-6" data-slot="my-learning">
      <PageTitle pair="library" current="courses" />
      <h1 className="sr-only lg:hidden">{t("title")}</h1>
      {/* Phones (below 1024px): the navigation reference's list, with its own empty state. Desktop keeps the academy cards and table. */}
      <div className="lg:hidden"><MyLearningPhone courses={courses} /></div>
      <div className="space-y-4 max-lg:hidden lg:space-y-6">
        {courses.length === 0
          ? <EmptyState illustration="emptyCourses" title={t("empty")} headingLevel={2}
            action={<Button asChild className="min-h-11"><Link href="/discover?type=course">{t("explore")}</Link></Button>} />
          : <>
            <div className="grid gap-4 lg:grid-cols-12 lg:gap-6">
              <div className="lg:col-span-7"><LearningPathCard courses={courses} /></div>
              <div className="lg:col-span-5"><ProgressStatisticsCard courses={courses} /></div>
            </div>
            <CoursesListTable courses={courses} />
          </>}
      </div>
    </div>
  </DiscoverFrame>;
}
