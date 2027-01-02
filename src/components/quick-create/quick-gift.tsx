"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PersonRow } from "@/components/crm/person-field";
import type { PickerItem } from "@/components/crm/record-picker";
import { useRequest } from "@/hooks/use-request";
import { useEntrySend } from "@/hooks/use-entry-send";
import { AlreadySavedQuestion } from "@/components/already-saved-question";
import { centsText, fundraisingCurrencies, looksLikeAccountNumber, parseCents } from "@/lib/fundraising";
import { notify } from "@/lib/toast";
import { DatePicker } from "@/components/date-field";
import { useMinistryToday } from "@/components/crm/ministry-time-zone";
import { QuickField, QuickSheet } from "./quick-form";

const methods = ["cash", "transfer", "check", "card"] as const;
type Method = (typeof methods)[number] | "other";
/** What a screen already knows about the gift: a recurring gift's due date, or a person's page. */
export type GiftDefaults = { person?: PickerItem | null; supporterName?: string | null; amountCents?: string; currency?: string; giftDate?: string };

/**
 * The one "record gift" window (founder, 24 Dec 2026): Create > Record gift, the Gifts screen, a person's page and a recurring gift's due date all open it.
 *
 * Record gift (navigation reference `form()`): the short sheet over the Gifts service (`POST .../giving/gifts`), with that screen's rules: a valid amount and date,
 * a campaign or a fund name (not both), no account numbers, the ministry's own confirmation, and one idempotency key per sheet. Rarely used fields sit under
 * "More details".
 */
export function QuickGift({ tenantId, person: preset, defaults, onSaved, onClose }: {
  tenantId: string; /** The person page's Record gift fills the donor in. */ person?: PickerItem; defaults?: GiftDefaults; /** For a list kept in the browser, which a server refresh does not reload. */ onSaved?: () => void; onClose: () => void;
}) {
  const t = useTranslations("QuickCreate"), f = useTranslations("Fundraising"), giving = useTranslations("ManualGiving"), request = useRequest(), router = useRouter();
  const [campaigns, setCampaigns] = useState<{ id: string; name: string }[]>([]);
  const [person, setPerson] = useState<PickerItem | null>(preset ?? defaults?.person ?? null), [agreed, setAgreed] = useState(false), [more, setMore] = useState(Boolean(defaults?.supporterName && !defaults.person));
  // The currency is the newest gift's (as on the Gifts screen). Until that is known the field is empty and nothing can be saved, so no other currency
  // is ever shown first; a choice the person makes stays. With no gift yet it is USD; if the read fails, the person chooses.
  const [currency, setCurrency] = useState(defaults?.currency ?? ""), chosen = useRef(Boolean(defaults?.currency));
  const [fund, setFund] = useState(""), [check, setCheck] = useState(false);
  // Which field is on top is settled by whether the project list had arrived when the person first typed there, so it never changes under their fingers.
  const [typedFund, setTypedFund] = useState(false), projectsOnTop = campaigns.length > 0 && !typedFund;
  // The service stores the method as free text: the usual four are offered, anything else is typed under Other.
  const [method, setMethod] = useState<Method>("cash"), [otherMethod, setOtherMethod] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), today = useMinistryToday(), [date] = useState(defaults?.giftDate ?? today), entry = useEntrySend();
  useEffect(() => {
    let live = true;
    // The campaign picker is optional: a member without campaigns:read, or a failed read, simply names the fund by hand.
    void request<{ campaigns: { id: string; name: string }[] }>(`/api/workspaces/${tenantId}/campaigns`, { method: "GET" }).then((result) => { if (live && result.ok) setCampaigns(result.data.campaigns.map(({ id, name }) => ({ id, name }))); });
    void request<{ entries: { currency: string }[] }>(`/api/workspaces/${tenantId}/giving/gifts?limit=1`, { method: "GET" }).then((result) => {
      if (!live || chosen.current || !result.ok) return;
      setCurrency(result.data.entries[0]?.currency ?? "USD");
    });
    return () => { live = false; };
  }, [request, tenantId]);
  async function submit(form: FormData) {
    const value = (name: string) => String(form.get(name) ?? "").trim() || null;
    const amountCents = parseCents(String(form.get("amount") ?? ""));
    if (!amountCents) return setError(f("invalidAmount"));
    if (!value("giftDate")) return setError(f("dateRequired"));
    const campaignId = value("campaignId"), fundName = value("fundName");
    const methodLabel = method === "other" ? otherMethod.trim() || null : t(`methods.${method}`);
    if (campaignId && fundName) { setMore(true); return setError(giving("campaignOrFund")); }
    if (looksLikeAccountNumber(methodLabel) || looksLikeAccountNumber(value("reference"))) return setError(f("accountNumber"));
    if (!agreed) return setError(t("giftConfirm"));
    setBusy(true); setError(""); setCheck(false);
    const result = await entry.send(`/api/workspaces/${tenantId}/giving/gifts`, {
      amountCents, currency, giftDate: value("giftDate"), campaignId, fundName, contactId: person?.id ?? null, supporterName: person ? null : value("supporterName"),
      methodLabel, reference: value("reference"), confirmed: true });
    setBusy(false);
    if (entry.held()) return;
    if (!result.ok) {
      // No usable answer: the gift may be there. The same key makes saving again safe; a conflict means an earlier try arrived with other details.
      const lost = result.status === 0 || result.status >= 500;
      setCheck(lost || result.status === 409);
      return setError(lost ? t("giftMaybeRecorded") : result.error);
    }
    notify.success(t("giftSaved")); onClose(); onSaved?.(); router.refresh();
  }
  const currencyField = <QuickField id="qg-currency" label={f("fields.currency")}><NativeSelect id="qg-currency" value={currency} className="w-full" onChange={(event) => { chosen.current = true; setCurrency(event.target.value); }}>
    {!currency && <NativeSelectOption value="" disabled>{t("chooseCurrency")}</NativeSelectOption>}
    {fundraisingCurrencies.map((code) => <NativeSelectOption key={code} value={code}>{code}</NativeSelectOption>)}
  </NativeSelect></QuickField>;
  return <QuickSheet formId="gift" title={t("giftSheetTitle")} submitLabel={giving("recordGift")} busyLabel={f("saving")} busy={busy} submitDisabled={!currency || !agreed} error={error} onClose={() => { entry.closed(() => { onSaved?.(); router.refresh(); }); onClose(); }} onSubmit={(form) => void submit(form)}>
    <QuickField id="qg-amount" label={currency ? t("amountIn", { currency }) : f("fields.amount")}><Input id="qg-amount" name="amount" required defaultValue={defaults?.amountCents ? centsText(defaults.amountCents) : undefined} inputMode="decimal" autoComplete="off" placeholder={t("amountPlaceholder")} className="!h-[70px] text-[29px] font-semibold" /></QuickField>
    {/* Always in the same place, so nothing moves when the ministry's currency arrives. */}
    {currencyField}
    <QuickField id="qg-donor" label={t("donor")}>
      <PersonRow tenantId={tenantId} value={person} onChange={setPerson} emptyLabel={t("anonymous")} labelId="qg-donor" className="h-12 rounded-[12px]" />
    </QuickField>
    {/* Words already typed stay when the project list arrives later. */}
    {projectsOnTop
      ? <QuickField id="qg-campaign" label={t("fund")}><NativeSelect id="qg-campaign" name="campaignId" defaultValue="" className="w-full">
          <NativeSelectOption value="">{t("noFund")}</NativeSelectOption>{campaigns.map((campaign) => <NativeSelectOption key={campaign.id} value={campaign.id}>{campaign.name}</NativeSelectOption>)}
        </NativeSelect></QuickField>
      : <QuickField id="qg-fund" label={t("fund")}><Input id="qg-fund" name="fundName" value={fund} onChange={(event) => { setTypedFund(true); setFund(event.target.value); }} maxLength={120} autoComplete="off" placeholder={giving("fields.fundPlaceholder")} /></QuickField>}
    <div className="grid grid-cols-2 gap-[10px]">
      <QuickField id="qg-date" label={t("received")}><DatePicker id="qg-date" name="giftDate" required defaultValue={date} /></QuickField>
      <QuickField id="qg-method" label={t("method")}>
        <NativeSelect id="qg-method" value={method} className="w-full" onChange={(event) => setMethod(event.target.value as Method)}>
          {[...methods, "other" as const].map((key) => <NativeSelectOption key={key} value={key}>{t(`methods.${key}`)}</NativeSelectOption>)}
        </NativeSelect>
      </QuickField>
    </div>
    {method === "other" && <QuickField id="qg-other-method" label={t("otherMethod")}><Input id="qg-other-method" value={otherMethod} onChange={(event) => setOtherMethod(event.target.value)} maxLength={80} autoComplete="off" /></QuickField>}
    <QuickField id="qg-reference" label={t("reference")} optional={t("optional")}><Input id="qg-reference" name="reference" maxLength={120} autoComplete="off" /></QuickField>
    <Button type="button" variant="ghost" className="min-h-11 justify-start px-0 text-sm" aria-expanded={more} onClick={() => setMore((open) => !open)}>
      {t("moreDetails")}{more ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
    </Button>
    {/* Hidden rather than removed, so what was typed here still goes with the gift. */}
    <div hidden={!more} className="flex flex-col gap-[15px]">
      {!person && <QuickField id="qg-name" label={giving("fields.supporterName")}><Input id="qg-name" name="supporterName" defaultValue={defaults?.supporterName ?? undefined} maxLength={120} autoComplete="off" /></QuickField>}
      {projectsOnTop && <QuickField id="qg-other-fund" label={giving("fields.fund")}><Input id="qg-other-fund" name="fundName" value={fund} onChange={(event) => setFund(event.target.value)} maxLength={120} autoComplete="off" placeholder={giving("fields.fundPlaceholder")} /></QuickField>}
    </div>
    {check && <Link href={`/workspaces/${tenantId}/giving/gifts`} onClick={onClose} className="text-primary flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{t("openGifts")}</Link>}
    <Field orientation="horizontal" className="min-h-11">
      <Checkbox id="qg-confirm" checked={agreed} onCheckedChange={(checked) => setAgreed(checked === true)} />
      <FieldLabel htmlFor="qg-confirm" className="text-sm font-normal">{f("attest")}</FieldLabel>
    </Field>
    <AlreadySavedQuestion asking={entry.asking} title={f("already.gift")} confirm={f("recordAnother")} />
  </QuickSheet>;
}
