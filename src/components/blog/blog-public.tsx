/** Blog index header layout reference: Shadcn UI Kit item changelog2 (premium, founder-approved 27 Nov 2026), used as a layout reference only; Harvest code, theme tokens and catalogue copy. Notes: docs/ui-sources.md. */
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, Newspaper, Rss } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { BlogArticleCard } from "@/components/blog/blog-card";
import { Moment } from "@/components/reader-zone";
import { blogPath, type BlogCard, type BlogIndexView } from "@/lib/blog";
import { absoluteUrl, blogImagePath } from "@/server/blog-public";
import { BlogArticleList } from "@/components/blog/blog-article-list";

/** The cards of a list, with the picture through the blog's public picture address. */
export async function BlogCards({ handle, cards, headingLevel = 2 }: { handle: string; cards: BlogCard[]; headingLevel?: 2 | 3 }) {
  const t = await getTranslations("Blog.public");
  return <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3" data-blog-cards>{cards.map((card) => <li key={card.slug} className="flex">
    <BlogArticleCard className="w-full" headingLevel={headingLevel} card={{ href: blogPath(handle, card.slug), title: card.title, excerpt: card.excerpt, date: <Moment at={card.publishedAt} options={{ dateStyle: "medium" }} />,
      dateTime: card.publishedAt, minutes: card.readingMinutes ? t("minutes", { count: card.readingMinutes }) : undefined, coverUrl: card.coverId ? blogImagePath(handle, card.coverId) : null }} />
  </li>)}</ul>;
}

/** The public index: title, intro and the feed link, then the cards and page links, or the empty state. */
export async function BlogIndex({ view, pageAddress }: { view: BlogIndexView; /** The ministry's published page, for "back". */ pageAddress: string | null }) {
  const t = await getTranslations("Blog.public");
  const page = (n: number) => { const query = [view.kind ? `show=${view.kind}` : "", n > 1 ? `page=${n}` : ""].filter(Boolean).join("&"); return query ? `${blogPath(view.handle)}?${query}` : blogPath(view.handle); };
  return <div className="mx-auto w-full max-w-3xl space-y-4" data-blog-index>
    {/* The page's name for a reader of the outline and for search; the bar above says Articles. */}
    <h1 className="sr-only">{view.title}</h1>
    {view.posts.length === 0 && !view.kind ? <div className="space-y-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">{view.intro && <p className="text-center text-sm text-muted-foreground" data-blog-intro>{view.intro}</p>}
      <EmptyState illustration="emptyFiles" icon={Newspaper} title={t("emptyTitle")} description={t("emptyBody")} headingLevel={2} solid /></div>
      : <BlogArticleList handle={view.handle} page={pageAddress} title={view.title} intro={view.intro} link={absoluteUrl(blogPath(view.handle)) ?? blogPath(view.handle)}
        posts={view.posts.map((card) => ({ slug: card.slug, title: card.title, excerpt: card.excerpt, publishedAt: card.publishedAt, coverId: card.coverId, minutes: card.readingMinutes, writer: card.writer ?? undefined, photos: card.photos, report: card.report }))} kind={view.kind} both={Boolean(view.reports && view.articles)} />}
    <p className="flex justify-end"><a href={`${blogPath(view.handle)}/rss.xml`} type="application/rss+xml" className="inline-flex min-h-11 items-center gap-2 rounded-md px-1 text-[13px] text-muted-foreground outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"><Rss aria-hidden="true" className="size-4" />{t("rss")}</a></p>
    {view.pages > 1 && <nav aria-label={t("pagination")} className="flex flex-wrap items-center justify-between gap-3">
      {view.page > 1 ? <Button asChild variant="outline" className="min-h-11"><Link href={page(view.page - 1)} rel="prev"><ChevronLeft aria-hidden="true" />{t("previous")}</Link></Button> : <span />}
      <p className="text-sm text-muted-foreground" aria-current="page">{t("pageOf", { page: view.page, pages: view.pages })}</p>
      {view.page < view.pages ? <Button asChild variant="outline" className="min-h-11"><Link href={page(view.page + 1)} rel="next">{t("next")}<ChevronRight aria-hidden="true" /></Link></Button> : <span />}
    </nav>}
  </div>;
}
