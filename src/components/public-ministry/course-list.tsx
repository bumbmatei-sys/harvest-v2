/** Harvest-owned, the Events list's parts (no drawing of its own): the public list of courses and products with the shared phone header. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BookOpen, Share } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { BioCatalog } from "@/components/link-in-bio/blocks/bio-catalog";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PublicSheetPage } from "@/components/public-sheet-page";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import type { BioCatalogCard } from "@/lib/link-in-bio";
import { goUp } from "@/lib/go-up";

export function CourseList({ handle, name, link, items }: { handle: string; name: string; /** The list's full address, for Share. */ link: string; items: BioCatalogCard[] }) {
  const t = useTranslations("LinkInBio.public"), tm = useTranslations("PublicMinistry"), router = useRouter(), [sharing, setSharing] = useState(false);
  return <div className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto w-full max-w-3xl pb-10">
      <PublicSheetPage title={t("catalogLabel")} backLabel={tm("back")} onBack={() => goUp(router, `/@${encodeURIComponent(handle)}`)}
        action={<PhoneRoundButton label={t("share")} data-courses-share="" onClick={() => setSharing(true)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}>
        <main id="main-content">
          <h1 className="sr-only">{name}</h1>
          {items.length ? <BioCatalog title="" handle={handle} items={items} preview={false} headingLevel={1} />
            : <EmptyState icon={BookOpen} title={t("noCourses")} headingLevel={2} solid />}
        </main>
      </PublicSheetPage>
    </div>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={name} />
  </div>;
}
