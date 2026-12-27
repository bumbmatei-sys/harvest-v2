/** Harvest-owned, from the drawings of 24 Dec 2026: the public article list with the phone header, the newest as a big card and the rest as rows. */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Share } from "lucide-react";
import { BioArticles } from "@/components/link-in-bio/blocks/bio-articles";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PublicSheetPage } from "@/components/public-sheet-page";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import { Button } from "@/components/ui/button";
import { chipLook, chipLookOn } from "@/components/ui/chip-look";
import { articleKinds, blogPath, type ArticleKind } from "@/lib/blog";
import type { BioArticle } from "@/lib/link-in-bio";
import { cn } from "@/lib/utils";
import { goUp } from "@/lib/go-up";

export function BlogArticleList({ handle, page, title, intro, link, posts, kind, both }: { handle: string; /** The ministry's published page address, which is not the blog's. */ page: string | null;
  title: string; intro: string | null; /** The list's full address, for Share. */ link: string; posts: BioArticle[]; kind?: ArticleKind; /** Both kinds are public: the chips show. */ both: boolean }) {
  const t = useTranslations("Blog.public"), router = useRouter(), [sharing, setSharing] = useState(false);
  return <div className="-mx-4 lg:-mx-6">
    <PublicSheetPage title={t("articles")} backLabel={t("back")} onBack={page ? () => goUp(router, `/@${encodeURIComponent(page)}`) : undefined}
      action={<PhoneRoundButton label={t("share")} data-blog-share="" onClick={() => setSharing(true)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}>
      <div className="@container space-y-3">
        {intro && <p className="px-1 text-center text-sm text-muted-foreground" data-blog-intro>{intro}</p>}
        {(both || kind) && <nav aria-label={t("show")} className="flex flex-wrap justify-center gap-2" data-blog-kinds>
          {([undefined, ...articleKinds] as const).map((id) => <Button key={id ?? "all"} asChild variant="outline" className={cn("min-h-11", chipLook, kind === id && chipLookOn)}>
            <Link href={id ? `${blogPath(handle)}?show=${id}` : blogPath(handle)} aria-current={kind === id ? "page" : undefined}>{t(`kinds.${id ?? "all"}`)}</Link></Button>)}
        </nav>}
        <BioArticles title="" blog={handle} posts={posts} seeAll={false} headingLevel={1} marked beside="@2xl" /></div>
    </PublicSheetPage>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={title} />
  </div>;
}
