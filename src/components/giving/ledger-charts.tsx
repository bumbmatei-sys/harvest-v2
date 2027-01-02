/**
 * Income and expenses charts (founder approval 5 Dec 2026, no new kit item): composes the shared kit-derived components only. Desktop: the chart26
 * overview (TrendFigures from home-giving-card.tsx over the shared report trend card) and expenses by category on the shared report bars card;
 * phones: the stat-card12 pair (phone-stat-pair.tsx with the shared stat-sparkline.tsx). Provenance: src/lib/ui-provenance.ts, docs/ui-sources.md.
 */
"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";

import { formatCents } from "@/lib/fundraising";
import { formatCurrency } from "@/lib/money";
import { categoryBars, monthlySeries, type LedgerAggregates, type LedgerTotal } from "@/lib/ministry-ledger";
import { ReportBarsCard, ReportTrendCard, type TrendPoint } from "@/components/charts/lazy-charts";
import { TrendFigures } from "@/components/home/home-giving-card";
import { useCategoryName } from "./use-category-name";
import { PhoneStatPair } from "@/components/social/phone/phone-stat-pair";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// Chart tokens only: income on the first series colour, expenses on the fifth (the same pair on desktop and phones).
const incomeColor = "var(--chart-1)", expenseColor = "var(--chart-5)";

type ChartsProps = { aggregates: LedgerAggregates; total: LedgerTotal; currencies: readonly string[]; ranged: boolean; onCurrency: (currency: string) => void };

/** The month's net in cents, or null when the current month is outside the charted period. */
function thisMonth({ monthly, currentMonth }: LedgerAggregates, currency: string) {
  const row = monthly.find((entry) => entry.currency === currency && entry.month === currentMonth);
  return row ? { income: row.incomeCents, expenses: row.expenseCents, net: (BigInt(row.incomeCents) - BigInt(row.expenseCents)).toString() } : null;
}

function useMoney(currency: string) {
  const format = useFormatter();
  // Whole amounts on the axis; cents only where the figure has them.
  return (major: number) => format.number(major, { style: "currency", currency, minimumFractionDigits: Number.isInteger(major) ? 0 : 2, maximumFractionDigits: 2 });
}

/** Desktop: the monthly overview beside expenses by category, for one currency at a time. */
export function LedgerCharts({ aggregates, total, currencies, ranged, onCurrency }: ChartsProps) {
  const t = useTranslations("Ledger"), locale = useLocale(), money = useMoney(total.currency), categoryName = useCategoryName();
  const month = thisMonth(aggregates, total.currency);
  const stats = [
    { label: t("totals.income"), value: formatCents(total.incomeCents, total.currency, locale) },
    { label: t("totals.expenses"), value: formatCents(total.expenseCents, total.currency, locale) },
    { label: t("totals.net"), value: formatCents(total.netCents, total.currency, locale) },
    { label: t("charts.thisMonth"), value: month ? formatCents(month.net, total.currency, locale) : t("charts.outsidePeriod") },
  ];
  const points: TrendPoint[] = monthlySeries(aggregates.monthly, total.currency).map((row) => ({ day: `${row.month}-01`, values: { income: row.income, expenses: row.expenses } }));
  const bars = categoryBars(aggregates.categories, total.currency, 5).map((row) => ({ key: row.category ?? "\u0000other", label: row.category === null ? t("charts.other") : categoryName(row.category), values: { expenses: row.expenses } }));
  const select = currencies.length > 1 ? (
    <Select value={total.currency} onValueChange={onCurrency}>
      <SelectTrigger size="sm" aria-label={t("charts.currency")} data-ledger-chart-currency=""><SelectValue /></SelectTrigger>
      <SelectContent align="end">{currencies.map((currency) => <SelectItem key={currency} value={currency}>{currency}</SelectItem>)}</SelectContent>
    </Select>
  ) : undefined;
  const period = t(ranged ? "charts.selectedPeriod" : "charts.lastYear");
  // The cards sit side by side only when this area, not the screen, is wide enough for the categories to be read.
  return (
    <div className="@container/ledger"><div className="grid gap-4 @[1040px]/ledger:grid-cols-3" data-ledger-charts="">
      <div className="min-w-0 @[1040px]/ledger:col-span-2">
        <ReportTrendCard id="ledger-months" title={t("charts.overview")} description={currencies.length > 1 ? period : t("charts.periodIn", { period, currency: total.currency })}
          caption={t("charts.monthsCaption", { currency: total.currency })} dayHeader={t("charts.month")} points={points} period="month" variant="area" format={money} axisFormat={(major) => formatCurrency(major, total.currency, locale, { notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 })} action={select}
          series={[{ key: "income", label: t("totals.income"), color: incomeColor }, { key: "expenses", label: t("totals.expenses"), color: expenseColor }]}>
          <TrendFigures stats={stats} fourFrom="wide" data-ledger-figures="" />
        </ReportTrendCard>
      </div>
      <div className="min-w-0">
        <ReportBarsCard wrapLabels id="ledger-categories" title={t("charts.byCategory")} description={t("charts.inCurrency", { currency: total.currency })}
          caption={t("charts.categoriesCaption", { currency: total.currency })} keyHeader={t("charts.category")} rows={bars} format={money}
          series={[{ key: "expenses", label: t("totals.expenses"), color: expenseColor }]}
          empty={<Empty className="p-4 md:p-6" data-ledger-no-expenses=""><EmptyHeader><EmptyTitle>{t("charts.noExpenses")}</EmptyTitle></EmptyHeader></Empty>} />
      </div>
    </div></div>
  );
}

/** Phones: Income and Expenses side by side, each with its monthly trend line and this month's figure. */
export function LedgerPhoneStats({ aggregates, total }: Pick<ChartsProps, "aggregates" | "total">) {
  const t = useTranslations("Ledger"), format = useFormatter();
  // Whole amounts, as the phone Home cards, in the figure and its this-month note.
  const money = (major: number) => format.number(major, { style: "currency", currency: total.currency, maximumFractionDigits: 0 });
  const month = thisMonth(aggregates, total.currency), months = monthlySeries(aggregates.monthly, total.currency);
  const note = (cents: string | undefined) => cents === undefined ? t("charts.outsidePeriod") : t("charts.thisMonthNote", { amount: money(Number(BigInt(cents)) / 100) });
  const stat = (key: "income" | "expenses", cents: string, color: string, monthCents: string | undefined) => ({
    key, label: t(`totals.${key}`), color, delta: null, note: note(monthCents),
    reading: { value: Number(BigInt(cents)) / 100, availability: "available" as const },
    points: months.map((row) => ({ day: row.month, value: row[key], availability: "available" as const })),
  });
  return (
    <div data-ledger-phone-stats="">
      <PhoneStatPair format={money} periodLabel={t("charts.lastYear")} stats={[
        stat("income", total.incomeCents, incomeColor, month?.income),
        stat("expenses", total.expenseCents, expenseColor, month?.expenses),
      ]} />
    </div>
  );
}
