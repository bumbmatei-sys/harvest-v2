/** Derived from Shadcn UI Kit item tables15 (premium), registry retrieved 2026-11-16, approved 2026-11-16 (Kit PR 6), reuse approved 2026-12-10 (HC-18 referral screens; no new kit item), as follow-up-queue.tsx on the shared DataTable. Visual reference only; local changes: docs/ui-sources.md. */
"use client";
import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { useRequest } from "@/hooks/use-request";
import { churchLabel, isPending, referralReference, referralTone, type ReferralListItem } from "@/lib/church-referral-ui";
import { notify } from "@/lib/toast";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable, type DataTableColumn, type DataTableRow } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";

/**
 * Referrals this ministry sent: the receiving church's published public name (a neutral label when it has none), the state and who is responsible
 * (this ministry until the receiving liaison accepts). The sending church sees status only, never the person's details again. A pending referral can be withdrawn; the route checks the sender, the state and the version.
 */
export function ReferralSentList({ tenantId, items, pagination }: { tenantId: string; items: readonly ReferralListItem[]; pagination?: React.ReactNode }) {
  const t = useTranslations("ChurchReferrals"), format = useFormatter(), request = useRequest(), router = useRouter();
  const [withdrawing, setWithdrawing] = useState<ReferralListItem | null>(null);
  const columns: DataTableColumn[] = [
    { id: "church", header: t("columns.church"), card: "title" },
    { id: "referral", header: t("columns.referral") },
    { id: "state", header: t("columns.state") },
    { id: "sent", header: t("columns.sent"), showFrom: "@md" },
    { id: "responsible", header: t("columns.responsible"), showFrom: "@lg" },
    { id: "until", header: t("columns.until"), showFrom: "@lg" },
    { id: "actions", header: t("columns.actions"), srOnlyHeader: true, align: "end", card: "actions" },
  ];
  const rows: DataTableRow[] = items.map((item) => {
    const reference = t("reference", { reference: referralReference(item.id) });
    const church = churchLabel(item.counterpartName, t("unnamedChurch"));
    return { id: item.id, label: `${church} ${reference}`, cells: {
      church: <span className="font-medium" data-sent-church={item.id}>{church}</span>,
      referral: <span className="text-muted-foreground" data-sent-referral={item.id}>{reference}</span>,
      state: <StatusBadge tone={referralTone(item.state)} label={t(`states.${item.state}`)} dot />,
      sent: <time dateTime={item.sentAt}>{format.dateTime(new Date(item.sentAt), "date")}</time>,
      responsible: t(item.responsibleTenant === tenantId ? "responsibleUs" : "responsibleThem"),
      until: <time dateTime={item.expiresAt}>{format.dateTime(new Date(item.expiresAt), "date")}</time>,
      actions: isPending(item.state) ? <Button type="button" variant="outline" size="sm" onClick={() => setWithdrawing(item)} aria-label={t("withdraw.label", { reference })} data-referral-withdraw="">{t("withdraw.open")}</Button> : null,
    } };
  });
  return <>
    <DataTable label={t("sent.label")} columns={columns} rows={rows} pagination={pagination} empty={<EmptyState illustration="emptyPeople" icon={Send} title={t("sent.empty")} />} />
    <ConfirmDialog open={withdrawing !== null} onOpenChange={(next) => { if (!next) setWithdrawing(null); }} title={t("withdraw.title")} description={t("withdraw.body")}
      cancelLabel={t("actions.keep")} confirmLabel={t("withdraw.confirm")}
      onConfirm={async () => {
        if (!withdrawing) return;
        const result = await request(`/api/workspaces/${tenantId}/church-referrals/${withdrawing.id}`, { method: "PATCH", body: { action: "withdraw", version: withdrawing.version } });
        if (!result.ok) return result.error;
        notify.success(t("withdraw.done"), { id: "referral-withdraw" });
        router.refresh();
      }} />
  </>;
}
