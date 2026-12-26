/** Derived from Shadcn UI Kit item list-block18 (premium), registry retrieved 2026-12-05, approved 2026-12-05 (ministry administration screens), reuse approved 2026-12-10 (HC-18 referral screens; no new kit item): divided Item rows (letter avatar, title, a dated line, the row actions at the end), as in invitation-list.tsx. Local changes: docs/ui-sources.md. */
"use client";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { churchLabel, recipientCanOpen, referralReference, referralTone, type ReferralListItem } from "@/lib/church-referral-ui";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { ReferralActions } from "./referral-actions";
import { firstCharacter } from "@/lib/initials";

/**
 * Received referrals for the signed-in liaison: the sending church's published public name (a neutral label when it has none) and lifecycle metadata.
 * The list carries none of the person's details. A pending or accepted referral opens its detail, which is the audited disclosure; a declined one
 * stays listed with its state but can no longer be opened.
 */
export function ReferralInbox({ tenantId, items }: { tenantId: string; items: readonly ReferralListItem[] }) {
  const t = useTranslations("ChurchReferrals"), format = useFormatter();
  if (items.length === 0) return <EmptyState illustration="emptyMessages" title={t("inbox.empty")} />;
  const date = (value: string) => format.dateTime(new Date(value), { day: "numeric", month: "short" });
  return <ItemGroup aria-label={t("inbox.label")} className="gap-0 rounded-xl border bg-card px-4 shadow-soft has-data-[size=sm]:gap-0" data-referral-inbox="">
    {items.map((item) => {
      const reference = t("reference", { reference: referralReference(item.id) }), open = recipientCanOpen(item.state);
      const church = churchLabel(item.counterpartName, t("unnamedChurch"));
      const title = <><span data-referral-church="">{church}</span>{" "}<span className="font-normal text-muted-foreground">{reference}</span></>;
      return <Item key={item.id} role="listitem" size="sm" className="flex-wrap rounded-none border-x-0 border-t-0 border-b-border px-0 last:border-b-0" data-referral-row={item.id} data-state={item.state}>
        <ItemMedia><Avatar className="border"><AvatarFallback aria-hidden="true">{firstCharacter(church).toUpperCase()}</AvatarFallback></Avatar></ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle className="max-w-full flex-wrap">
            {open ? <Link href={`/workspaces/${tenantId}/connect/referrals/${item.id}`} className="inline-flex min-h-11 flex-wrap items-center gap-x-2 underline-offset-4 hover:underline lg:min-h-0">{title}</Link> : <span className="inline-flex flex-wrap items-center gap-x-2">{title}</span>}
            <StatusBadge tone={referralTone(item.state)} label={t(`states.${item.state}`)} dot />
          </ItemTitle>
          <ItemDescription className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="whitespace-nowrap">{t("sentOn", { date: date(item.sentAt) })}</span>
            <span className="whitespace-nowrap">{t("readableUntil", { date: date(item.expiresAt) })}</span>
          </ItemDescription>
        </ItemContent>
        <ItemActions className="gap-1 max-sm:w-full max-sm:justify-end">
          <ReferralActions tenantId={tenantId} id={item.id} state={item.state} version={item.version} layout="row" />
          {open && <Button asChild variant="ghost" size="icon-responsive" aria-label={t("inbox.open", { reference })}><Link href={`/workspaces/${tenantId}/connect/referrals/${item.id}`}><ChevronRight aria-hidden="true" /></Link></Button>}
        </ItemActions>
      </Item>;
    })}
  </ItemGroup>;
}
