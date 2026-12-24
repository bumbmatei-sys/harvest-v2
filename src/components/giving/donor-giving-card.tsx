/** Derived from Shadcn UI Kit item profile-block6 (premium), registry retrieved 2026-12-10, approved 2026-12-10 (Manual giving screens). Kit code; local changes: docs/ui-sources.md. */
"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { printableDay } from "@/lib/calendar-day";
import { FileText, Plus, ScrollText } from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { GeneralGiftDialog } from "@/components/fundraising/giving-dialogs";
import { formatCents } from "@/lib/fundraising";
import { dayDate } from "@/lib/ministry-ledger";
import { giftStateMap, giftStates, givingDestination, givingYears, type DonorHistory, type GiftState, type GivingNames } from "@/lib/manual-giving";

const statusDot: Record<GiftState, string> = {
  recorded: "bg-success",
  refunded: "bg-destructive",
  corrected: "bg-warning",
};

/**
 * The person's Giving tab (CRM person page): totals per currency (never added across currencies), first and last gift and the gift count, a
 * Statement link per calendar year, and every gift with its campaign or fund, method, state (recorded, refunded or corrected), date, amount and a
 * receipt link. Owners and admins only (the page renders it for giving:read_donors).
 */
export function DonorGivingCard({ tenantId, contact, history, names, campaigns }: {
  tenantId: string; contact: { id: string; name: string }; history: DonorHistory; names: GivingNames; campaigns: { id: string; name: string }[];
}) {
  const t = useTranslations("ManualGiving"), format = useFormatter(), locale = useLocale(), router = useRouter();
  const [filter, setFilter] = React.useState("all");
  const states = React.useMemo(() => giftStateMap(history.entries), [history.entries]);
  const gifts = history.entries.filter((entry) => entry.kind === "gift").reverse();
  const rows = filter === "all" ? gifts : gifts.filter((gift) => states.get(gift.id) === filter);
  const day = (value: string) => format.dateTime(printableDay(dayDate(value)), { dateStyle: "medium" });
  const years = givingYears(history.entries);

  return (
    <Card className="w-full" data-donor-giving="">
      <CardHeader>
        <CardTitle><h2>{t("donor.title")}</h2></CardTitle>
        <CardDescription className="text-xs">
          {history.firstGiftDate ? [t("donor.first") + " " + day(history.firstGiftDate), t("donor.last") + " " + day(history.lastGiftDate!)].join(" · ") : t("donor.empty")}
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger size="sm" className="w-32 max-lg:min-h-11" aria-label={t("donor.filter")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all" className="max-lg:min-h-11">{t("donor.all")}</SelectItem>
              {giftStates.map((state) => <SelectItem key={state} value={state} className="max-lg:min-h-11">{t(`states.${state}`)}</SelectItem>)}
            </SelectContent>
          </Select>
          <GeneralGiftDialog endpoint={`/api/workspaces/${tenantId}/giving`} tenantId={tenantId} campaigns={campaigns} defaults={{ person: { id: contact.id, label: contact.name }, currency: history.totals[0]?.currency }}
            onSaved={() => router.refresh()}
            trigger={<Button size="sm" variant="outline" className="max-lg:size-11 max-lg:p-0" aria-label={t("donor.recordGift")}><Plus aria-hidden="true" /><span className="max-lg:sr-only">{t("donor.recordGift")}</span></Button>} />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-4 px-0">
        <dl className="grid grid-cols-2 gap-3 px-4 sm:grid-cols-4" data-donor-totals="">
          {history.totals.map((total) => (
            <div key={total.currency} className="rounded-lg border px-3 py-2" data-donor-total={total.currency}>
              <dt className="text-muted-foreground text-xs">{t("donor.totals", { currency: total.currency })}</dt>
              <dd className="font-mono text-sm font-medium">{formatCents(total.amountCents, total.currency, locale)}</dd>
            </div>
          ))}
          <div className="rounded-lg border px-3 py-2">
            <dt className="text-muted-foreground text-xs">{t("donor.count")}</dt>
            <dd className="text-sm font-medium tabular-nums" data-donor-count="">{format.number(history.count)}</dd>
          </div>
        </dl>
        {years.length > 0 && <div className="flex flex-wrap items-center gap-2 px-4" role="group" aria-label={t("donor.statements")}>
          {years.map((year) => (
            <Button key={year} asChild size="sm" variant="outline" className="max-lg:min-h-11">
              <Link href={`/workspaces/${tenantId}/crm/people/${contact.id}/statements/${year}`}><ScrollText aria-hidden="true" />{t("donor.statementFor", { year })}</Link>
            </Button>
          ))}
        </div>}
        {rows.length === 0 ? <p className="text-muted-foreground px-4 py-6 text-center text-sm">{t("donor.empty")}</p> :
        <Table aria-label={t("donor.title")}>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t("columns.gift")}</TableHead>
              <TableHead className="max-sm:hidden">{t("columns.status")}</TableHead>
              <TableHead className="max-sm:hidden">{t("columns.date")}</TableHead>
              <TableHead className="text-right">{t("columns.amount")}</TableHead>
              <TableHead className="w-12 pr-4">
                <span className="sr-only">{t("receipt.title")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((gift) => {
              const state = states.get(gift.id) ?? "recorded";
              return (
              <TableRow key={gift.id} data-donor-gift={state}>
                <TableCell className="pl-4 whitespace-normal">
                  <p className="font-medium">{givingDestination(gift, names) ?? t("general")}</p>
                  <p className="text-muted-foreground text-xs">
                    {gift.methodLabel ?? t("columns.gift")}
                    <span className="sm:hidden">{t("donor.withDate", { date: day(gift.date) })}</span>
                  </p>
                </TableCell>
                <TableCell className="max-sm:hidden">
                  <Badge variant="outline">
                    <span className={cn("size-1.5 rounded-full", statusDot[state])} />
                    {t(`states.${state}`)}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground text-xs max-sm:hidden">{day(gift.date)}</TableCell>
                <TableCell className="text-right">
                  <p className={cn("font-mono text-xs font-medium", state !== "recorded" && "text-muted-foreground line-through")}>{formatCents(gift.amountCents, gift.currency, locale)}</p>
                  <p className="text-muted-foreground text-xs sm:hidden">{t(`states.${state}`)}</p>
                </TableCell>
                <TableCell className="pr-4">
                  <Button asChild variant="ghost" size="icon-sm" className="max-lg:size-11">
                    <Link href={`/workspaces/${tenantId}/giving/gifts/${gift.id}/receipt`} aria-label={t("donor.receiptFor", { date: day(gift.date) })}>
                      <FileText />
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>}
      </CardContent>
    </Card>
  );
}
