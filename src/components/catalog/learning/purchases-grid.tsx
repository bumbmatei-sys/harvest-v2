import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CatalogTypeArt } from "@/components/catalog/catalog-type-art";
import { ListingCard, type ListingCardItem } from "@/components/discover/listing-card";
import { publicCoverSrc } from "@/lib/catalog";
import type { MyCourse, MyPurchase } from "@/server/free-catalog";
import { continueHref, courseState } from "./my-course";

/**
 * No price line: the person already has it. The Products page's Purchased view (founder, 6 Dec 2026): the caller's own courses and products as the shared listing card (`listing-card`, product-cards8,
 * as on Discover and the link in bio catalogue), three or four to a row on wide screens. Each card's own button is the next step: a course continues where the person
 * left off; a product opens its page under the ministry's Discover (`productHref`).
 */
export function PurchasesGrid({ courses, products, productHref }: { courses: MyCourse[]; products: MyPurchase[]; productHref: (slug: string) => string }) {
  const t = useTranslations("MyLearning");
  const card = (item: { slug: string; title: string; summary: string; hasCover: boolean }, type: "course" | "product"): ListingCardItem => ({
    type, id: `${type}:${item.slug}`, slug: item.slug, name: item.title, summary: item.summary || null, hostName: "", category: null, language: null, audience: null,
    free: true, pricing: "free", admission: null, updatedAt: "", price: "", coverUrl: item.hasCover ? publicCoverSrc(item.slug) : null });
  const action = (href: string, label: string, title: string) => <Button asChild variant="outline" className="min-h-11 lg:min-h-9">
    <Link href={href} prefetch={false}>{label}<span className="sr-only"> {title}</span><ChevronRight aria-hidden="true" /></Link></Button>;
  return <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" aria-label={t("purchasedLabel")} data-slot="my-purchases">
    {courses.map((course) => {
      const state = courseState(course);
      return <li key={`course:${course.slug}`} className="min-w-0"><ListingCard item={card(course, "course")} headingLevel={2} coverFallback={<CatalogTypeArt kind="course" variant="cover" className="size-full" />}
        status={<span className="text-muted-foreground">{t("lessonsDone", { done: course.completed, total: course.lessons })}</span>}
        action={action(continueHref(course), t(state === "notStarted" ? "start" : state === "completed" ? "review" : "continue"), course.title)} /></li>;
    })}
    {products.map((product) => <li key={`product:${product.slug}`} className="min-w-0"><ListingCard item={card(product, "product")} headingLevel={2} coverFallback={<CatalogTypeArt kind={product.kind} variant="cover" className="size-full" />}
      action={action(productHref(product.slug), t("open"), product.title)} /></li>)}
  </ul>;
}
