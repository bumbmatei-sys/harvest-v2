/** Harvest-owned composition of the founder-approved course page drawing (docs/design/reference/learning), one tree for phone and computer. It uses the
 * installed shadcn Accordion, Avatar and Button, the landing's kit-derived review pieces and the shared landscape; no kit code of its own. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { AlignLeft, Check, ChevronRight, Play } from "lucide-react";
import { CalmCover } from "@/components/cards/calm-cover";
import { CoverImage } from "@/components/cards/cover-image";
import { LandingReviews } from "@/components/catalog/landing/landing-reviews";
import UserAvatar from "@/components/user-avatar";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import type { PublicLanding } from "@/lib/catalog-landing";
import { publicCoverSrc, publicPath } from "@/lib/catalog";
import type { OutlineLesson } from "@/server/catalog-landing";
import type { DiscoverCard } from "@/server/discover/public";
import { Stars } from "../landing/landing-review-card";
import { HeroPictures } from "./hero-pictures";
import { ScrollHeader } from "./scroll-header";
import { CourseBackButton, CourseShareButton } from "./share-button";

export const card = "bg-card shadow-soft rounded-2xl";
const ministryLink = "rounded-sm outline-none underline-offset-4 hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50";

function Picture({ src, seed, className, cover }: { src: string | null; /** The course's address: it picks the landscape shown without a photo. */ seed: string; className: string; /** The course's own cover. */ cover?: boolean }) {
  return <div className={`relative overflow-hidden bg-muted ${className}`}>
    {src
      ? <CoverImage seed={seed} src={src} className="absolute inset-0 size-full object-cover" {...(cover ? { "data-catalog-cover-image": "" } : {})} />
      : <CalmCover seed={seed} className="absolute inset-0" />}
  </div>;
}

export function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return <h2 id={id} className="mb-3 text-lg font-semibold tracking-tight">{children}</h2>;
}

/** What follows the thing itself on a course's and a product's page: the author, about, included, reviews, questions, the closing words and more from them. */
export function PageSections({ slug, landing, more, reviewForm, aboutPhoto, teacher, quietReviews, moreClassName }: { /** The product page draws its own "More from" on a computer. */ moreClassName?: string; /** Until someone has reviewed, no Reviews part: only the form, for who may write one. */ quietReviews?: boolean; slug: string; landing: PublicLanding; more: DiscoverCard[]; reviewForm?: React.ReactNode;
  /** The about card shows its photo (not when the cover already swipes to it). */ aboutPhoto: boolean; /** The heading over the chosen author; a course calls them its teacher. */ teacher?: { heading: string; line: string } }) {
  const t = useTranslations("CoursePage"), l = useTranslations("CatalogLanding");
  const author = landing.shownAuthor ?? null, about = landing.about, hasAbout = Boolean(about.heading || about.body || about.photo);
  const heading = teacher?.heading ?? t("teacher"), line = teacher?.line ?? t("teacherAt", { name: landing.host });
  return <>
        {author && <section aria-labelledby="course-teacher">
          <Heading id="course-teacher">{heading}</Heading>
          <Link href={author.href} prefetch={false} className={`${card} flex min-h-16 items-center gap-3 p-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50`} data-course-teacher="">
            <UserAvatar name={author.name} image={author.photoSrc} colored className="size-12 [&_[data-slot=avatar-fallback]]:text-[19px] [&_[data-slot=avatar-fallback]]:font-bold" />
            <span className="min-w-0 flex-1"><span className="block truncate font-medium">{author.name}</span><span className="block truncate text-xs text-muted-foreground">{author.line || line}</span></span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </Link>
        </section>}
        {hasAbout && <section aria-labelledby="course-about" data-course-about="" className={`${card} space-y-3 p-4`}>
          {about.photo && aboutPhoto && <Picture seed={slug} src={`/api/catalog/${slug}/photo`} className="aspect-4/3 rounded-xl" />}
          <h2 id="course-about" className="text-lg font-semibold tracking-tight">{about.heading || landing.host}</h2>
          {about.body && <p className="text-sm whitespace-pre-line text-muted-foreground">{about.body}</p>}
        </section>}
        {landing.included.length > 0 && <section aria-labelledby="course-included">
          <Heading id="course-included">{t("included")}</Heading>
          <ul className={`${card} space-y-3 p-4`}>{landing.included.map((item, index) => <li key={index} className="flex items-start gap-3 text-sm"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" /><span className="min-w-0 break-words">{item}</span></li>)}</ul>
        </section>}
        {quietReviews && landing.reviews.length === 0 ? reviewForm : <LandingReviews compact reviews={landing.reviews} rating={landing.rating} form={reviewForm} />}
        {landing.faq.length > 0 && <section aria-labelledby="course-questions">
          <Heading id="course-questions">{l("faq.title")}</Heading>
          <Accordion type="single" collapsible defaultValue="q-0" className={`${card} px-4`}>
            {landing.faq.map((entry, index) => <AccordionItem key={index} value={`q-${index}`}>
              <AccordionTrigger className="min-h-11 items-center py-3 text-sm hover:no-underline">{entry.question}</AccordionTrigger>
              <AccordionContent><p className="text-sm whitespace-pre-line text-muted-foreground">{entry.answer}</p></AccordionContent>
            </AccordionItem>)}
          </Accordion>
        </section>}
        {landing.cta.quote && <blockquote className={`${card} p-4 text-sm text-pretty italic`}>{landing.cta.quote}</blockquote>}
        {more.length > 0 && <section aria-labelledby="course-more" className={moreClassName}>
          <Heading id="course-more">{t("more", { name: landing.host })}</Heading>
          <ul className={`${card} divide-y px-3`} data-course-more="">
            {more.map((entry) => <li key={entry.id}><Link href={entry.type === "community" ? `/communities/${entry.slug}` : publicPath(entry.type === "course" ? "course" : "download", entry.slug)} prefetch={false} className="flex min-h-16 items-center gap-3 py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <Picture seed={entry.slug} src={entry.coverUrl ?? null} className="size-12 shrink-0 rounded-xl" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{entry.name}</span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
            </Link></li>)}
          </ul>
        </section>}
  </>;
}

export type CoursePageProps = {
  slug: string; landing: PublicLanding; lessons: OutlineLesson[]; hasCover: boolean; price: "free" | "closed" | "mine"; more: DiscoverCard[];
  link: string; backHref: string; reviewForm?: React.ReactNode;
  /** The one action: start, continue, or the line that paid courses are not open. Drawn twice, once per width. */ action: React.ReactNode;
  progress?: React.ReactNode;
  /** Save, where the course is listed in Discover. */ save?: React.ReactNode;
};

export async function CoursePage({ slug, landing, lessons, hasCover, price, more, link, backHref, reviewForm, action, progress, save }: CoursePageProps) {
  const t = await getTranslations("CoursePage"), l = await getTranslations("CatalogLanding");
  const cover = hasCover ? publicCoverSrc(slug) : null;
  const pictures = [...(cover ? [cover] : []), ...(landing.about.photo ? [`/api/catalog/${slug}/photo`] : [])];
  const minutes = lessons.length > 0 && lessons.every((lesson) => lesson.minutes !== null) ? lessons.reduce((sum, lesson) => sum + (lesson.minutes ?? 0), 0) : null;
  const rating = landing.rating.average;
  const facts = [
    ...(lessons.length ? [{ value: String(lessons.length), label: t("factLessons", { count: lessons.length }) }] : []),
    ...(minutes ? [{ value: t("minutes", { count: minutes }), label: t("factTotal") }] : []),
    ...(rating !== null ? [{ value: rating.toFixed(1), label: l("meta.reviews", { count: landing.rating.count }) }] : []),
  ];
  const videos = lessons.filter((lesson) => lesson.video).length;
  const checks = [
    ...(lessons.length ? [minutes ? t("checkLessonsMinutes", { count: lessons.length, minutes }) : l("meta.lessons", { count: lessons.length })] : []),
    ...(videos && videos < lessons.length ? [t("checkVideosTexts")] : videos ? [t("checkVideos")] : lessons.length ? [t("checkTexts")] : []),
    t("checkNotes"), t("checkDevices"),
  ];
  // The ministry's own page. The server fills `author` only with the chosen author's own yes; until then the ministry's name is plain words.
  const ministryHref = landing.author ? `/creators/${landing.author.tenantId}` : null;
  const intro = landing.subtitle || landing.summary;

  return <div className="min-w-0 pb-[calc(6.25rem+env(safe-area-inset-bottom))] lg:pb-0" data-slot="catalog-landing" data-course-page="">
    <ScrollHeader title={landing.title} back={t("back")} share={t("share")} shareTitle={t("shareTitle")} link={link} fallback={backHref} />
    <div className="relative max-lg:-mx-4 max-lg:-mt-[calc(0.25rem+env(safe-area-inset-top))]">
      {pictures.length > 1 ? <HeroPictures images={pictures} seed={slug} className="h-72 lg:h-80 lg:rounded-3xl" /> : <Picture cover seed={slug} src={cover} className="h-72 lg:h-80 lg:rounded-3xl" />}
      <div className="absolute inset-x-4 top-[calc(0.75rem+env(safe-area-inset-top))] z-10 flex justify-between lg:hidden">
        <CourseBackButton label={t("back")} fallback={backHref} />
        <CourseShareButton round link={link} title={t("shareTitle")} label={t("share")} />
      </div>
    </div>
    <div className="relative z-10 grid min-w-0 gap-8 max-lg:-mx-4 max-lg:-mt-6 max-lg:rounded-t-3xl max-lg:bg-background max-lg:px-4 max-lg:pt-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-12 lg:px-10 lg:pt-8">
      <div className="min-w-0 space-y-8">
        <header className="space-y-3">
          <div className="hidden items-center gap-3 lg:flex">
            {/* Large bold initials: white on the shared colours is readable at that size. */}
            <UserAvatar name={landing.host} colored className="size-11 [&_[data-slot=avatar-fallback]]:text-[19px] [&_[data-slot=avatar-fallback]]:font-bold" />
            <div><p className="text-sm font-semibold">{ministryHref ? <Link href={ministryHref} prefetch={false} className={ministryLink}>{landing.host}</Link> : landing.host}</p><p className="text-xs text-muted-foreground">{t("course")}</p></div>
          </div>
          <h1 data-phone-keep="" className="text-2xl font-semibold tracking-tight text-balance break-words lg:text-4xl">{landing.title}</h1>
          <p data-phone-keep="" className="text-muted-foreground lg:hidden" data-course-by="">{ministryHref
            ? <Link href={ministryHref} prefetch={false} className={`-my-2.5 inline-flex min-h-11 items-center ${ministryLink}`}>{t("byMinistry", { name: landing.host })}</Link> : t("byMinistry", { name: landing.host })}</p>
          {rating !== null && <div className="hidden items-center gap-2 text-sm text-muted-foreground lg:flex"><Stars value={rating} />{l("meta.ratingLine", { average: rating.toFixed(1), count: landing.rating.count })}</div>}
          {facts.length > 0 && <ul className="flex gap-3 lg:hidden" data-course-facts="">
            {facts.map((fact) => <li key={fact.label} className={`${card} min-w-0 flex-1 px-2 py-3 text-center`}><span className="block text-lg font-semibold tabular-nums">{fact.value}</span><span className="block text-xs text-muted-foreground">{fact.label}</span></li>)}
          </ul>}
          {intro && <p className="leading-relaxed text-pretty">{intro}</p>}
          {progress}
        </header>
        {landing.body && <section aria-label={t("about")} className="min-w-0"><RichTextView format="doc" doc={landing.body} className="min-h-0! text-base" /></section>}
        {lessons.length > 0 && <section aria-labelledby="course-lessons">
          <Heading id="course-lessons">{t("lessons")}</Heading>
          <ul className={`${card} divide-y px-3`} data-course-lessons="">
            {lessons.map((lesson, index) => <li key={index} className="flex min-h-16 items-center gap-3 py-2.5">
              <span aria-hidden="true" className={`flex size-10 shrink-0 items-center justify-center rounded-xl text-[var(--hv-tile-fg)] ${lesson.video ? "bg-[var(--hv-tile-rose)]" : "bg-[var(--hv-tile-blue)]"}`}>
                {lesson.video ? <Play className="size-4 fill-current" /> : <AlignLeft className="size-4" />}</span>
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{lesson.title}</span>
                <span className="block text-xs text-muted-foreground">{lesson.minutes ? t(lesson.video ? "videoMinutes" : "textMinutes", { count: lesson.minutes }) : t(lesson.video ? "video" : "text")}</span></span>
            </li>)}
          </ul>
        </section>}
        <PageSections slug={slug} landing={landing} more={more} reviewForm={reviewForm} aboutPhoto={pictures.length < 2} quietReviews />
      </div>
      <aside className="hidden lg:block">
        <div className={`${card} sticky top-6 -mt-40 overflow-hidden`} data-course-card="">
          <Picture seed={slug} src={cover} className="h-40" />
          <div className="space-y-4 p-5">
            <p className="text-2xl font-semibold">{price === "mine" ? t("mine") : price === "free" ? t("free") : t("closedTitle")}</p>
            <ul className="space-y-2">{checks.map((item) => <li key={item} className="flex items-start gap-2 text-sm"><Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{item}</li>)}</ul>
            {action}
            <div className={save ? "grid grid-cols-2 gap-3" : ""}>
              <CourseShareButton link={link} title={t("shareTitle")} label={t("share")} />
              {save}
            </div>
          </div>
        </div>
      </aside>
    </div>
    <div className="fixed inset-x-0 bottom-0 z-30 bg-background/95 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md [&_[data-slot=button]]:rounded-full lg:hidden" data-course-footer="">{action}</div>
  </div>;
}

