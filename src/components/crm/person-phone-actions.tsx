"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Clock, DollarSign } from "lucide-react";
import { PersonActionRows } from "@/components/crm/person-action-rows";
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
  return <>
    <PersonActionRows className="hidden phone-page:block" actions={[
      ...(followUp ? [{ id: "followUp", icon: Clock, title: t("scheduleFollowUp"), note: t("followUpRowNote"), onSelect: () => setOpen("followUp") }] : []),
      ...(gift ? [{ id: "gift", icon: DollarSign, title: t("giftRow"), note: t("giftRowNote"), onSelect: () => setOpen("gift") }] : []),
    ]} />
    {open === "followUp" && <QuickTask kind="followUp" tenantId={tenantId} person={person} onClose={() => setOpen(null)} />}
    {open === "gift" && <QuickGift tenantId={tenantId} person={person} onClose={() => setOpen(null)} />}
  </>;
}
