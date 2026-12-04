/** Derived from Shadcn UI Kit item product-list1 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useLocale, useTranslations } from "next-intl";
import { displayPrice, type LandingPrice } from "@/lib/catalog-landing";
import { cn } from "@/lib/utils";

/**
 * A catalogue or shelf card's price: the amount the landing page shows in the item's currency ("49 lei", "€49", "Free"), the struck-through
 * original while a sale runs and "Sale ends 12 Dec". One rule for every card (`displayPrice`), the landing page's own.
 */
export function CardPrice({ price, className }: { price: LandingPrice | null | undefined; className?: string }) {
  const t = useTranslations("CardPrice"), locale = useLocale(), shown = displayPrice(price, locale);
  return <div className={cn("flex flex-col items-end gap-0.5 text-right", className)} data-slot="card-price">
    <p className="flex shrink-0 items-baseline gap-1.5">
      {shown?.oldPrice && <><span className="sr-only">{t("oldPrice")}</span><s className="text-muted-foreground text-xs">{shown.oldPrice}</s></>}
      <span className="text-primary text-sm font-semibold">{shown?.price ?? t("free")}</span>
    </p>
    {shown?.saleEnds && <p className="text-destructive text-xs font-medium">{t("saleEnds", { date: shown.saleEnds })}</p>}
  </div>;
}
