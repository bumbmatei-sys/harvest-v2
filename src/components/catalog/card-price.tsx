/** Derived from Shadcn UI Kit item product-list1 (premium), registry retrieved 2026-11-27, approved 2026-11-27 (Community screens). Kit code; local changes: docs/ui-sources.md. */
"use client";
import { useTranslations } from "next-intl";
import type { LandingPrice } from "@/lib/catalog-landing";
import { cn } from "@/lib/utils";

/**
 * A catalogue or shelf card's price line while paid selling is closed: "Free" where the item is free, "Not open yet" where it has a price. No amount,
 * no sale and no date is shown; the price itself stays stored for when selling opens.
 */
export function CardPrice({ price, className }: { price: LandingPrice | null | undefined; className?: string }) {
  const t = useTranslations("CardPrice");
  return <div className={cn("flex flex-col items-end gap-0.5 text-right", className)} data-slot="card-price">
    <p className={cn("shrink-0 text-sm", price ? "text-muted-foreground" : "font-semibold text-primary")}>{price ? t("closed") : t("free")}</p>
  </div>;
}
