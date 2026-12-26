/** Layout and behaviour modelled on bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/products/[id]/page.tsx and apps/courses/components/instructor-section.tsx; code written for Harvest, no kit code copied. Harvest notes: docs/ui-sources.md. The landing sections themselves are kit-derived files under components/catalog/landing/. */
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import "@/components/docs/docs-prose.css";
import { ArrowRight, BookOpen } from "lucide-react";
import { getDb } from "@/db/client";
import { optionalSession } from "@/server/page-session";
import { freeCatalogEnabled } from "@/server/free-catalog-mode";
import { getCatalogContent, getPublicCatalogItem } from "@/server/free-catalog";
import { nextCourseAfter } from "@/server/next-course";
import { landingFiles, landingSample, publicLanding, publicOutline } from "@/server/catalog-landing";
import { LookInside } from "@/components/catalog/landing/look-inside";
import { ProductPage } from "@/components/catalog/product-page/product-page";
import { discoverListingId, moreFromCreator, ministryPageHref } from "@/server/creator-page";
import { CoursePage } from "@/components/catalog/course-page/course-page";
import { CourseSaveButton } from "@/components/catalog/course-page/save-button";
import { discoverGateOpen, discoverRouteDeps } from "@/server/discover/gate";
import { listDiscoverSaveKeys } from "@/server/discover/saves";
import { appOrigin } from "@/lib/site-address";
import { publicAuthor } from "@/server/authors";
import { authorPagePath } from "@/components/catalog/author-page";
import { displayPrice } from "@/lib/catalog-landing";
import { AccessError } from "@/server/permissions";
import { DiscoverFrame } from "@/components/discover/discover-frame";
import { ViewportSwitch } from "@/components/viewport-switch";
import { PhoneProductPage, type PhoneProductData } from "@/components/catalog/phone-product-page";
import { Button } from "@/components/ui/button";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { LandingAbout } from "@/components/catalog/landing/landing-about";
import { LandingBuyBox } from "@/components/catalog/landing/landing-buy-box";
import { LandingCta } from "@/components/catalog/landing/landing-cta";
import { LandingFaq } from "@/components/catalog/landing/landing-faq";
import { LandingHero, LandingNav } from "@/components/catalog/landing/landing-hero";
import { LandingIncluded } from "@/components/catalog/landing/landing-included";
import { LandingReviews } from "@/components/catalog/landing/landing-reviews";
import { ReviewForm } from "@/components/catalog/landing/review-form";
import { DownloadList } from "@/components/catalog/download-list";
import { EnrolButton } from "@/components/catalog/enrol-button";
import { publicCoverSrc, publicPath, type CatalogKind } from "@/lib/catalog";
import { continueLesson, percentComplete } from "@/lib/course-progress";
import { Progress } from "@/components/ui/progress";
import Link from "next/link";

const missing = (error: unknown) => { if (error instanceof AccessError && error.status === 404) return null; throw error; };

/**
 * The item's metadata, or null when it is not published, archived, or not of this kind. A listed or unlisted item resolves by its exact address; a hidden
 * one only for a signed-in member of a community whose shelf shows it (C13/C16), so it stays invisible to everyone else.
 */
export async function resolvePublicItem(slug: string, kind: CatalogKind, base?: string) {
  if (!freeCatalogEnabled()) return null;
  const session = await optionalSession();
  const item = await getPublicCatalogItem(getDb(), slug, session?.user.id).catch(missing);
  if (!item) return null;
  if (item.kind !== kind) redirect(`${base ?? ""}${publicPath(item.kind, item.slug)}`);
  return item;
}

/**
 * The landing page of a course or download (Product landing page, founder order): creator bar, hero, long sales text, the buy box (a sticky right column on wide
 * screens), what's included, reviews, about the creator, questions, the final call to action and the footer. Everything comes from public.catalog_landing, which
 * answers only while the item is published and visible. Checkout is off: a priced item shows its price with the button turned off; a free item keeps the existing
 * enrol or get step. Signed in, the content read tells whether the person has it: a course then shows progress and a download lists its files.
 */
export async function CatalogPublicPage({ slug, kind, base }: { slug: string; kind: CatalogKind;
  /**
   * Inside the ministry app (founder, 6 Dec 2026): the ministry Discover address the page lives under (`/workspaces/:id/discover`). The page then
   * renders without the free app's frame, so the ministry sidebar and header stay.
   */
  base?: string }) {
  const item = await resolvePublicItem(slug, kind, base);
  if (!item) notFound();
  const t = await getTranslations("CatalogPublic"), l = await getTranslations("CatalogLanding"), session = await optionalSession();
  const landing = await publicLanding(getDb(), slug, session?.user.id ?? null);
  if (!landing) notFound();
  const chosen = await publicAuthor(getDb(), slug, session?.user.id);
  if (chosen) landing.shownAuthor = { name: chosen.name, line: chosen.line, photoSrc: chosen.photo ? `/api/catalog/${slug}/author-photo?v=${chosen.photo.slice(0, 8)}` : null, href: authorPagePath(kind, slug) };
  const content = session ? await getCatalogContent(getDb(), session.user.id, slug).catch(missing) : null;
  const here = publicPath(kind, slug), signIn = `/sign-in?personal=1&next=${encodeURIComponent(here)}`;
  // "Look inside": only pictures the owner added, never the product's files.
  const samplePages = kind === "download" ? (await landingSample(getDb(), slug)).length : 0;
  const shown = displayPrice(landing.price), photoSrc = `/api/catalog/${slug}/photo`;
  // Selling is closed: a priced item says so, and nothing of its price, old price or sale reaches the page or the browser.
  const paid = shown !== null, price = paid ? (await getTranslations("CardPrice"))("closed") : t("free");
  if (paid) landing.price = null;
  const featured = landing.reviews.find((review) => review.body) ?? null;
  const p = await getTranslations("CatalogPhone");
  // Someone who has it is not offered it again: the page's two buttons continue the course or go to the files.
  const done = content && kind === "course" ? progressOf(slug, content.lessons, content.completed ?? []) : null;
  // U07-04: only after the last lesson, and only an offer: enrolling stays the learner's own step on that course's page.
  const after = done?.percent === 100 ? await nextCourseAfter(getDb(), slug) : null;
  // No button that leads nowhere: a priced item the person does not have offers none.
  const closed = paid && !content;
  // Someone who got it while it was free keeps it when a price is set later: they are never told it is not open.
  const offer = paid && content ? null : price;
  const cta = done ? p(done.started ? "continue" : "open") : content ? t("toFiles") : closed ? null : landing.cta.label || l("getIt");
  const ctaHref = done ? done.href : content ? "#catalog-files" : "#buy";
  const action = content
    ? kind === "course"
      ? <CourseProgress slug={slug} lessons={content.lessons} completed={content.completed ?? []} after={after} />
      : <p className="text-sm text-muted-foreground">{t("owned")}</p>
    : closed ? null : <EnrolButton slug={slug} kind={kind} signedIn={Boolean(session)} signInHref={signIn} />;
  const mine = Boolean(content) && kind === "course";
  const brand = (await getTranslations("Invitations"))("personalBrand");
  const reviewForm = landing.viewer.canReview || landing.viewer.review ? <ReviewForm slug={slug} initial={landing.viewer.review} signInHref={null} /> : !session ? <ReviewForm slug={slug} initial={null} signInHref={signIn} /> : undefined;
  const page = <div className="space-y-16" data-slot="catalog-landing">
    <LandingHero landing={landing} kind={kind} note={closed ? price : undefined} cta={cta} ctaHref={ctaHref} compact={Boolean(base)} images={[...(item.hasCover ? [publicCoverSrc(slug)] : []), ...(landing.about.photo ? [photoSrc] : [])]} />
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-10">
      {landing.body && <section aria-labelledby="landing-text" className="min-w-0 space-y-4">
        <h2 id="landing-text" className="text-2xl font-semibold tracking-tight">{l("salesText", { kind: kind === "course" ? "course" : "download" })}</h2>
        <RichTextView format="doc" doc={landing.body} className="min-h-0! text-base" />
      </section>}
      {/* On wide screens the box takes no height in the grid (so the text rows keep their own height) and stays in view while the text scrolls. */}
      <aside className="min-w-0 lg:relative lg:col-start-2 lg:row-span-6 lg:row-start-1">
        <div className="lg:absolute lg:inset-0"><div className="lg:sticky lg:top-6">
          <LandingBuyBox title={landing.title} price={offer} action={action} featured={featured}
            included={landing.included} host={landing.host} />
        </div></div>
      </aside>
      {kind === "download" && content && <section aria-labelledby="catalog-files" className="min-w-0 space-y-3"><h2 id="catalog-files" className="text-lg font-semibold">{t("files")}</h2>
        <DownloadList slug={slug} files={content.files} /></section>}
      {samplePages > 0 && <LookInside slug={slug} pages={samplePages} />}
      {landing.included.length > 0 && <div className="min-w-0"><LandingIncluded items={landing.included} /></div>}
      <div className="min-w-0"><LandingReviews reviews={landing.reviews} rating={landing.rating}
        form={reviewForm} /></div>
      {(landing.about.heading || landing.about.body || landing.about.photo) && <div className="min-w-0"><LandingAbout heading={landing.about.heading} body={landing.about.body}
        photoSrc={landing.about.photo ? photoSrc : null} host={landing.host} /></div>}
      {landing.faq.length > 0 && <div className="min-w-0"><LandingFaq faqs={landing.faq} /></div>}
    </div>
    <LandingCta quote={landing.cta.quote || landing.title} priceLine={content ? t(kind === "course" ? "enrolled" : "owned") : price} label={cta} href={ctaHref} />
  </div>;
  // In the ministry app its own bar has the way back, so the page's button over the cover is left out on phones.
  const inShell = "min-w-0 max-lg:[&_[data-cover-bar]>[data-testid=phone-detail-back]]:invisible";
  // In the ministry app a course and a free product are the same pages as at their public address, below. A priced product keeps the landing,
  // where the title block leads (founder, 6 Dec 2026).
  if (base && kind === "download" && paid) return <div className="min-w-0" data-catalog-ministry="">{page}</div>;
  // Phones (FA-5, founder 11 Dec 2026): the compact full-screen product page of the free app's prototype, with no top pill, dock or site footer; from 1024px the landing.
  if (kind === "course") {
    const cp = await getTranslations("CoursePage");
    const [outline, others] = await Promise.all([publicOutline(getDb(), slug, session?.user.id), moreFromCreator(getDb(), slug, { limit: "4" }).catch(missing)]);
    // One action: go on for someone who has it, start for a free course, and one plain line for a priced one (selling is off: no price, no buy button).
    // Finished: the next course is offered first (the link above, with its name), and the button goes back over the lessons, never "Continue".
    const start = done
      ? <Button asChild className="min-h-12 w-full rounded-full"><Link href={done.href}>{done.percent === 100 ? t("reviewLessons") : cp("continue")}</Link></Button>
      : paid ? <p className="py-2 text-center text-sm text-muted-foreground" role="note">{cp("closed")}</p>
        : <div className="[&_[data-slot=button]]:min-h-12 [&_[data-slot=button]]:rounded-full"><EnrolButton slug={slug} kind="course" signedIn={Boolean(session)} signInHref={signIn} /></div>;
    // Save uses Discover's own saving, so it is offered where Discover lists the course (the database answers with Discover's own rule).
    let save: React.ReactNode;
    if (discoverGateOpen()) {
      const viewer = session?.user.id ?? null, listed = await discoverListingId(getDb(), slug).catch(() => null);
      if (listed) {
        const kept = viewer ? await listDiscoverSaveKeys(getDb(), viewer, discoverRouteDeps()).catch(() => []) : [];
        save = <CourseSaveButton id={listed} saved={kept.includes(`course:${listed}`)} signInHref={session ? null : `/sign-in?personal=1&next=${encodeURIComponent(`${here}?save=1`)}`} />;
      }
    }
    const course = <CoursePage slug={slug} landing={landing} lessons={outline} hasCover={Boolean(item.hasCover)} price={paid ? content ? "mine" : "closed" : "free"} more={others?.items ?? []}
      link={`${appOrigin()}${here}`} backHref={base ?? "/discover"} action={start}
      reviewForm={landing.reviews.length ? reviewForm : landing.viewer.canReview || landing.viewer.review ? <ReviewForm sheet row slug={slug} initial={landing.viewer.review} signInHref={null} /> : undefined}
      save={save}
      progress={done ? <div className="space-y-2" data-course-progress="">
        <p className="flex justify-between gap-3 text-sm text-muted-foreground tabular-nums"><span>{cp("lessonsDone", { done: done.done, total: done.total })}</span><span>{cp("percent", { percent: done.percent })}</span></p>
        <Progress value={done.percent} aria-label={t("percentComplete", { percent: done.percent })} />
        {after && <NextCourseLink slug={after.slug} title={after.title} label={t("nextCourse")} />}
        <Button asChild variant="outline" className="min-h-11 rounded-full"><Link href="/account/notes" prefetch={false}>{t("myNotes")}</Link></Button></div> : undefined} />;
    if (base) return <div className={inShell} data-catalog-ministry="">{course}</div>;
    return <DiscoverFrame signedIn={Boolean(session)} tab={mine ? "library" : "discover"} brand={brand} pageHeader={<LandingNav host={landing.host} signInHref={session ? null : signIn} />}
      headerClassName="max-lg:hidden" mainClassName="pt-1 pb-0 lg:py-8" footerClassName="max-lg:hidden"
      footer={<div className="flex flex-wrap items-center justify-between gap-3"><p className="font-medium text-foreground">{l("footer.creator", { host: landing.host })}</p><p>{l("byHost", { host: landing.host })}</p></div>}>
      {course}
    </DiscoverFrame>;
  }
  // A free product (founder drawing, 24 Dec 2026): one page for phone and computer in the course page's look. A priced one keeps the landing below.
  if (!paid) {
    const [facts, others, ministryHref] = await Promise.all([landingFiles(getDb(), slug), moreFromCreator(getDb(), slug, { limit: "4" }).catch(missing), ministryPageHref(getDb(), slug)]);
    let save: React.ReactNode;
    if (discoverGateOpen()) {
      const viewer = session?.user.id ?? null, listed = await discoverListingId(getDb(), slug).catch(() => null);
      if (listed) {
        const kept = viewer ? await listDiscoverSaveKeys(getDb(), viewer, discoverRouteDeps()).catch(() => []) : [];
        save = <CourseSaveButton type="product" id={listed} saved={kept.includes(`product:${listed}`)} signInHref={session ? null : `/sign-in?personal=1&next=${encodeURIComponent(`${here}?save=1`)}`} />;
      }
    }
    const product = <ProductPage slug={slug} ministryHref={ministryHref} landing={landing} hasCover={Boolean(item.hasCover)} more={others?.items ?? []} link={`${appOrigin()}${here}`} backHref={base ?? "/discover"}
      reviewForm={landing.viewer.canReview || landing.viewer.review ? <ReviewForm sheet row={!landing.reviews.length} slug={slug} initial={landing.viewer.review} signInHref={null} />
        : landing.reviews.length && !session ? reviewForm : undefined} signedIn={Boolean(session)} signInHref={signIn} facts={facts} owned={content ? content.files : null} save={save}
      lookInside={samplePages > 0 ? <LookInside slug={slug} pages={samplePages} /> : undefined} />;
    if (base) return <div className={inShell} data-catalog-ministry="">{product}</div>;
    return <DiscoverFrame signedIn={Boolean(session)} tab={content ? "library" : "discover"} brand={brand} // Signed in, the computer page stands beside the side menu with no bar of its own (the drawing); signed out it keeps the public header.
      pageHeader={session ? undefined : <LandingNav host={landing.host} signInHref={signIn} />}
      headerClassName="max-lg:hidden" mainClassName="pt-1 pb-0 lg:py-8"
      // One left and one right edge for the top bar, the page and the line at the foot.
      footerClassName={session ? "hidden" : "max-lg:hidden lg:max-w-[69rem]! lg:px-0!"}
      footer={<p>{l("byHost", { host: landing.host })}</p>}>
      {product}
    </DiscoverFrame>;
  }
  const data: PhoneProductData = { kind, slug, samplePages, title: landing.title, intro: landing.subtitle || landing.summary, host: landing.host,
    author: landing.shownAuthor ?? null,
    creatorHref: landing.shownAuthor ? authorPagePath(kind, slug) : landing.author ? `/creators/${landing.author.tenantId}` : null, coverSrc: item.hasCover ? publicCoverSrc(slug) : null,
    price: offer, included: landing.included, faq: landing.faq, reviews: landing.reviews, rating: landing.rating,
    stats: [...(landing.stats.modules > 0 ? [l("meta.modules", { count: landing.stats.modules })] : []), ...(landing.stats.lessons > 0 ? [l("meta.lessons", { count: landing.stats.lessons })] : []),
      ...(landing.stats.files > 0 ? [l("meta.files", { count: landing.stats.files })] : [])] };
  // The footer keeps the page's existing access step: a course the person has continues, a download they have lists its files above, a free item enrols or
  // gets (or signs in first), and a priced item offers nothing while selling is closed (no switched-off button).
  const phoneAction = done
    ? <Button asChild className="min-h-11 w-full"><Link href={done.href}><BookOpen aria-hidden="true" />{p(done.started ? "continue" : "open")}</Link></Button>
    : content ? <p className="text-sm text-muted-foreground">{t("owned")}</p>
      : paid ? null
        : <EnrolButton slug={slug} kind={kind} signedIn={Boolean(session)} signInHref={signIn} />;
  const lead = done ? <div className="space-y-1.5"><p className="text-sm font-medium tabular-nums">{t("percentComplete", { percent: done.percent })}</p>
    <Progress value={done.percent} aria-label={t("percentComplete", { percent: done.percent })} />
    {after && <NextCourseLink slug={after.slug} title={after.title} label={t("nextCourse")} />}</div> : undefined;
  const phone = <PhoneProductPage data={data} action={phoneAction} lead={lead} reviewForm={reviewForm}
    body={landing.body ? <RichTextView format="doc" doc={landing.body} className="min-h-0! text-base" /> : undefined}
    files={kind === "download" && content ? <section aria-labelledby="catalog-phone-files" className="space-y-3"><h2 id="catalog-phone-files" className="text-base font-medium">{t("files")}</h2>
      <DownloadList slug={slug} files={content.files} /></section> : undefined} />;
  return <DiscoverFrame signedIn={Boolean(session)} tab={mine ? "library" : "discover"} brand={brand} pageHeader={<LandingNav host={landing.host} signInHref={session ? null : signIn} />}
    headerClassName="max-lg:hidden" mainClassName="pt-1 pb-0 lg:py-16" footerClassName="max-lg:hidden"
    footer={<div className="flex flex-wrap items-center justify-between gap-3"><p className="font-medium text-foreground">{l("footer.creator", { host: landing.host })}</p><p>{l("byHost", { host: landing.host })}</p></div>}>
    <ViewportSwitch phone={phone} desktop={page} />
  </DiscoverFrame>;
}

/** Where a learner continues and how far they are: the share of published lessons done and the next lesson (or the first). */
function progressOf(slug: string, lessons: { id: string }[], completed: string[]) {
  const done = lessons.filter((lesson) => completed.includes(lesson.id)).length, next = continueLesson(lessons, completed);
  return { done, total: lessons.length, percent: percentComplete(done, lessons.length), started: done > 0, href: `/courses/${slug}/learn${next ? `?lesson=${next}` : ""}` };
}

/** The enrolled learner's stored progress: a percentage of published lessons and a link to where they left off (or to the first lesson). */
async function CourseProgress({ slug, lessons, completed, after }: { slug: string; lessons: { id: string }[]; completed: string[]; after: { slug: string; title: string } | null }) {
  const t = await getTranslations("CatalogPublic");
  const done = lessons.filter((lesson) => completed.includes(lesson.id)).length, percent = percentComplete(done, lessons.length);
  const next = continueLesson(lessons, completed), href = `/courses/${slug}/learn${next ? `?lesson=${next}` : ""}`;
  return <>
    <p className="text-sm text-muted-foreground">{t("enrolled")}</p>
    <div className="space-y-2"><Progress value={percent} aria-label={t("percentComplete", { percent })} />
      <p className="text-sm font-medium tabular-nums">{t("percentComplete", { percent })}</p></div>
    <Button asChild className="min-h-11 w-full"><Link href={href}><BookOpen aria-hidden="true" />{t(done > 0 ? "continue" : "start")}</Link></Button>
    <Button asChild variant="outline" className="min-h-11 w-full"><Link href="/account/notes" prefetch={false}>{t("myNotes")}</Link></Button>
    {after && <NextCourseLink slug={after.slug} title={after.title} label={t("nextCourse")} />}
  </>;
}

/** The one course offered after this one: a plain link to its page. */
function NextCourseLink({ slug, title, label }: { slug: string; title: string; label: string }) {
  return <Link href={`/courses/${slug}`} prefetch={false} data-next-course-offer="" className="flex min-h-14 flex-col justify-center rounded-xl border bg-card px-4 py-2 shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
    <span className="text-xs text-muted-foreground">{label}</span><span className="flex items-center justify-between gap-2 text-sm font-medium"><span className="min-w-0 truncate">{title}</span><ArrowRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" /></span></Link>;
}
