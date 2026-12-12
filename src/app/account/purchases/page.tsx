import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Receipt } from "lucide-react";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning, listMyPurchases } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { PurchasesGrid } from "@/components/catalog/learning/purchases-grid";
import { FreePhoneDock, FreePhoneHeader, type FreePhoneProps } from "@/components/phone-nav/free-phone-shell";
import { phoneDockPadding } from "@/components/phone-nav/dock-padding";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/**
 * Purchases (Harvest Mobile M10, the account menu's Purchases row): the person's own courses and products from the existing reads, as the ministry
 * Products page's Purchased view (`PurchasesGrid`). Paid receipts, Get help and refunds come with paid selling; nothing here is invented.
 */
export default async function MyPurchases() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb(), t = await getTranslations("PersonalHome"), c = await getTranslations("Catalog");
  const [courses, products] = await Promise.all([listMyLearning(db, session.user.id), listMyPurchases(db, session.user.id)]);
  const phone: FreePhoneProps = { tab: "home", page: "purchases", signedIn: true, name: session.user.name, returnTo: "/account/purchases" };
  const brand = (await getTranslations("Invitations"))("personalBrand");
  return <DiscoverFrame signedIn tab="profile" titleAligned brand={brand} phoneHeader={<FreePhoneHeader {...phone} />}
    headerClassName="max-lg:border-b-0 max-lg:[&>div]:flex-nowrap max-lg:[&>div]:px-3.5 max-lg:[&>div]:pt-2 max-lg:[&>div]:pb-3"
    mainClassName={`pt-6 pb-10 lg:py-16 ${phoneDockPadding}`} after={<FreePhoneDock {...phone} />}>
    <div className="space-y-6" data-slot="my-purchases-page">
      <h1 className="text-page-title font-semibold tracking-tight max-lg:sr-only">{t("purchasesTitle")}</h1>
      {courses.length + products.length === 0
        ? <EmptyState icon={Receipt} illustration="emptyCourses" title={t("noPurchases")} headingLevel={2}
          action={<Button asChild className="min-h-11"><Link href="/discover">{c("explore")}</Link></Button>} />
        : <PurchasesGrid courses={courses} products={products} productHref={(slug) => `/products/${slug}`} />}
    </div>
  </DiscoverFrame>;
}
