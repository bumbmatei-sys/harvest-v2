"use client";
import { CalendarDays, ChartColumn, CircleHelp, CreditCard, DollarSign, FileText, Folder, Heart, History, Info, LayoutGrid, Link2, Mail, ReceiptText, Send, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { SettingsList, type SettingsListGroup, type SettingsListRow } from "@/components/settings/settings-list";
import { useSoonRows } from "@/components/settings/soon-rows";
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
export function ComingSoonScreen({ id, owner, tenantId, email, receiptsHref, givingHref, onOpen }: { id: ComingSoonId; owner: boolean; tenantId?: string; email: string; /** The receipt settings page, where the viewer may open it. */ receiptsHref?: string; /** Ways to give (bank transfer and online links), likewise. */ givingHref?: string; onOpen: (key: string) => void }) {
  const t = useTranslations("SettingsDialog"), plans = useTranslations("Plans"), soon = useSoonRows();
  const open = (key: string, icon: LucideIcon, label: string, to: string): SettingsListRow => ({ id: key, kind: "open", icon, label, onSelect: () => onOpen(to) });
  // What the reference lists on these pages, with what exists today opening and the rest coming soon.
  const pages: Partial<Record<ComingSoonId, SettingsListGroup[]>> = {
    apps: [{ id: "connections", label: t("soon.personalConnections"), rows: [...soon(Mail, ["emailCalendar"]), ...soon(Folder, ["cloudFiles"])] }],
    finance: [
      { id: "preferences", label: t("rootRows.finance"), rows: soon(DollarSign, ["defaultCurrency", "fiscalYear", "defaultFund"]) },
      { id: "receipts", label: t("soon.receipts"), rows: [...(receiptsHref ? [{ id: "receipt-footer", kind: "link" as const, icon: ReceiptText, label: t("moduleRows.receiptFooter"), href: receiptsHref }] : soon(ReceiptText, ["receiptFooter"])), ...soon(Mail, ["emailReceipts"])] },
      { id: "setup", label: t("soon.financeSetup"), rows: [open("categories", LayoutGrid, t("soon.categories"), "modules/finance"), open("giving-preferences", Heart, t("soon.givingPreferences"), "modules/giving"), open("payment-connections", CreditCard, t("rootRows.payments"), "help/soon/payments")] },
    ],
    payments: [{ id: "ways", label: t("soon.waysToGive"), rows: givingHref
      ? (["bankTransfer", "onlineGiving"] as const).map((row) => ({ id: row, kind: "link" as const, icon: row === "bankTransfer" ? CreditCard : Heart, label: t(`soonRows.${row}`), href: givingHref }))
      : [...soon(CreditCard, ["bankTransfer"]), ...soon(Heart, ["onlineGiving"])] }],
    legal: [{ id: "policies", label: t("soon.policies"), rows: [...soon(FileText, ["termsOfService"]), ...soon(ShieldCheck, ["privacyPolicy"]), ...soon(Users, ["guidelines"])] }],
    about: [{ id: "application", label: t("soon.application"), rows: [...soon(Info, ["version"]), open("help", CircleHelp, t("rootRows.help"), "help"), open("terms", FileText, t("rootRows.legal"), "help/soon/legal")] }],
  };
  const billing = id === "billing" && owner;
  const { plan } = useRootHints(email, { tenantId: billing ? tenantId : undefined, plan: billing });
  const Icon = comingSoonIcons[id];
  return <div className="max-w-xl" data-settings-screen={`help/soon/${id}`}>
    <div className="st-card st-group"><div className="st-empty">
      <span className="st-tile"><Icon aria-hidden="true" className="size-[22px]" /></span>
      <h3>{t(`soon.title.${id}`)}</h3><p>{t(billing ? "soon.billingLine" : "soon.line")}</p>
    </div></div>
    {pages[id] && <SettingsList groups={pages[id]} />}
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
