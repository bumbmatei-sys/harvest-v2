"use client";
import { ChartColumn } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { AppTile } from "@/components/phone-nav/app-dock";
import { formatCents } from "@/lib/fundraising";
import { withMinus, type LedgerTotal } from "@/lib/ministry-ledger";

/**
 * The phone Finance balance panel (the founder's navigation reference, `finance()`): the balance of one currency, then income and expenses and the Finance
 * tile. The figures are the list's own totals (under the same filters), never added across currencies. Carries `data-ledger-phone-stats` as the earlier stats did.
 */
export function LedgerBalancePanel({ total }: { total: LedgerTotal }) {
  const t = useTranslations("Ledger"), format = useFormatter(), locale = useLocale();
  // Income and expenses in whole amounts, the balance with cents (reference).
  const whole = (cents: string) => format.number(Number(BigInt(cents)) / 100, { style: "currency", currency: total.currency, maximumFractionDigits: 0 });
  return <div data-ledger-phone-stats="" data-ledger-balance="" data-phone-quick="" className="bg-card flex flex-col gap-4 rounded-[18px] border p-4">
    <div className="flex flex-col gap-1">
      <p className="text-muted-foreground text-xs">{t("balance.label", { currency: total.currency })}</p>
      <p className="text-[30px] leading-none font-semibold tracking-[-0.5px] tabular-nums">{withMinus(formatCents(total.netCents, total.currency, locale))}</p>
    </div>
    <div className="flex items-end justify-between gap-3">
      <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
        <div className="flex min-w-0 flex-col"><span className="text-muted-foreground text-xs">{t("totals.income")}</span><b className="text-success truncate text-lg font-semibold tabular-nums">{whole(total.incomeCents)}</b></div>
        <div className="flex min-w-0 flex-col"><span className="text-muted-foreground text-xs">{t("totals.expenses")}</span><b className="truncate text-lg font-semibold tabular-nums">{whole(total.expenseCents)}</b></div>
      </div>
      <AppTile app={{ icon: ChartColumn, tone: "green" }} />
    </div>
  </div>;
}
