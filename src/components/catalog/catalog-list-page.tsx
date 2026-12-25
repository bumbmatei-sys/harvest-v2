import { StoreTabs } from "@/components/store/store-tabs";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listCatalog, listMyLearning, listMyPurchases } from "@/server/free-catalog";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { AccessError, can } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { AccessState } from "@/components/access-state";
import Link from "next/link";
import { Compass, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { CoursesListTable } from "@/components/catalog/learning/courses-list";
import { PurchasesGrid } from "@/components/catalog/learning/purchases-grid";
import { ViewPills } from "@/components/phone-nav/view-pills";
import { discoverGateOpen } from "@/server/discover/gate";
import { CatalogList } from "@/components/catalog/catalog-list";
import { StartSteps } from "@/components/store/start-steps";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneListHead, phoneListFlat, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import type { CatalogKind, CatalogRow } from "@/lib/catalog";

/**
 * Server shell of the owner list, shared by Courses (courses only) and Products (everything). Off in production with the server.
 * Created | Purchased (founder, 6 Dec 2026): Created is the ministry's own list; Purchased is what the signed-in person enrolled in or got from any
 * ministry, free included (their own active grants only: catalog_my_learning and catalog_my_purchases). The views are desktop only; phones keep the list.
 */
export async function CatalogListPage({ params, searchParams, kind }: { params: Promise<{ tenantId: string }>; searchParams?: Promise<{ view?: string | string[] }>; kind: "all" | CatalogKind }) {
  if (!freeCatalogEnabled()) notFound();
  const t = await getTranslations("Catalog"), session = await pageSession(), { tenantId } = await params;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch(denied);
  const items = workspace ? await listCatalog(db, session.user.id, tenantId, null, kind === "all" ? null : kind).catch(denied) : null;
  if (!workspace || !items) return <AccessState />;
  const purchased = (await searchParams)?.view === "purchased", root = `/workspaces/${tenantId}/${kind === "course" ? "courses" : "products"}`, v = await getTranslations("ViewPills");
  const views = <ViewPills id={`catalog-views-${kind}`} label={v("catalogLabel")} items={[
    { id: "created", href: root, label: v("created"), active: !purchased }, { id: "purchased", href: `${root}?view=purchased`, label: v("purchased"), active: purchased }]} />;
  const tabs = <StoreTabs tenantId={tenantId} path={`/${kind === "course" ? "courses" : "products"}`} />;
  if (purchased) return <PurchasedView tabs={tabs} tenantId={tenantId} user={session.user.id} kind={kind} title={t(kind === "course" ? "coursesTitle" : "productsTitle")} views={views} />;
  const initial = items.map((item) => ({ ...item, updatedAt: item.updatedAt.toISOString() })) as CatalogRow[];
  // A ministry with nothing in its store sees the start steps as the list's empty state (founder, 22 Dec 2026; the Dashboard stays in the page picker).
  const start = kind === "all" && items.length === 0 && can(workspace.role, "catalog:manage") ? <StartSteps tenantId={tenantId} role={workspace.role} audience={workspace.audience} published={0} productHref={`/workspaces/${tenantId}/products/new`} /> : undefined;
  // Phone list (founder, 5 Dec 2026): PhoneListHead puts the search with the round add button first, then the type chips, then the count line.
  return <PhoneListHead className="min-w-0 space-y-6">
    <div {...phoneListFlat} className="flex items-center justify-between gap-3"><div {...phoneListFlat} className="min-w-0"><h1 className="text-page-title font-semibold tracking-tight">{t(kind === "course" ? "coursesTitle" : "productsTitle")}</h1>
      <p data-phone-count {...phoneListSlot("count")} className="mt-0.5 text-xs text-muted-foreground lg:hidden"><span className="[[data-unified-phone]_&]:sr-only">{t(kind === "course" ? "phoneCountCourses" : "phoneCountProducts", { count: kind === "all" ? items.length : items.filter((item) => item.kind === kind).length })}</span></p></div>
</div>
    <CatalogList lead={<>{tabs}{views}</>} tenantId={tenantId} kind={kind} initial={initial} canManage={can(workspace.role, "catalog:manage")} start={start}
      add={can(workspace.role, "catalog:manage") ? <PhoneRoundButton asChild label={t(kind === "course" ? "newCourse" : "newProduct")} data-list-add>
        <Link href={`/workspaces/${tenantId}/products/new/${kind === "all" ? "download" : kind}`}><Plus aria-hidden="true" className="size-5" /></Link></PhoneRoundButton> : undefined} />
  </PhoneListHead>;
}

/** The Purchased view: the free app's own lists (Your courses, and on Products also Your products), opening under the ministry's Discover where it is open. */
async function PurchasedView({ tenantId, user, kind, title, views, tabs }: { tabs: React.ReactNode; tenantId: string; user: string; kind: "all" | CatalogKind; title: string; views: React.ReactNode }) {
  const t = await getTranslations("Catalog"), db = getDb(), discover = `/workspaces/${tenantId}/discover`;
  const [courses, products] = await Promise.all([kind === "all" || kind === "course" ? listMyLearning(db, user) : [], kind === "course" ? [] : listMyPurchases(db, user)]);
  const open = (slug: string) => discoverGateOpen() ? `${discover}/products/${slug}` : `/products/${slug}`;
  const explore = discoverGateOpen() ? `${discover}${kind === "course" ? "?type=course" : ""}` : "/discover";
  return <div className="min-w-0 space-y-6" data-catalog-purchased="">
    {tabs}
    <h1 className="text-page-title font-semibold tracking-tight">{title}</h1>
    {views}
    {courses.length + products.length === 0
      ? <EmptyState icon={Compass} illustration="emptyPurchases" title={t("purchasedEmpty")} headingLevel={2} action={<Button asChild className="min-h-11"><Link href={explore}>{t("explore")}</Link></Button>} />
      : kind === "course"
        ? <CoursesListTable courses={courses} />
        // Products: everything the person has as cards, two to a row (founder, 6 Dec 2026).
        : <PurchasesGrid courses={courses} products={products} productHref={open} />}
  </div>;
}
