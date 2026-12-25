/** Harvest-owned, from the drawings of 24 Dec 2026: one article's cover, title, date and reading time. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useAppBase } from "@/components/public-ministry/app-base";
import { CardPicture } from "@/components/cards/card-parts";
import type { BioArticle } from "@/lib/link-in-bio";

export const articleCover = (blog: string, post: BioArticle, app = "") => post.coverId && blog ? `${app}/blog/${blog}/images/${post.coverId}` : null;

/** "Dec 18 · 4 min". The date is the reader's own, so it is written after the page runs. */
export function useArticleLine() {
  const t = useTranslations("LinkInBio.public"), format = useFormatter();
  // A mission report says what it is and how many photos it holds, instead of its date and reading time.
  return (post: BioArticle) => post.photos ? t("missionReport", { count: post.photos }) : [format.dateTime(new Date(post.publishedAt), { month: "short", day: "numeric" }), post.minutes ? t("readingTime", { count: post.minutes }) : ""].filter(Boolean).join(" · ");
}

export function ArticleRowBody({ blog, post }: { blog: string; post: BioArticle }) {
  const line = useArticleLine(), app = useAppBase();
  return <><CardPicture picture={articleCover(blog, post, app)} seed={post.slug} className="h-16 w-22 shrink-0 rounded-xl" />
    <span className="min-w-0 flex-1 text-start"><span className="line-clamp-2 text-[15px] leading-snug font-semibold break-words">{post.title}</span>
      <span className="block truncate text-[13px] text-muted-foreground" suppressHydrationWarning>{line(post)}</span></span></>;
}
