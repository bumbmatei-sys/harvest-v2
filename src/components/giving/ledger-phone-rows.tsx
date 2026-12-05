/** Derived from Shadcn UI Kit item list-block7 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { ChevronRight, Gift, Receipt, Undo2 } from "lucide-react";

import { cn } from "@/lib/utils";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { StatusBadge } from "@/components/status-badge";
import { formatCents } from "@/lib/fundraising";
import { dayDate, groupByDay, signedCents, type LedgerEntry } from "@/lib/ministry-ledger";

export const ledgerIcon = { gift: Gift, reversal: Undo2, expense: Receipt } as const;

/**
 * The phone ledger (prototype donation rows): entries under a heading per day, an icon tile, the entry and its campaign or note, and the signed amount on
 * the right (money in in the success colour), with Voided under a voided expense. A row opens the entry full screen.
 */
export function LedgerPhoneRows({ entries, title, caption, label, onOpen }: {
  entries: readonly LedgerEntry[]; title: (entry: LedgerEntry) => string; caption: (entry: LedgerEntry) => string; label: string; onOpen: (entry: LedgerEntry) => void;
}) {
  const t = useTranslations("Ledger"), format = useFormatter(), locale = useLocale();
  return (
    <div className="flex flex-col gap-3" data-ledger-phone-rows aria-label={label} role="region">
      {groupByDay(entries).map((group) => (
        <section key={group.date} className="flex flex-col gap-1">
          <h2 className="text-muted-foreground text-xs font-medium">{format.dateTime(dayDate(group.date), { dateStyle: "full" })}</h2>
          <ItemGroup className="gap-0">
            {group.entries.map((entry) => {
              const signed = signedCents(entry), incoming = BigInt(signed) > 0n, Icon = ledgerIcon[entry.kind];
              return (
                <div key={entry.id} role="listitem" className="border-b last:border-b-0">
                <Item
                  size="sm"
                  variant="outline"
                  asChild
                  className="min-h-16 w-full flex-nowrap rounded-none border-0 px-0 py-2.5 text-start"
                >
                  <button type="button" onClick={() => onOpen(entry)} data-ledger-row={entry.id}>
                    <ItemMedia className="bg-muted text-muted-foreground size-10 rounded-xl border">
                      <Icon aria-hidden="true" className="size-4" />
                    </ItemMedia>
                    <ItemContent className="min-w-0 flex-1 gap-0.5">
                      <ItemTitle className={cn("block w-full truncate", entry.voidedAt && "line-through")}>{title(entry)}</ItemTitle>
                      <ItemDescription className="truncate text-xs">{caption(entry)}</ItemDescription>
                    </ItemContent>
                    <ItemActions className="flex-col items-end gap-1">
                      <span className={cn("text-sm font-medium tabular-nums", incoming && !entry.voidedAt && "text-success", entry.voidedAt && "text-muted-foreground line-through")}>
                        {incoming ? t("moneyIn", { amount: formatCents(signed, entry.currency, locale) }) : formatCents(signed, entry.currency, locale)}
                      </span>
                      {entry.voidedAt && <StatusBadge tone="neutral" label={t("voided")} />}
                    </ItemActions>
                    <ChevronRight aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
                  </button>
                </Item>
                </div>
              );
            })}
          </ItemGroup>
        </section>
      ))}
    </div>
  );
}
