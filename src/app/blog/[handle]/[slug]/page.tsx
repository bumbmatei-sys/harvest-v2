import "@/components/docs/docs-prose.css";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronLeft, MapPin } from "lucide-react";
import { getDb } from "@/db/client";
import { PublicFrame } from "@/components/connect/public-frame";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { CalmCover } from "@/components/cards/calm-cover";
import { FollowSystemTheme } from "@/components/theme-controls";
import { Item, ItemContent, ItemDescription, ItemTitle } from "@/components/ui/item";
import { ArticleShare } from "@/components/blog/article-share";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { initials } from "@/lib/volunteer-roster-ui";
import { blogEnabled } from "@/server/blog-mode";
import { blogHeart, publicBlogMinistry, publicBlogPost, publicPageForBlog } from "@/server/blog";
import { lookupPublicBio } from "@/server/link-in-bio";
import { ministryModel } from "@/server/public-ministry";
import { MinistryHost } from "@/components/public-ministry/ministry-host";
import { absoluteUrl, blogImagePath, blogPageCharge } from "@/server/blog-public";
import { articleBlocksImageIds, isArticleBlocksEnvelope, renderArticleBlocks, scopeArticleBlocksCss } from "@/lib/article-blocks";
import { aroundAlbum, blogPath } from "@/lib/blog";
import { publicBlogAlbum } from "@/server/blog-album";
import { ArticleAlbum } from "@/components/blog/article-album";
import { ArticleHeart } from "@/components/blog/article-heart";
import { optionalSession } from "@/server/page-session";

// One published article. Draft, scheduled, unpublished and unknown articles all answer the same 404; no draft text reaches the metadata.
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ handle: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  if (!blogEnabled() || (await blogPageCharge()).limited) return { robots: { index: false, follow: false } };
  const { handle, slug } = await params, view = await publicBlogPost(getDb(), handle, slug);
  if (!view) return { title: "Not found", robots: { index: false, follow: false } };
  const title = view.seoTitle ?? view.title, description = view.seoDescription ?? (view.excerpt || undefined), url = absoluteUrl(blogPath(view.blog.handle, view.slug));
  const picture = view.shareId ?? view.coverId, image = picture ? absoluteUrl(blogImagePath(view.blog.handle, picture)) : undefined;
  return { title, description, alternates: { canonical: url, types: { "application/rss+xml": [{ url: absoluteUrl(`${blogPath(view.blog.handle)}/rss.xml`) ?? `${blogPath(view.blog.handle)}/rss.xml`, title: view.blog.title }] } },
    openGraph: { type: "article", title, description, url, siteName: view.blog.title, publishedTime: view.publishedAt, modifiedTime: view.updatedAt, ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: image ? "summary_large_image" : "summary", title, description, ...(image ? { images: [image] } : {}) } };
}

export default async function BlogArticlePage({ params }: Props) {
  if (!blogEnabled()) notFound();
  const t = await getTranslations("Blog.public");
  if ((await blogPageCharge()).limited) return <PublicFrame personal notice={false}><p role="status" className="text-sm text-muted-foreground">{t("busy")}</p></PublicFrame>;
  const { handle, slug } = await params, view = await publicBlogPost(getDb(), handle, slug);
  if (!view) notFound();
  const album = await publicBlogAlbum(getDb(), handle, slug), text = isArticleBlocksEnvelope(view.body) ? null : aroundAlbum(view.body), photos = album?.photos ?? [];
  const session = await optionalSession().catch(() => null);
  const hearts = await blogHeart(getDb(), handle, slug, session?.user.id ?? null);
  const blog = view.blog, minutes = view.readingMinutes > 0 ? t("minutes", { count: view.readingMinutes }) : null;
  const skip = (await getTranslations("Connect"))("skipToContent");
  // Whose article this is: as on the ministry's public page where that is published, else its name and public logo, with no link.
  // The lookup, not the page's own loader: reading an article is not a visit of the link page and must not count as one.
  const page = await publicPageForBlog(getDb(), blog.handle), bio = page ? await lookupPublicBio(getDb(), page) : null;
  const ministry = page && bio ? ministryModel(bio, page, { giveHref: null }) : null;
  const own = ministry ? null : await publicBlogMinistry(getDb(), blog.handle);
  const blockView = isArticleBlocksEnvelope(view.body) ? renderArticleBlocks(view.body.doc, {
    ministryName: ministry?.name ?? own?.name ?? blog.title,
    images: new Map(articleBlocksImageIds(view.body.doc).map((id) => [id, blogImagePath(blog.handle, id)])),
    allowBlogPaths: true,
    sentOn: new Date(view.publishedAt),
  }) : null;
  // What visitors read: no Harvest bar. On a phone the cover runs to the edges with the two round buttons on it and the article sits on it as a sheet.
  return <div className="min-h-dvh bg-background pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-card focus:p-3">{skip}</a>
    <main id="main-content" tabIndex={-1} className="pb-16 outline-none">
      <article data-blog-article>
        <div className="relative lg:mx-auto lg:max-w-5xl lg:px-6 lg:pt-6">
          <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-3 px-4 pt-[calc(1rem+env(safe-area-inset-top))] lg:static lg:mb-6 lg:px-0 lg:pt-0">
            <Link href={blogPath(blog.handle)} className="inline-flex size-11 items-center justify-center rounded-full bg-secondary text-secondary-foreground shadow-soft outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:size-auto lg:min-h-11 lg:min-w-0 lg:rounded-md lg:bg-transparent lg:text-base lg:font-semibold lg:text-foreground lg:shadow-none">
              <ChevronLeft className="size-5 shrink-0 lg:hidden" aria-hidden="true" /><span className="sr-only lg:hidden">{t("backToBlog", { blog: blog.title })}</span><span className="hidden truncate lg:inline">{blog.title}</span></Link>
            <ArticleShare title={view.title} />
          </div>
          <div className="h-72 w-full overflow-hidden lg:aspect-[21/9] lg:h-auto lg:rounded-2xl" data-blog-cover>
            {view.coverId
              // eslint-disable-next-line @next/next/no-img-element -- a short signed redirect from the server, not optimisable
              ? <img src={blogImagePath(blog.handle, view.coverId)} alt="" className="size-full object-cover" />
              : <CalmCover seed={view.slug} />}
          </div>
        </div>
        <div className="relative -mt-8 rounded-t-3xl bg-background px-4 pt-6 lg:mt-8 lg:rounded-none lg:px-6 lg:pt-0">
          <div className="mx-auto max-w-[700px] space-y-6">
            <header className="space-y-4">
              <MinistryHost name={ministry?.name ?? own?.name ?? blog.title} logoUrl={ministry ? ministry.logoUrl : own?.picture ? `${blogPath(blog.handle)}/images/ministry` : null} href={ministry ? `/@${encodeURIComponent(ministry.handle)}` : undefined} />
              <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl">{view.title}</h1>
              {view.summary && <p className="text-pretty text-lg text-muted-foreground">{view.summary}</p>}
              {(view.writer || minutes) && <div className="flex min-w-0 items-center gap-3 text-sm" data-blog-byline>
                {view.writer && <><Avatar aria-hidden="true" className="size-9"><AvatarFallback className="bg-primary text-xs font-semibold text-primary-foreground">{initials(view.writer)}</AvatarFallback></Avatar>
                  <span className="min-w-0 truncate font-semibold">{view.writer}</span></>}
                {minutes && <span className="shrink-0 text-muted-foreground">{minutes}</span>}
              </div>}
              {album?.project && <p className="inline-flex max-w-full items-center gap-2 rounded-2xl bg-secondary px-3 py-1.5 text-sm font-semibold text-secondary-foreground" data-blog-project><MapPin aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{album.project}</span></p>}
            </header>
            {blockView ? <>
              <div className="min-w-0 overflow-hidden" data-blog-blocks>
                <style dangerouslySetInnerHTML={{ __html: scopeArticleBlocksCss(blockView.css, blockView.night) }} />
                <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} className="w-full table-fixed">
                  <tbody dangerouslySetInnerHTML={{ __html: blockView.bodyHtml }} />
                </table>
              </div>
              <ArticleAlbum photos={photos.map((photo) => ({ id: photo.id, src: blogImagePath(blog.handle, photo.id), caption: photo.caption }))} />
            </> : text && <>
              <RichTextView format="doc" doc={text.before} className="min-h-0! text-lg md:text-xl" imageSrc={(id) => blogImagePath(blog.handle, id)} />
              <ArticleAlbum photos={photos.map((photo) => ({ id: photo.id, src: blogImagePath(blog.handle, photo.id), caption: photo.caption }))} />
              {(text.after.content?.length ?? 0) > 0 && <RichTextView format="doc" doc={text.after} className="min-h-0! text-lg md:text-xl" imageSrc={(id) => blogImagePath(blog.handle, id)} />}
            </>}
            {hearts && <ArticleHeart path={`/api/public${blogPath(blog.handle, view.slug)}/heart`} initial={hearts} signedIn={Boolean(session)} signInHref={`/sign-in?next=${encodeURIComponent(blogPath(blog.handle, view.slug))}`} />}
            {view.closing && <Card data-blog-closing>
              <CardHeader><CardTitle><h2 className="text-xl">{view.closing.title}</h2></CardTitle>
                {view.closing.description && <CardDescription className="line-clamp-3 text-base">{view.closing.description}</CardDescription>}</CardHeader>
              <CardFooter><Button asChild className="h-12 w-full rounded-full text-base"><Link href={`/give/${view.closing.slug}`}>{t("give")}</Link></Button></CardFooter>
            </Card>}
          </div>
        </div>
      </article>
      {view.more.length > 0 && <section aria-labelledby="blog-more" className="mx-auto mt-10 max-w-[732px] space-y-3 px-4" data-blog-more>
        <h2 id="blog-more" className="text-lg font-semibold tracking-tight">{t("moreArticles")}</h2>
        <ul className="m-0 list-none space-y-3 p-0">{view.more.map((other) => <li key={other.slug}>
          <Item asChild variant="outline" className="flex-nowrap rounded-2xl bg-card p-3 shadow-soft">
            <Link href={blogPath(blog.handle, other.slug)}>
              <span className="size-18 shrink-0 overflow-hidden rounded-xl">{other.coverId
                // eslint-disable-next-line @next/next/no-img-element -- a short signed redirect from the server, not optimisable
                ? <img src={blogImagePath(blog.handle, other.coverId)} alt="" className="size-full object-cover" />
                : <CalmCover seed={other.slug} />}</span>
              <ItemContent className="min-w-0"><ItemTitle className="line-clamp-2 text-base"><h3>{other.title}</h3></ItemTitle>
                <ItemDescription>{other.writer && other.readingMinutes > 0 ? t("writerMinutes", { writer: other.writer, minutes: t("minutes", { count: other.readingMinutes }) })
                  : other.writer ?? (other.readingMinutes > 0 ? t("minutes", { count: other.readingMinutes }) : "")}</ItemDescription></ItemContent>
            </Link>
          </Item>
        </li>)}</ul>
      </section>}
    </main>
    <FollowSystemTheme />
  </div>;
}
