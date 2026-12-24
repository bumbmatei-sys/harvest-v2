import "@/components/docs/docs-prose.css";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { ArrowLeft } from "lucide-react";
import { getDb } from "@/db/client";
import { PublicFrame } from "@/components/connect/public-frame";
import { RichTextView } from "@/components/rich-text/rich-text-view";
import { BlogCards } from "@/components/blog/blog-public";
import { ArticleShare } from "@/components/blog/article-share";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { initials } from "@/lib/volunteer-roster-ui";
import { blogEnabled } from "@/server/blog-mode";
import { publicBlogPost } from "@/server/blog";
import { absoluteUrl, blogImagePath, blogPageCharge } from "@/server/blog-public";
import { blogPath } from "@/lib/blog";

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
  const format = await getFormatter(), blog = view.blog, date = format.dateTime(new Date(view.publishedAt), { dateStyle: "long" });
  return <PublicFrame personal notice={false}>
    <article className="space-y-8" data-blog-article>
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
        <Link href={blogPath(blog.handle)} className="inline-flex min-h-11 min-w-0 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline">
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" /><span className="truncate">{t("backToBlog", { blog: blog.title })}</span></Link>
        <ArticleShare title={view.title} />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- a short signed redirect from the server, not optimisable */}
      {view.coverId && <img src={blogImagePath(blog.handle, view.coverId)} alt="" className="mx-auto aspect-[16/9] w-full max-w-5xl rounded-2xl object-cover sm:aspect-[21/9]" />}
      <div className="mx-auto max-w-[700px] space-y-8">
        <header className="space-y-4">
          <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">{view.title}</h1>
          {view.excerpt && <p className="text-pretty text-lg text-muted-foreground">{view.excerpt}</p>}
          <div className="flex items-center gap-3" data-blog-byline>
            {view.writer && <Avatar className="size-11"><AvatarFallback>{initials(view.writer.name)}</AvatarFallback></Avatar>}
            <div className="min-w-0 text-sm">
              {view.writer && <p className="flex flex-wrap items-baseline gap-x-2"><span className="font-medium">{view.writer.name}</span>{view.writer.line && <span className="text-muted-foreground">{view.writer.line}</span>}</p>}
              <p className="flex flex-wrap gap-x-3 text-muted-foreground"><time dateTime={view.publishedAt}>{t("published", { date })}</time>
                {view.readingMinutes > 0 && <span>{t("minutes", { count: view.readingMinutes })}</span>}</p>
            </div>
          </div>
        </header>
        <RichTextView format="doc" doc={view.body} className="text-lg md:text-xl" imageSrc={(id) => blogImagePath(blog.handle, id)} />
        {view.closing && <Card data-blog-closing>
          <CardHeader><CardTitle><h2 className="text-xl">{view.closing.title}</h2></CardTitle>
            {view.closing.description && <CardDescription className="line-clamp-3 text-base">{view.closing.description}</CardDescription>}</CardHeader>
          <CardFooter><Button asChild className="min-h-11 w-full sm:w-auto"><Link href={`/give/${view.closing.slug}`}>{t("give")}</Link></Button></CardFooter>
        </Card>}
      </div>
    </article>
    {view.more.length > 0 && <section aria-labelledby="blog-more" className="mx-auto mt-16 max-w-5xl space-y-6 border-t pt-10" data-blog-more>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="blog-more" className="text-2xl font-semibold tracking-tight">{t("moreArticles")}</h2>
        <Link href={blogPath(blog.handle)} className="inline-flex min-h-11 items-center text-sm font-medium underline-offset-4 hover:underline">{t("allArticles")}</Link></div>
      <BlogCards handle={blog.handle} cards={view.more} headingLevel={3} />
    </section>}
  </PublicFrame>;
}
