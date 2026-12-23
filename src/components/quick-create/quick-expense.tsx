"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMinistryToday } from "@/components/crm/ministry-time-zone";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { useRequest } from "@/hooks/use-request";
import { fundraisingCurrencies, looksLikeAccountNumber, parseCents } from "@/lib/fundraising";
import { notify } from "@/lib/toast";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "./quick-form";

/** Create > Expense in place: Finance's "Add expense" fields and service (`POST .../giving/ledger/expenses`), with one idempotency key per sheet. */
export function QuickExpense({ tenantId, onClose, onSaved }: { tenantId: string; onClose: () => void; /** A screen that holds its own list reads it again. */ onSaved?: () => void }) {
  const t = useTranslations("QuickCreate"), fields = useTranslations("Ledger.fields"), f = useTranslations("Fundraising"), request = useRequest(), router = useRouter();
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]), [currency, setCurrency] = useState(""), chosen = useRef(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [date] = useState(useMinistryToday()), key = useRef(crypto.randomUUID());
  useEffect(() => {
    let live = true;
    // The project list and the last currency are conveniences: without them the form still saves.
    void request<{ campaigns: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/campaigns`, { method: "GET" }).then((result) => { if (live && result.ok) setCampaigns(result.data.campaigns); });
    void request<{ entries: { currency: string }[] }>(`/api/workspaces/${tenantId}/giving/ledger`, { method: "GET" }).then((result) => {
      // Empty until the ministry's last currency is known, so no other one is ever shown first; a choice the person makes stays.
      if (live && !chosen.current && result.ok) setCurrency(result.data.entries[0]?.currency ?? "USD");
    });
    return () => { live = false; };
  }, [request, tenantId]);
  async function submit(data: FormData) {
    const value = (name: string) => String(data.get(name) ?? "").trim() || null;
    const amountCents = parseCents(String(data.get("amount") ?? ""));
    if (!amountCents) return setError(f("invalidAmount"));
    if (!value("date")) return setError(f("dateRequired"));
    if (!value("category")) return setError(t("expenseCategory"));
    if (looksLikeAccountNumber(value("note"))) return setError(f("accountNumber"));
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/giving/ledger/expenses`, { method: "POST", headers: { "Idempotency-Key": key.current },
      body: { amountCents, currency, date: value("date"), category: value("category"), note: value("note"), campaignId: value("campaignId") } });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    notify.success(t("expenseSaved")); onClose(); onSaved?.(); router.refresh();
  }
  return <QuickSheet formId="expense" title={t("expenseTitle")} submitLabel={t("addExpense")} busyLabel={f("saving")} busy={busy} submitDisabled={!currency} error={error} onClose={onClose} onSubmit={(data) => void submit(data)}>
    <div className="grid grid-cols-[1fr_7rem] gap-[10px]">
      <QuickField id="qe-amount" label={f("fields.amount")}><Input id="qe-amount" name="amount" inputMode="decimal" autoComplete="off" required /></QuickField>
      <QuickField id="qe-currency" label={f("fields.currency")}>
        <NativeSelect id="qe-currency" value={currency} className="w-full" onChange={(event) => { chosen.current = true; setCurrency(event.target.value); }}>
          {!currency && <NativeSelectOption value="" disabled>{t("chooseCurrency")}</NativeSelectOption>}
          {fundraisingCurrencies.map((code) => <NativeSelectOption key={code} value={code}>{code}</NativeSelectOption>)}
        </NativeSelect>
      </QuickField>
    </div>
    <QuickField id="qe-category" label={fields("category")}><Input id="qe-category" name="category" required maxLength={80} placeholder={fields("categoryPlaceholder")} autoComplete="off" /></QuickField>
    <QuickField id="qe-date" label={fields("date")}><DatePicker id="qe-date" name="date" required defaultValue={date} /></QuickField>
    {campaigns.length > 0 && <QuickField id="qe-project" label={f("fields.campaign")} optional={t("optional")}>
      <NativeSelect id="qe-project" name="campaignId" defaultValue="" className="w-full">
        <NativeSelectOption value="">{f("fields.noCampaign")}</NativeSelectOption>{campaigns.map((campaign) => <NativeSelectOption key={campaign.id} value={campaign.id}>{campaign.name}</NativeSelectOption>)}
      </NativeSelect>
    </QuickField>}
    <QuickField id="qe-note" label={fields("note")} optional={t("optional")}><Input id="qe-note" name="note" maxLength={500} autoComplete="off" /></QuickField>
  </QuickSheet>;
}
