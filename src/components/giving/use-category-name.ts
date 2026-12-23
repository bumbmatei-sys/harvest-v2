"use client";
import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { budgetCategories, type BudgetCategory } from "@/lib/campaign-budget";

const isBudgetCategory = (value: string): value is BudgetCategory => (budgetCategories as readonly string[]).includes(value);

/** What a ledger expense's category is called: a budget category's name as the project view says it, anything else as it was typed. */
export function useCategoryName() {
  const t = useTranslations("Money");
  return useCallback((value: string) => isBudgetCategory(value) ? t(`categories.${value}`) : value, [t]);
}
