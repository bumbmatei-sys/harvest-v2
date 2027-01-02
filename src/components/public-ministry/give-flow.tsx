"use client";
import { MadeWithHarvest, wheat } from "@/components/brand/made-with-harvest";
import { LegalLinks } from "@/components/legal/legal-links";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Share } from "lucide-react";
import { WaysToGive } from "@/components/giving/ways-to-give";
import { ReportGiving } from "@/components/giving/ways-to-give-report";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { Logo } from "@/components/public-ministry/ministry-page";
import { ShareLinkDialog } from "@/components/share-link-dialog";
import type { PublicMinistryModel } from "@/lib/public-ministry";
import type { PublicGiveData } from "@/server/public-give";
import { goUp } from "@/lib/go-up";

/**
 * The public give page: the ministry's own ways to give, directly (founder drawings, 24 Dec 2026). There is no amount step until a payment provider is
 * connected; an address that still carries an amount or a fund opens the same page. Nothing is collected, sent or stored here and no payment is taken.
 */
export function GiveFlow({ model, give, reports = false }: { model: PublicMinistryModel; give: PublicGiveData; /** The reports switch. */ reports?: boolean }) {
  const t = useTranslations("PublicGive"), tm = useTranslations("PublicMinistry"), tp = useTranslations("LinkInBio.public");
  const router = useRouter(), [sharing, setSharing] = useState(false);
  const base = `/@${encodeURIComponent(model.handle)}`;
  return <div data-public-ministry className="min-h-dvh bg-background text-foreground">
    <div className="mx-auto max-w-[760px] pb-10">
      <PhoneDetailHeader title={t("title")} backLabel={tm("back")} onBack={() => goUp(router, base)}
        action={<PhoneRoundButton label={t("share")} data-give-share="" onClick={() => setSharing(true)}><Share aria-hidden="true" className="size-[18px]" /></PhoneRoundButton>} />
      <main id="main-content" className="px-4">
        <div className="mt-3 mb-4 flex items-center gap-2.5"><Logo model={model} size="size-11 text-sm" /><div><small className="block text-xs text-muted-foreground">{t("givingTo")}</small><h1 className="text-[19px] font-bold tracking-[-.6px]">{model.name}</h1></div></div>
        {give.methods.length > 0 ? <WaysToGive methods={give.methods} ministryName={model.name} headingLevel={2} />
          : <p className="my-2.5 text-muted-foreground">{t("noWays")}</p>}
      </main>
      <footer className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 px-5 pt-4 text-[13px] text-muted-foreground" data-bio-footer="">
        <MadeWithHarvest>{tp.rich("madeWith", { wheat })}</MadeWithHarvest><LegalLinks />{reports && <ReportGiving plain url={`${base}/report`} />}
      </footer>
    </div>
    <ShareLinkDialog open={sharing} onOpenChange={setSharing} link={`${model.shareUrl}/give`} title={model.name} />
  </div>;
}
