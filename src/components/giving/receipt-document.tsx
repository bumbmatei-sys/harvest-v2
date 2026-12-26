/** Derived from bumbmatei-sys/admin-dashboard (Shadcn UI Kit, premium, founder-supplied): app/dashboard/(auth)/pages/orders/[id]/page.tsx. Harvest changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import {
  ChevronLeft,
  Download,
  Landmark,
  Pencil,
  Printer
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { NextStep } from "@/components/next-step/next-step";
import type { NextStepAction } from "@/lib/next-step";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReceiptDonorCard } from "./receipt-donor-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { StatusBadge } from "@/components/status-badge";
import { formatCents } from "@/lib/fundraising";
import { dayDate } from "@/lib/ministry-ledger";
import { addressLines, givingDestination, type GivingEntry, type GivingNames, type ReceiptMinistry } from "@/lib/manual-giving";
import type { YearRefund } from "@/lib/giving-year";

/** One currency's lines of a receipt or statement, with the server's number and total for it. */
export type ReceiptSection = { number: string; currency: string; totalCents: string; entries: GivingEntry[]; giftCount?: number; refunds?: YearRefund[]; refundedLater?: YearRefund[] };

/**
 * A printable gift receipt or yearly statement (the kit's order detail page): the top bar with back, Print and Download PDF, the receipt card (number,
 * date, the ministry's name and address, method and reference) beside the summary card (one total per currency), then the lines table and the donor
 * card, then the ministry's message and editable footer. Print hides everything but the document (globals.css `[data-print-document]`).
 */
export function ReceiptDocument({ kind, title, date, ministry, donorName, sections, message, footer, pdfHref, back, footerHref, names, next }: {
  kind: "receipt" | "statement"; title: string; date: string | null; ministry: ReceiptMinistry; donorName: string | null; sections: ReceiptSection[];
  message: string; footer: string; pdfHref: string; back: { href: string; label: string }; footerHref: string | null;
  names: GivingNames; /** What usually follows this gift. On a phone these, Print and the footer sit in the round menu. */ next?: { tenantId: string; actions: NextStepAction[] };
}) {
  const t = useTranslations("ManualGiving"), format = useFormatter(), locale = useLocale();
  const destination = (entry: GivingEntry) => givingDestination(entry, names) ?? t("general");
  const lines = sections.flatMap((section) => section.entries);
  const gift = kind === "receipt" ? lines[0] : null;
  const itemCount = sections.reduce((total, section) => total + (section.giftCount ?? section.entries.filter((entry) => entry.kind === "gift").length), 0);
  const day = (value: string) => format.dateTime(printableDay(dayDate(value)), { dateStyle: "medium" });
  const label = (entry: GivingEntry) => entry.kind === "reversal" ? (entry.reason === "refunded" ? t("receipt.refund") : t("receipt.reversal")) : destination(entry);

  return (
    <div className="mx-auto max-w-5xl space-y-4 lg:space-y-6" data-print-document="">
      <div className="flex items-center justify-between print:hidden">
        <Button asChild variant="outline" className="max-lg:hidden">
          <Link href={back.href} aria-label={back.label}>
            <ChevronLeft />
          </Link>
        </Button>
        <div className="flex flex-wrap gap-2 max-lg:w-full max-lg:[&>*]:min-h-11 max-lg:[&>*]:flex-auto">
          {next && <NextStep tenantId={next.tenantId} actions={next.actions} phone={{ more: <>
            {footerHref && <DropdownMenuItem asChild className="min-h-11"><Link href={footerHref}><Pencil aria-hidden="true" />{t("receipt.editFooter")}</Link></DropdownMenuItem>}
            <DropdownMenuItem className="min-h-11" onSelect={() => window.print()}><Printer aria-hidden="true" />{t("receipt.print")}</DropdownMenuItem>
          </> }} />}
          {footerHref && <Button asChild variant="ghost" className={next && "max-lg:hidden"}>
            <Link href={footerHref}>
              <Pencil />
              {t("receipt.editFooter")}
            </Link>
          </Button>}
          <Button variant="outline" type="button" className={next && "max-lg:hidden"} onClick={() => window.print()}>
            <Printer />
            {t("receipt.print")}
          </Button>
          <Button asChild>
            <a href={pdfHref} download data-receipt-pdf="">
              <Download />
              {t("receipt.downloadPdf")}
            </a>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6">
        <Card>
          <CardHeader>
            <CardTitle><h1 className="text-base font-semibold" data-phone-heading={kind === "receipt" ? t("receipt.title") : t("receipt.statementTitle", { year: title })}>{kind === "receipt" ? t("receipt.number", { number: title }) : t("receipt.statementTitle", { year: title })}</h1></CardTitle>
            {date && <CardAction>
              <span className="text-muted-foreground text-sm">{day(date)}</span>
            </CardAction>}
          </CardHeader>
          <CardContent>
            <div className="space-y-4 lg:space-y-6">
              <div className="space-y-2">
                <h2 className="font-medium">{t("receipt.issuedBy")}</h2>
                <p className="text-muted-foreground text-sm" data-receipt-ministry="">{ministry.name}</p>
                {addressLines(ministry.address).map((line) => <p key={line} className="text-muted-foreground text-sm">{line}</p>)}
              </div>
              {gift && (gift.methodLabel || gift.reference) && <div className="bg-muted/50 flex items-center justify-between rounded-md border p-4">
                <div className="space-y-1">
                  <h3 className="font-medium">{t("receipt.method")}</h3>
                  <div className="text-muted-foreground flex items-center gap-2 text-sm">
                    <Landmark className="size-4" aria-hidden="true" /> {[gift.methodLabel, gift.reference && `${t("receipt.reference")} ${gift.reference}`].filter(Boolean).join(" · ")}
                  </div>
                </div>
              </div>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle><h2>{t("receipt.summary")}</h2></CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-between">
              <span>
                {t("receipt.gifts")}{" "}
                <span className="text-muted-foreground text-sm">
                  {t("receipt.giftCount", { count: itemCount })}
                </span>
              </span>
            </div>
            {sections.map((section) => (
              <div key={section.currency} className="flex justify-between text-sm">
                <span className="text-muted-foreground">{kind === "statement" ? t("receipt.statementNumber", { number: section.number, currency: section.currency }) : section.currency}</span>
              </div>
            ))}
            <Separator />
            {sections.map((section) => (
              <div key={section.currency} className="space-y-1">
                <div className="flex justify-between font-semibold" data-receipt-total={section.currency}>
                  <span>{t("receipt.totalIn", { currency: section.currency })}</span>
                  <span className="tabular-nums">{formatCents(section.totalCents, section.currency, locale)}</span>
                </div>
                {section.refunds?.map((refund) => <p key={`${refund.giftDate}-${refund.refundedOn}-${refund.amountCents}`} className="text-muted-foreground text-sm" data-receipt-refunded="">
                  {t("receipt.refundedLine", { amount: formatCents(refund.amountCents, section.currency, locale), date: day(refund.giftDate) })}
                </p>)}
                {section.refundedLater?.map((refund) => <p key={`${refund.giftDate}-${refund.refundedOn}-${refund.amountCents}`} className="text-muted-foreground text-sm" data-receipt-refunded-later="">
                  {t("receipt.refundedLaterLine", { amount: formatCents(refund.amountCents, section.currency, locale), date: day(refund.giftDate), refunded: day(refund.refundedOn) })}
                </p>)}
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle><h2>{t("receipt.gifts")}</h2></CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table aria-label={t("receipt.gifts")} className="table-fixed sm:min-w-[480px] [&_td:first-child]:ps-6 [&_td:last-child]:pe-6 [&_th:first-child]:ps-6 [&_th:last-child]:pe-6">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("receipt.item")}</TableHead>
                  <TableHead className="w-28 max-sm:hidden">{t("receipt.date")}</TableHead>
                  <TableHead className="w-32 max-sm:hidden">{t("receipt.status")}</TableHead>
                  <TableHead className="w-32 text-end">{t("receipt.amount")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate font-medium">{label(item)}</span>
                        {/* A phone keeps the gift and its amount; the date and status sit under the name. */}
                        <span className="text-muted-foreground text-xs sm:hidden">{[day(item.date), item.kind === "reversal" ? null : item.reversed ? t("states.reversed") : t("states.recorded")].filter(Boolean).join(" · ")}</span>
                        {kind === "statement" && item.methodLabel && <span className="text-muted-foreground truncate text-xs">{item.methodLabel}</span>}
                        {item.reversed && <span className="text-muted-foreground text-xs sm:hidden">{t("states.reversed")}</span>}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground tabular-nums max-sm:hidden">
                      {day(item.date)}
                    </TableCell>
                    <TableCell className="max-sm:hidden">
                      <StatusBadge tone={item.kind === "reversal" ? "neutral" : item.reversed ? "warning" : "success"}
                        label={item.kind === "reversal" ? label(item) : item.reversed ? t("states.reversed") : t("states.recorded")} dot />
                    </TableCell>
                    <TableCell className="text-end font-medium tabular-nums">
                      {formatCents(item.amountCents, item.currency, locale)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <ReceiptDonorCard donor={{ name: donorName, numbers: sections.map((section) => ({ label: kind === "receipt" ? t("receipt.title") : section.currency, value: `#${section.number}` })) }} />
      </div>

      <Card className="gap-2">
        <CardContent className="space-y-2 text-sm">
          <p className="font-medium">{message}</p>
          {footer ? <p className="text-muted-foreground whitespace-pre-wrap break-words" data-receipt-footer="">{footer}</p>
            : <p className="text-muted-foreground print:hidden">{t("receipt.noFooter")}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
