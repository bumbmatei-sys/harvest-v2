"use client";
import { useLocale, useTranslations } from "next-intl";
import { Field, FieldLabel } from "@/components/ui/field";
import { MoneyInput } from "@/components/campaigns/money-input";
import { NativeSelect } from "@/components/ui/native-select";
import { currencyDigits, currencyOptions, type WizardForm } from "@/lib/campaign-wizard-form";
import type { SetStep } from "@/components/campaigns/wizard-steps";

/** The currency's own sign in the person's language ("$", "€", "kr"). */
export function currencySign(currency: string, locale: string) {
  try { return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currency; }
  catch { return currency; }
}

/** The Budget drawer: what the project will cost, and the currency. Settings only: nothing is collected. Amounts are typed as plain numbers. */
export function BudgetStep({ form, set, disabled, problems }: { form: WizardForm; set: SetStep; disabled: boolean; problems: Record<string, string> }) {
  const t = useTranslations("CampaignWizard.budget"), locale = useLocale(), budget = form.budget;
  const update = (patch: Partial<WizardForm["budget"]>, delay = 800) => set("budget", (current) => ({ ...current, budget: { ...current.budget, ...patch } }), delay);
  const codes = currencyOptions.includes(budget.currency as never) ? [...currencyOptions] : [budget.currency, ...currencyOptions];
  return <Field><FieldLabel htmlFor="budget-estimated">{t("estimated")}</FieldLabel>
    <div className="flex min-h-18 items-center gap-1 rounded-2xl bg-[var(--hv-field)] ps-4 pe-2 focus-within:ring-[3px] focus-within:ring-ring/50">
      <span aria-hidden="true" className="text-3xl font-bold text-muted-foreground">{currencySign(budget.currency, locale)}</span>
      <MoneyInput currency={budget.currency} id="budget-estimated" className="min-w-0 flex-1 border-0 !bg-transparent px-1 !text-3xl font-bold shadow-none focus-visible:ring-0" value={budget.estimated} maxLength={24} disabled={disabled}
        onChange={(event) => update({ estimated: event.target.value })} {...(problems.estimated ? { "aria-invalid": true, "aria-describedby": "budget-estimated-problem" } : {})} />
      <NativeSelect aria-label={t("currency")} id="budget-currency" className="min-h-11 !bg-transparent font-semibold" value={budget.currency} disabled={disabled} onChange={(event) => update({ currency: event.target.value }, 120)}>
        {codes.map((code) => <option key={code} value={code}>{code}</option>)}
      </NativeSelect>
    </div>
    {problems.estimated && <p id="budget-estimated-problem" role="alert" className="text-sm text-destructive">{t("amountProblem", { digits: currencyDigits(budget.currency) })}</p>}
  </Field>;
}
