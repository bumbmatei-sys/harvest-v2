import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { FileDown, GraduationCap, Receipt } from "lucide-react";
import { getDb } from "@/db/client";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { listMyLearning, listMyPurchases } from "@/server/free-catalog";
import { pageSession } from "@/server/page-session";
import { AccountScreen } from "@/components/account/account-screen";
import { PurchasesGrid } from "@/components/catalog/learning/purchases-grid";
import { continueHref } from "@/components/catalog/learning/my-course";
import { PhoneItemList } from "@/components/phone-nav/phone-item-list";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

/**
 * Purchases (Harvest Mobile M10, the account menu's Purchases row; FA-4 phone screen): the person's own courses and products from the existing reads.
 * Desktop keeps the ministry Products page's Purchased view (`PurchasesGrid`); phones a native full screen with one card of rows (list-block13 through
 * PhoneItemList). Everything here is free access today: paid receipts, chips by payment, Get help and refunds come with paid selling.
 */
export default async function MyPurchases() {
  if (!freeCatalogEnabled()) notFound();
  const session = await pageSession("personal"), db = getDb(), t = await getTranslations("PersonalHome"), c = await getTranslations("Catalog");
  const learning = await getTranslations("MyLearning");
  const [courses, products] = await Promise.all([listMyLearning(db, session.user.id), listMyPurchases(db, session.user.id)]);
  const rows = [
    ...courses.map((course) => ({ id: `course:${course.slug}`, icon: <GraduationCap aria-hidden="true" />, title: course.title, href: continueHref(course),
      meta: `${c("kinds.course")} · ${learning("lessonsDone", { done: course.completed, total: course.lessons })}`, data: { "data-purchase-row": "course" } as Record<`data-${string}`, string> })),
    ...products.map((product) => ({ id: `product:${product.slug}`, icon: <FileDown aria-hidden="true" />, title: product.title, href: `/products/${product.slug}`,
      meta: c(`kinds.${product.kind}`), data: { "data-purchase-row": "product" } as Record<`data-${string}`, string> })),
  ];
  return <AccountScreen slot="purchases" wide title={t("purchasesTitle")} backHref="/account/welcome">
    <div className="space-y-6" data-slot="my-purchases-page">
      {rows.length === 0
        ? <EmptyState icon={Receipt} illustration="emptyPurchases" title={t("noPurchases")} headingLevel={2}
          action={<Button asChild className="min-h-11"><Link href="/discover">{c("explore")}</Link></Button>} />
        : <>
          <div className="lg:hidden"><PhoneItemList label={learning("purchasedLabel")} items={rows} /></div>
          <div className="max-lg:hidden"><PurchasesGrid courses={courses} products={products} productHref={(slug) => `/products/${slug}`} /></div>
        </>}
    </div>
  </AccountScreen>;
}
