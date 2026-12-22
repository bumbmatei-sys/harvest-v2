"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp, UserRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RecordPicker, type PickerItem } from "@/components/crm/record-picker";
import { useRequest } from "@/hooks/use-request";
import { fundraisingCurrencies, looksLikeAccountNumber, parseCents } from "@/lib/fundraising";
import { notify } from "@/lib/toast";
import { QuickField, QuickSheet } from "./quick-form";

const pad = (value: number) => String(value).padStart(2, "0");
const today = () => { const now = new Date(); return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; };
const methods = ["cash", "transfer", "check", "card"] as const;

/**
 * Record gift (navigation reference `form()`): the short sheet over the Gifts service (`POST .../giving/gifts`), with that screen's rules: a valid amount and date,
 * a campaign or a fund name (not both), no account numbers, the ministry's own confirmation, and one idempotency key per sheet. Rarely used fields sit under
 * "More details". The Gifts screen keeps its full form.
 */
export function QuickGift({ tenantId, ministryName, person: preset, onClose }: { tenantId: string; ministryName?: string; /** The person page's Record gift fills the donor in. */ person?: PickerItem; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), f = useTranslations("Fundraising"), giving = useTranslations("ManualGiving"), request = useRequest(), router = useRouter();
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [person, setPerson] = useState<PickerItem | null>(preset ?? null), [currency, setCurrency] = useState("USD"), [agreed, setAgreed] = useState(false), [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [date] = useState(today), key = useRef(crypto.randomUUID());
  useEffect(() => {
    let live = true;
    // The campaign picker is optional: a member without campaigns:read, or a failed read, simply names the fund by hand.
    void request<{ campaigns: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/campaigns`, { method: "GET" }).then((result) => { if (live && result.ok) setCampaigns(result.data.campaigns.map(({ id, name }) => ({ id, name }))); });
    return () => { live = false; };
  }, [request, tenantId]);
  async function submit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? "").trim() || null;
    const amountCents = parseCents(String(form.get("amount") ?? ""));
    if (!amountCents) return setError(f("invalidAmount"));
    if (!value("giftDate")) return setError(f("dateRequired"));
    const campaignId = value("campaignId"), fundName = value("fundName");
    if (campaignId && fundName) return setError(giving("campaignOrFund"));
    if (looksLikeAccountNumber(value("methodLabel")) || looksLikeAccountNumber(value("reference"))) return setError(f("accountNumber"));
    if (!agreed) return setError(t("giftConfirm"));
    setBusy(true); setError("");
    const result = await request(`/api/workspaces/${tenantId}/giving/gifts`, { method: "POST", headers: { "Idempotency-Key": key.current }, body: {
      amountCents, currency, giftDate: value("giftDate"), campaignId, fundName, contactId: person?.id ?? null, supporterName: person ? null : value("supporterName"),
      methodLabel: value("methodLabel"), reference: value("reference"), confirmed: true } });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    notify.success(t("giftSaved")); onClose(); router.refresh();
  }
  return <QuickSheet formId="gift" title={t("giftSheetTitle")} context={ministryName && t("giftContext", { name: ministryName })} submitLabel={giving("recordGift")} busyLabel={f("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    <QuickField id="qg-amount" label={t("amountIn", { currency })}><Input id="qg-amount" name="amount" inputMode="decimal" autoComplete="off" placeholder={t("amountPlaceholder")} className="text-[29px] font-semibold" /></QuickField>
    <QuickField id="qg-donor" label={t("donor")}>
      <div className="flex h-12 items-center gap-2 rounded-[12px] border bg-[var(--hv-field)] px-3">
        <UserRound className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
        <span id="qg-donor" data-gift-person="" className={person ? "min-w-0 flex-1 truncate text-sm" : "text-muted-foreground min-w-0 flex-1 truncate text-sm"}>{person?.label ?? t("anonymous")}</span>
        <RecordPicker endpoint={`/api/workspaces/${tenantId}/contacts`} toItem={(row) => ({ id: String(row.id), label: String(row.name) })} exclude={person ? [person.id] : []} title={giving("choosePerson")}
          placeholder={giving("searchPeople")} emptyLabel={giving("noPeople")} align="end"
          trigger={<Button type="button" size="sm" variant="ghost" className="h-11 text-xs" aria-label={person ? giving("changePerson") : giving("choosePerson")}>{person ? giving("change") : giving("choose")}</Button>} onSelect={(item) => setPerson(item)} />
        {person && <Button type="button" size="icon" variant="ghost" className="size-11" aria-label={giving("clearPerson")} onClick={() => setPerson(null)}><X aria-hidden="true" /></Button>}
      </div>
    </QuickField>
    {campaigns.length > 0
      ? <QuickField id="qg-campaign" label={t("fund")}><NativeSelect id="qg-campaign" name="campaignId" defaultValue="" className="w-full">
          <NativeSelectOption value="">{t("noFund")}</NativeSelectOption>{campaigns.map((campaign) => <NativeSelectOption key={campaign.id} value={campaign.id}>{campaign.name}</NativeSelectOption>)}
        </NativeSelect></QuickField>
      : <QuickField id="qg-fund" label={t("fund")}><Input id="qg-fund" name="fundName" maxLength={120} autoComplete="off" placeholder={giving("fields.fundPlaceholder")} /></QuickField>}
    <div className="grid grid-cols-2 gap-[10px]">
      <QuickField id="qg-date" label={t("received")}><Input id="qg-date" name="giftDate" type="date" required defaultValue={date} /></QuickField>
      <QuickField id="qg-method" label={t("method")}>
        <Input id="qg-method" name="methodLabel" maxLength={80} autoComplete="off" list="qg-methods" />
        <datalist id="qg-methods">{methods.map((method) => <option key={method} value={t(`methods.${method}`)} />)}</datalist>
      </QuickField>
    </div>
    <QuickField id="qg-reference" label={t("reference")}><Input id="qg-reference" name="reference" maxLength={120} autoComplete="off" /></QuickField>
    <Button type="button" variant="ghost" className="min-h-11 justify-start px-0 text-sm" aria-expanded={more} onClick={() => setMore((open) => !open)}>
      {t("moreDetails")}{more ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
    </Button>
    {/* Hidden rather than removed, so what was typed here still goes with the gift. */}
    <div hidden={!more} className="flex flex-col gap-[15px]">
      <QuickField id="qg-currency" label={f("fields.currency")}><NativeSelect id="qg-currency" value={currency} className="w-full" onChange={(event) => setCurrency(event.target.value)}>
        {fundraisingCurrencies.map((code) => <NativeSelectOption key={code} value={code}>{code}</NativeSelectOption>)}
      </NativeSelect></QuickField>
      {!person && <QuickField id="qg-name" label={giving("fields.supporterName")}><Input id="qg-name" name="supporterName" maxLength={120} autoComplete="off" /></QuickField>}
      {campaigns.length > 0 && <QuickField id="qg-fund" label={giving("fields.fund")}><Input id="qg-fund" name="fundName" maxLength={120} autoComplete="off" placeholder={giving("fields.fundPlaceholder")} /></QuickField>}
    </div>
    <Field orientation="horizontal" className="min-h-11">
      <Checkbox id="qg-confirm" checked={agreed} onCheckedChange={(checked) => setAgreed(checked === true)} />
      <FieldLabel htmlFor="qg-confirm" className="text-sm font-normal">{f("attest")}</FieldLabel>
    </Field>
  </QuickSheet>;
}
