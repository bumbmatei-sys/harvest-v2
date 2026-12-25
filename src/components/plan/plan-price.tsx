/* Built from the Radix toggle group the installed shadcn ToggleGroup uses (no kit code), after the founder's drawing docs/design/reference/pricing. */
"use client";
import { useFormatter, useTranslations } from "next-intl";
import { ToggleGroup } from "radix-ui";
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

/**
 * The drawn switch: one soft grey pill, the chosen half white with a shadow (founder's approved drawing of 24 December 2026, the named exception to the
 * 22 December "no joined option row" rule; tests/unit/option-rows.test.ts lists it). One component for onboarding and Settings.
 */
export function IntervalSwitch({ value, onChange, className }: { value: BillingInterval; onChange: (value: BillingInterval) => void; className?: string }) {
  const t = useTranslations("Plans");
  return <ToggleGroup.Root type="single" value={value} onValueChange={(next) => { if (next === "month" || next === "year") onChange(next); }} aria-label={t("interval.label")}
    className={cn("flex w-full rounded-full bg-segment-track p-1", className)} data-interval-switch="">
    {(["month", "year"] as const).map((id) => <ToggleGroup.Item key={id} value={id}
      className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full text-sm font-semibold whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=on]:bg-card data-[state=on]:text-foreground data-[state=on]:shadow-soft dark:data-[state=on]:bg-foreground/15">
      {t(`interval.${id}`)}{id === "year" && <span className="text-xs font-bold text-primary">{t("interval.off", { percent: yearlyDiscountPercent() })}</span>}
    </ToggleGroup.Item>)}
  </ToggleGroup.Root>;
}
