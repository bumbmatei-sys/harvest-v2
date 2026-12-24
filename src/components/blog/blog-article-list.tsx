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

export function BlogArticleList({ handle, title, link, posts }: { handle: string; title: string; /** The list's full address, for Share. */ link: string; posts: BioArticle[] }) {
  const t = useTranslations("Blog.public"), router = useRouter(), [sharing, setSharing] = useState(false);
  return <div className="-mx-4 -mt-2 lg:-mx-6">
    <PhoneDetailHeader title={t("articles")} backLabel={t("back")} onBack={() => (window.history.length > 1 ? router.back() : router.push(`/@${encodeURIComponent(handle)}`))}
      action={<PhoneRoundButton label={t("share")} data-blog-share="" onClick={() => setSharing(true)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>} />
    <div className="px-4 pt-2 lg:px-6"><BioArticles title="" blog={handle} posts={posts} seeAll={false} headingLevel={1} marked /></div>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={title} />
  </div>;
}
