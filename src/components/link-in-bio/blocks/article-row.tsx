/** Harvest-owned, from the drawings of 24 Dec 2026: one article's cover, title, date and reading time. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { Images } from "lucide-react";
import { onDark } from "@/components/shared/photo-viewer";
import { useAppBase } from "@/components/public-ministry/app-base";
import { CardPicture } from "@/components/cards/card-parts";
import type { BioArticle } from "@/lib/link-in-bio";

export const articleCover = (blog: string, post: BioArticle, app = "") => post.coverId && blog ? `${app}/blog/${blog}/images/${post.coverId}` : null;

/** "Dec 18 · 4 min". The date is the reader's own, so it is written after the page runs. */
export function useArticleLine() {
  const t = useTranslations("LinkInBio.public"), format = useFormatter();
  return (post: BioArticle) => [format.dateTime(new Date(post.publishedAt), { month: "short", day: "numeric" }), post.minutes ? t("readingTime", { count: post.minutes }) : ""].filter(Boolean).join(" · ");
}

/** The small mark on a mission report's picture: how many photos it holds. */
export function PhotoMark({ post }: { post: BioArticle }) {
  const t = useTranslations("LinkInBio.public");
  if (!post.report || !post.photos) return null;
  return <span {...onDark} data-photo-mark="" className="theme-preview pointer-events-none absolute start-1 bottom-1 z-[1] inline-flex items-center gap-1 rounded-md bg-background/85 px-1.5 py-0.5 text-xs font-semibold text-foreground">
    <Images aria-hidden="true" className="size-3" /><span aria-hidden="true">{post.photos}</span><span className="sr-only">{t("missionReport", { count: post.photos })}</span></span>;
}

export function ArticleRowBody({ blog, post }: { blog: string; post: BioArticle }) {
  const line = useArticleLine(), app = useAppBase();
  return <><span className="relative shrink-0"><CardPicture picture={articleCover(blog, post, app)} seed={post.slug} className="h-16 w-22 rounded-xl" /><PhotoMark post={post} /></span>
    <span className="min-w-0 flex-1 text-start"><span className="line-clamp-2 text-[15px] leading-snug font-semibold break-words">{post.title}</span>
      <span className="block truncate text-[13px] text-muted-foreground" suppressHydrationWarning>{line(post)}</span></span></>;
}
