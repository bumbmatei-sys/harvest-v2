"use client";
import { useTranslations } from "next-intl";
import { Logo, PublicFrame } from "@/components/public-ministry/ministry-page";
import { WaysToGive } from "@/components/giving/ways-to-give";
import type { PublicMinistryModel } from "@/lib/public-ministry";
import type { PublicGiveData } from "@/server/public-give";

/**
 * The public give page: the ministry's own ways to give, directly (founder drawings, 24 Dec 2026). There is no amount step until a payment provider is
 * connected; an address that still carries an amount or a fund opens the same page. Nothing is collected, sent or stored here and no payment is taken.
 */
export function GiveFlow({ model, give }: { model: PublicMinistryModel; give: PublicGiveData }) {
  const t = useTranslations("PublicGive");
  const base = `/@${encodeURIComponent(model.handle)}`;
  return <PublicFrame title={t("title")} back={base} share={t("title")} shareUrl={`${model.shareUrl}/give`} handle={model.handle}>
    <main id="main-content">
      <div className="mt-3 mb-4 flex items-center gap-2.5"><Logo model={model} size="size-11 text-sm" /><div><small className="block text-xs text-muted-foreground">{t("givingTo")}</small><h1 className="text-[19px] font-bold tracking-[-.6px]">{model.name}</h1></div></div>
      {give.methods.length > 0 ? <WaysToGive methods={give.methods} ministryName={model.name} headingLevel={2} reportUrl={`${base}/report`} />
        : <p className="my-2.5 text-muted-foreground">{t("noWays")}</p>}
    </main>
  </PublicFrame>;
}
