"use client";
import { ChartColumn, CreditCard, FileText, History, Info, Link2, ReceiptText, Send, CalendarDays, DollarSign, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { SettingsList } from "@/components/settings/settings-list";
import { useRootHints } from "@/components/settings/use-root-hints";
import { Button } from "@/components/ui/button";

/** The rows that have nothing behind them yet, with the icon each shows in the list. */
export const comingSoonIcons = { payments: CreditCard, billing: ReceiptText, audit: History, apps: Link2, legal: FileText, about: Info, purchases: ReceiptText, referrals: Send, calendar: CalendarDays, finance: DollarSign } as const satisfies Record<string, LucideIcon>;
export type ComingSoonId = keyof typeof comingSoonIcons;
export const isComingSoon = (value: string | null): value is ComingSoonId => value !== null && Object.hasOwn(comingSoonIcons, value);

/**
 * The one screen behind every "Coming soon" row, as the reference's Billing page: an icon tile, "X is coming soon" and one line. Billing also lists what
 * there is today (the current plan, no payment method, no invoices) and opens Plan and usage. Nothing here buys, connects or sends anything.
 */
export function ComingSoonScreen({ id, owner, tenantId, email, onOpen }: { id: ComingSoonId; owner: boolean; tenantId?: string; email: string; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), plans = useTranslations("Plans");
  const billing = id === "billing" && owner;
  const { plan } = useRootHints(email, { tenantId: billing ? tenantId : undefined, plan: billing });
  const Icon = comingSoonIcons[id];
  return <div className="max-w-xl" data-settings-screen={`help/soon/${id}`}>
    <div className="st-card st-group"><div className="st-empty">
      <span className="st-tile"><Icon aria-hidden="true" className="size-[22px]" /></span>
      <h3>{t(`soon.title.${id}`)}</h3><p>{t(billing ? "soon.billingLine" : "soon.line")}</p>
    </div></div>
    {billing && <>
      <SettingsList groups={[{ id: "billing", label: t("soon.billingInformation"), rows: [
        { id: "current-plan", kind: "value", icon: ChartColumn, label: t("soon.currentPlan"), value: plan ? plans(`names.${plan}`) : undefined },
        { id: "payment-method", kind: "value", icon: CreditCard, label: t("soon.paymentMethod"), value: t("soon.none") },
        { id: "invoices", kind: "value", icon: FileText, label: t("soon.invoices"), value: t("soon.none") },
      ] }]} />
      <div className="st-stack"><Button type="button" variant="outline" className="min-h-12 w-full rounded-xl" onClick={() => onOpen("plan")}>{t("soon.viewPlan")}</Button></div>
    </>}
  </div>;
}
