/** Harvest-owned, from the drawings of 24 Dec 2026: the public article list with the phone header, the newest as a big card and the rest as rows. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Share } from "lucide-react";
import { BioArticles } from "@/components/link-in-bio/blocks/bio-articles";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import type { BioArticle } from "@/lib/link-in-bio";

export function BlogArticleList({ handle, page, title, intro, link, posts }: { handle: string; /** The ministry's published page address, which is not the blog's. */ page: string | null;
  title: string; intro: string | null; /** The list's full address, for Share. */ link: string; posts: BioArticle[] }) {
  const t = useTranslations("Blog.public"), router = useRouter(), [sharing, setSharing] = useState(false);
  return <div className="-mx-4 pt-1 lg:-mx-6">
    <PhoneDetailHeader title={t("articles")} backLabel={t("back")} onBack={page ? () => router.push(`/@${encodeURIComponent(page)}`) : undefined}
      action={<PhoneRoundButton label={t("share")} data-blog-share="" onClick={() => setSharing(true)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>} />
    <div className="@container space-y-3 px-4 pt-2 lg:px-6">
      {intro && <p className="px-1 text-center text-sm text-muted-foreground" data-blog-intro>{intro}</p>}
      <BioArticles title="" blog={handle} posts={posts} seeAll={false} headingLevel={1} marked beside="@2xl" /></div>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={title} />
  </div>;
}
