/** Harvest-owned, from the drawings of 24 Dec 2026: the newest article as a big card, the others as rows, and "See all". */
"use client";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { useAppBase } from "@/components/public-ministry/app-base";
import { CardPicture, wholeLink } from "@/components/cards/card-parts";
import { Card } from "@/components/ui/card";
import { ArticleRowBody, articleCover, PhotoMark, useArticleLine } from "@/components/link-in-bio/blocks/article-row";
import type { BioArticle } from "@/lib/link-in-bio";
import { cn } from "@/lib/utils";

const side = {
  "@2xl": { card: "@2xl:flex-row", picture: "@2xl:aspect-auto @2xl:min-h-48 @2xl:w-1/2 @2xl:shrink-0", words: "@2xl:self-center" },
  "@5xl": { card: "@5xl:flex-row", picture: "@5xl:aspect-auto @5xl:min-h-32 @5xl:w-2/5 @5xl:shrink-0", words: "@5xl:self-center" },
};

export function BioArticles({ title, blog, posts, seeAll, preview = false, onOpen, headingLevel = 2, marked = false, beside = "@5xl" }: {
  title: string; blog: string; posts: BioArticle[]; seeAll: boolean; preview?: boolean; onOpen?: (event: React.MouseEvent) => void; headingLevel?: 1 | 2; /** The article list page marks each item, as its cards always were. */ marked?: boolean; /** The container width from which the big card puts the picture beside the words. */ beside?: keyof typeof side;
}) {
  const t = useTranslations("LinkInBio.public"), line = useArticleLine(), app = useAppBase();
  const [first, ...rest] = posts;
  if (!first) return null;
  const Title = `h${headingLevel + 1}` as "h2" | "h3";
  const mark = marked ? { "data-blog-card": "" } : {};
  const link = (post: BioArticle) => ({ href: `${app}/blog/${blog}/${post.slug}`, onClick: onOpen, tabIndex: preview ? -1 : undefined });
  return <section aria-label={title || t("articlesLabel")} className="space-y-2.5" data-bio-articles>
    {(title || seeAll) && <div className="flex items-center justify-between gap-3 px-1">
      {title ? <h2 className="min-w-0 truncate text-[15px] font-bold">{title}</h2> : <span />}
      {seeAll && <a href={`${app}/blog/${blog}`} onClick={preview ? (event) => event.preventDefault() : undefined} tabIndex={preview ? -1 : undefined} data-bio-see-all=""
        className="-my-3 inline-flex min-h-11 items-center gap-1 rounded-md text-[13px] font-semibold text-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">{t("seeAll")}<ChevronRight className="size-4" aria-hidden="true" /></a>}
    </div>}
    <div {...mark}><a {...link(first)} className={cn("block rounded-xl", wholeLink)} data-bio-article="feature">
      <Card className={cn("gap-0 overflow-hidden border-0 py-0", side[beside].card)}>
        <div className={cn("relative aspect-[15/8]", side[beside].picture)}><CardPicture picture={articleCover(blog, first, app)} seed={first.slug} className="size-full" /><PhotoMark post={first} /></div>
        <div className={cn("min-w-0 px-4 py-3", side[beside].words)}>
          <Title className="text-[17px] leading-snug font-bold break-words">{first.title}</Title>
          {first.excerpt && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{first.excerpt}</p>}
          <p className="mt-1.5 text-[13px] text-muted-foreground" suppressHydrationWarning>{[first.writer, line(first)].filter(Boolean).join(" · ")}</p>
        </div>
      </Card>
    </a></div>
    {rest.length > 0 && <Card className="gap-0 border-0 py-0"><ul className="divide-y px-3">{rest.map((post) => <li key={post.slug} {...mark}>
      <a {...link(post)} className="flex min-h-14 items-center gap-3 rounded-lg py-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50" data-bio-article="row"><ArticleRowBody blog={blog} post={post} /></a>
    </li>)}</ul></Card>}
  </section>;
}
