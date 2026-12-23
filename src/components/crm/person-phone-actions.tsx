"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Clock, DollarSign, type LucideIcon } from "lucide-react";
import { AppTile } from "@/components/phone-nav/app-dock";
import { Card, CardContent } from "@/components/ui/card";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { QuickGift } from "@/components/quick-create/quick-gift";
import { QuickTask } from "@/components/quick-create/quick-task";

/**
 * The person page's two follow-on actions on a phone (navigation reference, `person()`): Schedule follow-up and Record gift, each the quick-create
 * form of the phone Create sheet, opened in place with this person filled in. Each row shows only when the member may do it; nothing is sent.
 */
export function PersonPhoneActions({ tenantId, person, followUp, gift }: { tenantId: string; person: { id: string; label: string }; followUp: boolean; gift: boolean }) {
  const t = useTranslations("QuickCreate");
  const [open, setOpen] = useState<"followUp" | "gift" | null>(null);
  if (!followUp && !gift) return null;
  const row = (kind: "followUp" | "gift", Icon: LucideIcon, title: string, note: string) => <div role="listitem" className="border-b last:border-b-0">
    <Item asChild size="sm" className="min-h-14 w-full flex-nowrap rounded-none px-0 py-2 text-start">
      <button type="button" data-person-action={kind} onClick={() => setOpen(kind)}>
        <ItemMedia className="self-center! translate-y-0!"><AppTile app={{ icon: Icon, tone: kind === "gift" ? "green" : "blue" }} className="size-10 rounded-[12px]" /></ItemMedia>
        <ItemContent className="gap-0"><ItemTitle>{title}</ItemTitle><ItemDescription className="text-xs">{note}</ItemDescription></ItemContent>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </Item>
  </div>;
  return <>
    <Card className="hidden py-0 phone-page:flex" data-person-actions=""><CardContent className="px-4"><ItemGroup>
      {followUp && row("followUp", Clock, t("scheduleFollowUp"), t("followUpRowNote"))}
      {gift && row("gift", DollarSign, t("giftRow"), t("giftRowNote"))}
    </ItemGroup></CardContent></Card>
    {open === "followUp" && <QuickTask kind="followUp" tenantId={tenantId} person={person} onClose={() => setOpen(null)} />}
    {open === "gift" && <QuickGift tenantId={tenantId} person={person} onClose={() => setOpen(null)} />}
  </>;
}
