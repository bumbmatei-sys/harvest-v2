"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Ellipsis } from "lucide-react";

import { ConfirmDialog } from "@/components/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { SentRequest } from "@/lib/inquiries";

export const requestDay = (value: string, locale: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));

/** One request the person sent a church: what they asked, where it stands and the answer. Withdrawing is in the menu and asks first, because it removes the words. */
export function RequestCard({ request, title, onWithdraw }: { request: SentRequest; title: string; /** Resolves to false when it did not work. */ onWithdraw: (id: string) => Promise<boolean> }) {
  const t = useTranslations("Requests"), shared = useTranslations("Inquiries"), locale = useLocale();
  const [asking, setAsking] = useState(false);
  return <Card className="gap-2 px-4 py-3" data-request="">
    <div className="flex items-center gap-2">
      <h3 className="min-w-0 flex-1 truncate font-medium">{title}</h3><Badge variant="secondary">{shared(`statuses.${request.status}`)}</Badge>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" className="size-11" aria-label={shared("actions", { name: title })}><Ellipsis aria-hidden="true" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end"><DropdownMenuItem className="min-h-11" onSelect={() => setAsking(true)}>{shared("withdraw")}</DropdownMenuItem></DropdownMenuContent>
      </DropdownMenu>
    </div>
    {request.visitOn && <p className="text-sm text-muted-foreground">{requestDay(request.visitOn, locale)}</p>}
    <p className="text-sm whitespace-pre-line break-words">{request.message}</p>
    {request.reply && <p className="rounded-lg bg-muted px-3 py-2 text-sm whitespace-pre-line break-words">{request.reply}</p>}
    <ConfirmDialog tone="neutral" open={asking} onOpenChange={setAsking} title={t("withdrawTitle")} description={t("withdrawDescription")}
      confirmLabel={shared("withdraw")} cancelLabel={t("cancel")} onConfirm={async () => { if (!await onWithdraw(request.id)) return shared("failed"); }} />
  </Card>;
}
