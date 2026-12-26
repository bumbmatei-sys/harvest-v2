/** Harvest-owned composition, no kit code of its own: the detail rows are list-block4 (premium, approved 2026-11-27) through ReviewSummary, the frame is the shared right Sheet with PhoneDetailHeader on phones (as the calendar event detail). Notes: docs/ui-sources.md. */
"use client";
import { useCategoryName } from "./use-category-name";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { Ellipsis, Pencil, Trash2 } from "lucide-react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";
import { formatCents } from "@/lib/fundraising";
import { dayDate, editable, signedCents, withMinus, type LedgerEntry } from "@/lib/ministry-ledger";
import { ReviewSummary } from "@/components/newsletter/review-summary";
import { PhoneDetailHeader } from "@/components/phone-nav/detail-header";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ledgerIcon } from "./ledger-phone-rows";

/**
 * One ledger entry: a receipt-style head (icon, signed amount, entry, status), then label and value rows. Full screen on a phone with the round back
 * button and Edit and Void in its More menu; a side sheet with the same actions as buttons from 1024px. Gifts and corrections have no actions here; the Gifts screen passes `gift` for a general gift's Receipt, Correct and Refund.
 */
export function LedgerEntrySheet({ entry, title, campaignName, onClose, onEdit, onVoid, gift }: {
  entry: LedgerEntry | null; title: (entry: LedgerEntry) => string; campaignName: (entry: LedgerEntry) => string | null;
  onClose: () => void; onEdit?: (entry: LedgerEntry) => void; onVoid?: (entry: LedgerEntry) => void;
  /** Gifts screen: the gift's state badge and, when it may change, its actions (Receipt, Correct, Refund) as menu items and as footer buttons. */
  gift?: { state: (entry: LedgerEntry) => { tone: "success" | "neutral" | "warning"; label: string } | null; menu: (entry: LedgerEntry) => React.ReactNode; buttons: (entry: LedgerEntry) => React.ReactNode };
}) {
  const t = useTranslations("Ledger"), phone = useMediaQuery("(max-width: 1023.98px)");
  const canChange = entry && onEdit && onVoid ? editable(entry) : false;
  const giftMenu = entry && gift ? gift.menu(entry) : null;
  const menu = entry && (canChange || giftMenu) ? <DropdownMenu>
    <DropdownMenuTrigger asChild><PhoneRoundButton label={t("entryActions")}><Ellipsis aria-hidden="true" className="size-5" /></PhoneRoundButton></DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-44">
      {canChange && <>
        <DropdownMenuItem className="min-h-11" onSelect={() => onEdit?.(entry)}><Pencil aria-hidden="true" />{t("edit")}</DropdownMenuItem>
        <DropdownMenuItem className="min-h-11" variant="destructive" onSelect={() => onVoid?.(entry)}><Trash2 aria-hidden="true" />{t("void")}</DropdownMenuItem>
      </>}
      {giftMenu}
    </DropdownMenuContent>
  </DropdownMenu> : undefined;
  const giftButtons = entry && gift && !phone ? gift.buttons(entry) : null;
  return <Sheet open={entry !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
    <SheetContent side="right" showCloseButton={!phone} className="w-full gap-3 sm:max-w-md max-lg:gap-0 max-lg:bg-background max-lg:pt-0" data-ledger-entry="">
      {phone && <div className="phone-header-curve relative z-10 shrink-0"><PhoneDetailHeader title="" backLabel={t("back")} onBack={onClose} action={menu} /></div>}
      {entry && <EntryBody entry={entry} title={title(entry)} campaign={campaignName(entry)} state={gift?.state(entry) ?? null} />}
      {entry && canChange && !phone && <SheetFooter className="flex-row justify-end gap-2 border-t">
        <Button type="button" variant="outline" onClick={() => onVoid?.(entry)}><Trash2 aria-hidden="true" />{t("void")}</Button>
        <Button type="button" onClick={() => onEdit?.(entry)}><Pencil aria-hidden="true" />{t("edit")}</Button>
      </SheetFooter>}
      {giftButtons && <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t">{giftButtons}</SheetFooter>}
    </SheetContent>
  </Sheet>;
}

function EntryBody({ entry, title, campaign, state }: { entry: LedgerEntry; title: string; campaign: string | null; state: { tone: "success" | "neutral" | "warning"; label: string } | null }) {
  const t = useTranslations("Ledger"), format = useFormatter(), locale = useLocale(), categoryName = useCategoryName();
  const signed = signedCents(entry), incoming = BigInt(signed) > 0n, Icon = ledgerIcon[entry.kind];
  const details = [
    { key: "date", label: t("fields.date"), value: format.dateTime(printableDay(dayDate(entry.date)), { timeZone: "UTC", dateStyle: "long" }) },
    { key: "type", label: t("fields.type"), value: t(`types.${entry.type}`) },
    ...(entry.kind === "expense" ? [{ key: "category", label: t("fields.category"), value: categoryName(entry.category) }] : []),
    { key: "campaign", label: t("campaign"), value: campaign ?? t("none") },
    { key: "currency", label: t("fields.currency"), value: entry.currency },
    ...(entry.note ? [{ key: "note", label: t("fields.note"), value: entry.note }] : []),
  ];
  return <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
    <SheetHeader className="items-center gap-1 px-0 pt-2 text-center">
      <span className="bg-muted text-muted-foreground mb-1 flex size-12 items-center justify-center rounded-xl border"><Icon aria-hidden="true" className="size-5" /></span>
      <SheetTitle className={cn("text-2xl font-semibold tracking-tight tabular-nums", incoming && !entry.voidedAt && "text-success", entry.voidedAt && "line-through")} data-ledger-entry-amount="">
        {incoming ? t("moneyIn", { amount: formatCents(signed, entry.currency, locale) }) : withMinus(formatCents(signed, entry.currency, locale))}
      </SheetTitle>
      <SheetDescription className="text-foreground">{title}</SheetDescription>
      {state ? <StatusBadge tone={state.tone} label={state.label} dot />
        : <StatusBadge tone={entry.voidedAt ? "neutral" : incoming ? "success" : "info"} label={entry.voidedAt ? t("voided") : t(`types.${entry.type}`)} dot />}
    </SheetHeader>
    <ReviewSummary title={t("details")} details={details} />
  </div>;
}
