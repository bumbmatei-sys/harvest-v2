import { StoreTabs } from "@/components/store/store-tabs";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getDb } from "@/db/client";
import { pageSession } from "@/server/page-session";
import { getWorkspace } from "@/server/workspaces";
import { listMyLearning } from "@/server/free-catalog";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { readStoreYourAccess } from "@/server/store-your-access";
import { catalogCoverSrc } from "@/server/discover/catalog-covers";
import { AccessError } from "@/server/permissions";
import { uuidInput } from "@/lib/contact-input";
import { percentComplete } from "@/lib/course-progress";
import { continueHref } from "@/components/catalog/learning/my-course";
import { AccessState } from "@/components/access-state";
import { EmptyState } from "@/components/empty-state";
import { ChipRow } from "@/components/discover/discover-chips";
import { ListingOwnedCard } from "@/components/discover/listing-card";
import { DownloadList } from "@/components/catalog/download-list";
import { PhoneListHead, phoneListSlot } from "@/components/phone-nav/phone-list-head";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";

const shows = ["all", "communities", "courses", "downloads"] as const;
type Show = typeof shows[number];

/**
 * Store > Your access (Harvest Mobile M8, founder approval of 10 Dec 2026; prototype store.js "Your access", Eden 26 wins): what the signed-in person
 * has joined or got in this ministry, from the store read (#503: their own active grants and joins, ready private files only). Chips All /
 * Communities / Courses / Downloads (the address is the state); Eden 26 cover cards for communities and courses (a course shows the person's own
 * progress), and each download's files. Free only: no price or order exists. Every member may open it; the read returns only their own rows.
 */
export default async function StoreAccessPage({ params, searchParams }: { params: Promise<{ tenantId: string }>; searchParams: Promise<{ show?: string | string[]; page?: string | string[] }> }) {
  if (!freeCatalogEnabled()) notFound();
  const t = await getTranslations("StoreAccess"), session = await pageSession(), { tenantId } = await params, query = await searchParams;
  if (!uuidInput.safeParse(tenantId).success) return <AccessState />;
  const db = getDb(), denied = (error: unknown) => { if (error instanceof AccessError) return null; throw error; };
  const workspace = await getWorkspace(db, session.user.id, tenantId).catch(denied);
  if (!workspace) return <AccessState />;
  const show: Show = shows.find((value) => value === query.show) ?? "all";
  const page = Math.min(Math.max(Number.parseInt(typeof query.page === "string" ? query.page : "1", 10) || 1, 1), 100_000);
  const [access, learning] = await Promise.all([
    readStoreYourAccess(db, session.user.id, tenantId, new URLSearchParams({ page: String(page), downloadsPage: String(page) })),
    listMyLearning(db, session.user.id),
  ]);
  const root = `/workspaces/${tenantId}/store/access`, progress = new Map(learning.map((course) => [course.slug, course]));
  const href = (value: Show, at = 1) => { const search = new URLSearchParams(); if (value !== "all") search.set("show", value); if (at > 1) search.set("page", String(at)); return `${root}${search.size ? `?${search}` : ""}`; };
  const communities = access.items.filter((item) => item.kind === "community"), courses = access.items.filter((item) => item.kind === "course"), products = access.items.filter((item) => item.kind === "product");
  const wanted = { communities: show === "all" || show === "communities", courses: show === "all" || show === "courses", downloads: show === "all" || show === "downloads" };
  const count = (wanted.communities ? communities.length : 0) + (wanted.courses ? courses.length : 0) + (wanted.downloads ? products.length : 0);
  const heading = (text: string) => <h2 className="text-sm font-medium text-muted-foreground">{text}</h2>;
  const grid = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";
  const filesOf = (productId: string) => access.downloads.filter((file) => file.productId === productId).map((file) => ({ id: file.fileId, name: file.name }));

  return <PhoneListHead className="min-w-0 space-y-6" data-store-access="">
    <StoreTabs tenantId={tenantId} path="/store/access" />
    <h1 className="text-page-title font-semibold tracking-tight">{t("title")}</h1>
    <div {...phoneListSlot("chips")}><ChipRow label={t("chipsLabel")} labelHidden className="mx-0 px-0" chips={shows.map((value) => ({ id: value, label: t(`chips.${value}`), active: show === value, href: href(value) }))} /></div>
    {count > 0 && <p data-phone-count {...phoneListSlot("count")} className="text-xs text-muted-foreground">{t("count", { count })}</p>}
    {count === 0
      ? <EmptyState illustration={show === "communities" ? "emptyCommunity" : "emptyCourses"} title={show === "all" ? t("empty") : t("emptyKind", { kind: t(`chips.${show}`).toLowerCase() })} headingLevel={2}
        action={<Button asChild className="min-h-11"><Link href={`/workspaces/${tenantId}/discover`} prefetch={false}>{t("explore")}</Link></Button>} />
      : <>
        {wanted.communities && communities.length > 0 && <section className="space-y-3" aria-labelledby="access-communities" data-access-section="communities">
          <div id="access-communities">{heading(t("communities"))}</div>
          <div className={grid}>{communities.map((item) => <ListingOwnedCard key={item.id} item={{ type: "community", name: item.title, category: null }} line={t("communityLine")}
            href={`/workspaces/${tenantId}/communities/joined/${encodeURIComponent(item.slug)}/forum`}
            logoUrl={item.hasCover ? `/api/workspaces/${tenantId}/communities/${item.id}/picture?v=${encodeURIComponent(item.joinedAt)}` : null} />)}</div>
        </section>}
        {wanted.courses && courses.length > 0 && <section className="space-y-3" aria-labelledby="access-learning" data-access-section="courses">
          <div id="access-learning">{heading(t("learning"))}</div>
          <div className={grid}>{courses.map((item) => {
            const own = progress.get(item.slug), percent = own && own.lessons > 0 ? percentComplete(own.completed, own.lessons) : null;
            return <ListingOwnedCard key={item.id} item={{ type: "course", name: item.title, category: null, slug: item.slug }} coverUrl={item.hasCover ? catalogCoverSrc(item.slug) : null}
              href={own ? continueHref(own) : `/courses/${encodeURIComponent(item.slug)}/learn`} line={own && own.lessons > 0 ? `${t("courseLine")} · ${t("progress", { done: own.completed, total: own.lessons })}` : t("courseLine")}>
              {percent !== null && <Progress value={percent} aria-label={t("percent", { percent })} className="mt-2 h-1.5" />}
            </ListingOwnedCard>;
          })}</div>
        </section>}
        {wanted.downloads && products.length > 0 && <section className="space-y-3" aria-labelledby="access-resources" data-access-section="downloads">
          <div id="access-resources">{heading(t("resources"))}</div>
          <div className="space-y-4">{products.map((item) => <div key={item.id} className="space-y-2" data-access-download={item.slug}>
            <h3 className="truncate text-sm font-semibold"><Link href={`/products/${encodeURIComponent(item.slug)}`} prefetch={false} className="inline-flex min-h-11 max-w-full items-center underline-offset-4 hover:underline"><span className="truncate">{item.title}</span></Link></h3>
            <DownloadList slug={item.slug} files={filesOf(item.id)} />
          </div>)}</div>
        </section>}
      </>}
    {(access.hasMore || access.hasMoreDownloads) && <div className="flex justify-center"><Button asChild variant="outline" className="min-h-11"><Link href={href(show, page + 1)} prefetch={false}>{t("more")}</Link></Button></div>}
  </PhoneListHead>;
}
