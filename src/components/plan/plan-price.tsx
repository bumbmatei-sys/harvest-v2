/* Built from the installed shadcn ToggleGroup (no kit code), after the founder's drawing docs/design/reference/pricing. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { monthlyShare, planCatalog, yearlyDiscountPercent, type BillingInterval, type PlanId } from "@/lib/plan-catalog";
import { cn } from "@/lib/utils";

/** US dollars from whole cents, without cents when there are none. */
export function useDollars() {
  const format = useFormatter();
  return (cents: number) => format.number(cents / 100, { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: cents % 100 ? 2 : 0 });
}

/** A plan's price as the screens say it: the amount a month, "a month" or "forever", and the yearly total or "Billed monthly". */
export function usePlanPrice(interval: BillingInterval) {
  const t = useTranslations("Plans"), dollars = useDollars();
  return (id: PlanId) => {
    const { monthlyCents, yearlyCents } = planCatalog[id].price;
    if (monthlyCents === 0) return { amount: dollars(0), unit: t("price.forever"), note: "" };
    return { amount: dollars(monthlyShare(id, interval)), unit: t("price.aMonth"), note: interval === "year" ? t("price.aYear", { price: dollars(yearlyCents) }) : t("price.billedMonthly") };
  };
}

export function IntervalSwitch({ value, onChange, className }: { value: BillingInterval; onChange: (value: BillingInterval) => void; className?: string }) {
  const t = useTranslations("Plans");
  return <ToggleGroup type="single" value={value} onValueChange={(next) => { if (next === "month" || next === "year") onChange(next); }} aria-label={t("interval.label")}
    className={cn("w-full flex-nowrap", className)} data-interval-switch="">
    {(["month", "year"] as const).map((id) => <ToggleGroupItem key={id} value={id} className="h-11 flex-1 gap-2 font-semibold lg:h-10">
      {t(`interval.${id}`)}{id === "year" && <span className="text-xs font-bold text-primary">{t("interval.off", { percent: yearlyDiscountPercent() })}</span>}
    </ToggleGroupItem>)}
  </ToggleGroup>;
}
