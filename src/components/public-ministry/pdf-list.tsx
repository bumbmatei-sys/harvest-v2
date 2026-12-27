/** Harvest-owned, the Events list's parts (no drawing of its own): the public list of PDFs with the shared phone header. */
"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { FileText, Share } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { BioPdfs } from "@/components/link-in-bio/blocks/bio-pdfs";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PublicSheetPage } from "@/components/public-sheet-page";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import type { BioPdf } from "@/lib/link-in-bio";
import { goUp } from "@/lib/go-up";

export function PdfList({ handle, name, link, files }: { handle: string; name: string; /** The list's full address, for Share. */ link: string; files: BioPdf[] }) {
  const t = useTranslations("LinkInBio.public"), tm = useTranslations("PublicMinistry"), router = useRouter(), [sharing, setSharing] = useState(false);
  return <div className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto w-full max-w-3xl pb-10">
      <PublicSheetPage title={t("pdfsTitle")} backLabel={tm("back")} onBack={() => goUp(router, `/@${encodeURIComponent(handle)}`)}
        action={<PhoneRoundButton label={t("share")} data-pdfs-share="" onClick={() => setSharing(true)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>}>
        <main id="main-content">
          <h1 className="sr-only">{name}</h1>
          {files.length ? <BioPdfs title="" handle={handle} files={files} seeAll={false} preview={false} />
            : <EmptyState icon={FileText} title={t("noPdfs")} headingLevel={2} solid />}
        </main>
      </PublicSheetPage>
    </div>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={link} title={name} />
  </div>;
}
