/** Derived from Shadcn UI Kit item list-block7 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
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
import { ChevronRight } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { recordChevron, recordDetail, recordRow, recordTile, recordTitle } from "@/components/phone-nav/record-row";
import { HomeGroup } from "@/components/home/home-group";
import { joinParts } from "@/lib/social/join";
import { formatCents } from "@/lib/fundraising";
import { dayDate, signedCents, withMinus, type LedgerEntry } from "@/lib/ministry-ledger";

export const ledgerIcon = { gift: Gift, reversal: Undo2, expense: Receipt } as const;

/**
 * The phone ledger (the founder's navigation reference). On Finance (`group`, `finance()`): the "Transactions" group (fold, +) over rows with no rules, a 32px
 * tile (money in on the giving tile, money out on the finance tile), the entry and its campaign or note with the day, and the signed amount on the right (money in
 * in the success colour), with Voided under a voided expense. On Gifts (no group): the tool screen's record rows, small tile and a chevron. A row opens the entry
 * full screen.
 */
export function LedgerPhoneRows({ entries, title, caption, label, group, onOpen }: {
  entries: readonly LedgerEntry[]; title: (entry: LedgerEntry) => string; caption: (entry: LedgerEntry) => string; label: string;
  group?: { open: boolean; onOpenChange: (open: boolean) => void; addLabel: string; onAdd: () => void }; onOpen: (entry: LedgerEntry) => void;
}) {
  const t = useTranslations("Ledger"), format = useFormatter(), locale = useLocale();
  const rows = (
    <ItemGroup className={cn("gap-0", !group && "divide-y divide-[var(--hv-row-line)]")} role="list">
      {entries.map((entry) => {
        const signed = signedCents(entry), incoming = BigInt(signed) > 0n;
        return (
          <div key={entry.id} role="listitem">
            <Item size="sm" variant="outline" asChild className={cn(recordRow, group && "min-h-12")}>
              <button type="button" onClick={() => onOpen(entry)} data-ledger-row={entry.id}>
                <AppTile app={{ icon: incoming ? Heart : ChartColumn, tone: incoming ? "rose" : "green" }} className={group ? undefined : recordTile} />
                <ItemContent className="min-w-0 flex-1 gap-0.5">
                  <ItemTitle className={cn(recordTitle, entry.voidedAt && "line-through")}>{title(entry)}</ItemTitle>
                  <ItemDescription className={recordDetail}>{joinParts([caption(entry), format.dateTime(printableDay(dayDate(entry.date)), { timeZone: "UTC", month: "short", day: "numeric" })])}</ItemDescription>
                </ItemContent>
                <ItemActions className="shrink-0 flex-col items-end gap-1">
                  <span className={cn("text-xs tabular-nums", incoming && !entry.voidedAt && "text-success", entry.voidedAt && "text-muted-foreground line-through")}>
                    {incoming ? t("moneyIn", { amount: formatCents(signed, entry.currency, locale) }) : withMinus(formatCents(signed, entry.currency, locale))}
                  </span>
                  {entry.voidedAt && <StatusBadge tone="neutral" label={t("voided")} />}
                </ItemActions>
                {!group && <ChevronRight aria-hidden="true" className={recordChevron} />}
              </button>
            </Item>
          </div>
        );
      })}
    </ItemGroup>
  );
  return (
    <section className="flex flex-col" data-ledger-phone-rows aria-label={label}>
      {group ? <HomeGroup id="transactions" title={t("transactions")} open={group.open} onOpenChange={group.onOpenChange} action={{ label: group.addLabel, onClick: group.onAdd }}>{rows}</HomeGroup> : rows}
    </section>
  );
}
