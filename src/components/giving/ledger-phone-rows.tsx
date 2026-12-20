/** Derived from Shadcn UI Kit item list-block7 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ChartColumn, Gift, Heart, Receipt, Undo2 } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item";
import { StatusBadge } from "@/components/status-badge";
import { AppTile } from "@/components/phone-nav/app-dock";
import { joinParts } from "@/lib/social/join";
import { formatCents } from "@/lib/fundraising";
import { dayDate, signedCents, type LedgerEntry } from "@/lib/ministry-ledger";

export const ledgerIcon = { gift: Gift, reversal: Undo2, expense: Receipt } as const;

/**
 * The phone ledger (the founder's navigation reference, `finance()`): one "Transactions" list, each row a coloured tile (money in on the giving tile, money out on the
 * finance tile), the entry and its campaign or note with the day, and the signed amount on the right (money in in the success colour), with Voided under a voided
 * expense. A row opens the entry full screen.
 */
export function LedgerPhoneRows({ entries, title, caption, label, onOpen }: {
  entries: readonly LedgerEntry[]; title: (entry: LedgerEntry) => string; caption: (entry: LedgerEntry) => string; label: string; onOpen: (entry: LedgerEntry) => void;
}) {
  const t = useTranslations("Ledger"), format = useFormatter(), locale = useLocale();
  return (
    <section className="flex flex-col gap-1" data-ledger-phone-rows aria-label={label}>
      <h2 className="text-[15px] font-semibold">{t("transactions")}</h2>
      <ItemGroup className="gap-0" role="list">
        {entries.map((entry) => {
          const signed = signedCents(entry), incoming = BigInt(signed) > 0n;
          return (
            <div key={entry.id} role="listitem" className="border-b last:border-b-0">
              <Item size="sm" variant="outline" asChild className="min-h-16 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 text-start">
                <button type="button" onClick={() => onOpen(entry)} data-ledger-row={entry.id}>
                  <AppTile app={{ icon: incoming ? Heart : ChartColumn, tone: incoming ? "rose" : "green" }} className="size-10 rounded-xl [&>svg]:size-[18px]" />
                  <ItemContent className="min-w-0 flex-1 gap-0.5">
                    <ItemTitle className={cn("block w-full truncate", entry.voidedAt && "line-through")}>{title(entry)}</ItemTitle>
                    <ItemDescription className="truncate text-xs">{joinParts([caption(entry), format.dateTime(dayDate(entry.date), { month: "short", day: "numeric" })])}</ItemDescription>
                  </ItemContent>
                  <ItemActions className="flex-col items-end gap-1">
                    <span className={cn("text-sm font-medium tabular-nums", incoming && !entry.voidedAt && "text-success", entry.voidedAt && "text-muted-foreground line-through")}>
                      {incoming ? t("moneyIn", { amount: formatCents(signed, entry.currency, locale) }) : formatCents(signed, entry.currency, locale)}
                    </span>
                    {entry.voidedAt && <StatusBadge tone="neutral" label={t("voided")} />}
                  </ItemActions>
                </button>
              </Item>
            </div>
          );
        })}
      </ItemGroup>
    </section>
  );
}
