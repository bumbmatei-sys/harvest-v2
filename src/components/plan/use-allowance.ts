"use client";
import { useFormatter, useTranslations } from "next-intl";
import { storageUnit } from "@/lib/plan-usage";
import type { Limit, MeterId } from "@/lib/plan-catalog";

/** A count of a meter as text: storage in GB or MB, anything else as a number. */
export function useAmount() {
  const t = useTranslations("Plans"), format = useFormatter();
  return (meter: MeterId, value: number) => {
    if (meter !== "storageBytes") return format.number(value);
    const { unit, value: shown } = storageUnit(value);
    return t(`units.${unit}`, { value: shown });
  };
}

/** A plan's allowance for a meter as text: Unlimited, Not included (zero), or the amount. */
export function useAllowance() {
  const t = useTranslations("Plans"), amount = useAmount();
  return (meter: MeterId, limit: Limit) => {
    if (limit === "unlimited") return t("unlimited");
    if (limit === 0) return t("notIncluded");
    return amount(meter, limit);
  };
}
