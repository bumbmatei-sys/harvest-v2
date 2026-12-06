import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GraduationCap, Wheat } from "lucide-react";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";
import { PublicFrame } from "@/components/connect/public-frame";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { CoursesListTable } from "@/components/catalog/learning/courses-list";
import { LearningPathCard } from "@/components/catalog/learning/learning-path-card";
import { ProgressStatisticsCard } from "@/components/catalog/learning/progress-statistics-card";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/**
 * My learning (Library, Learning; Harvest Mobile "Your learning"): the signed-in person's own courses across ministries from public.catalog_my_learning,
 * in the kit academy layout. Continue learning and the progress figures, then every course. Only real counts; nothing is shown that the person has not got.
 */
export default async function MyLearning() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), t = await getTranslations("MyLearning");
  const courses = await listMyLearning(getDb(), session.user.id);
  // Phone: the free app's top bar and dock on its Library tab, Learning page (as on My communities).
  const phone: FreePhoneProps = { tab: "library", page: "learning", signedIn: true, name: session.user.name, returnTo: "/account/learning" };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const header = <>
    <p className="hidden items-center gap-2 text-base font-semibold lg:flex"><Wheat className="size-6 text-foreground" aria-hidden="true" />{brand}</p>
    <FreePhoneHeader {...phone} />
  </>;
  return <PublicFrame personal notice={false} header={header} headerClassName="max-lg:border-b-0 max-lg:[&>div]:flex-nowrap max-lg:[&>div]:px-3.5 max-lg:[&>div]:pt-2 max-lg:[&>div]:pb-3"
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-4 lg:space-y-6" data-slot="my-learning">
      <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
      {courses.length === 0
        ? <EmptyState icon={GraduationCap} title={t("empty")} headingLevel={2}
          action={<Button asChild className="min-h-11"><Link href="/discover?type=course">{t("explore")}</Link></Button>} />
        : <>
          <div className="grid gap-4 lg:grid-cols-12 lg:gap-6">
            <div className="lg:col-span-7"><LearningPathCard courses={courses} /></div>
            <div className="lg:col-span-5"><ProgressStatisticsCard courses={courses} /></div>
          </div>
          <CoursesListTable courses={courses} />
        </>}
    </div>
  </PublicFrame>;
}
