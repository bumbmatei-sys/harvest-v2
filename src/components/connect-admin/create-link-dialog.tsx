"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SearchableSelect } from "@/components/searchable-select";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useRequest } from "@/hooks/use-request";
import { locales } from "@/i18n/locale";
import { phoneFormDialog } from "@/lib/phone-form";
import { cn } from "@/lib/utils";

type FormChoice = { id: string; version: number; formName: string; draft?: boolean };

/**
 * New QR code and link. Inside a campaign it posts to that campaign (`endpoint`). On the ministry-wide list (M4b) it instead offers the live
 * `campaigns` to choose from, opens from the page's round + button on a phone (`phoneTrigger`), and fills the phone screen like the other create
 * forms (dashboard-modal19 through `phoneFormDialog`). Desktop keeps the centred dialog.
 */
export function CreateLinkDialog({ endpoint, formVersions, campaigns, canNewForm = false, phoneTrigger = false }: {
  /** A campaign's links endpoint, or the ministry's id with `campaigns` to choose from. */
  endpoint: string | { tenantId: string };
  formVersions: FormChoice[]; campaigns?: { id: string; name: string }[];
  /** Offer "New form" (people with publish rights): a draft form, made here and chosen. */
  canNewForm?: boolean; phoneTrigger?: boolean }) {
  const t = useTranslations("ConnectLinks"), ministry = useTranslations("ConnectMinistry");
  const router = useRouter(), request = useRequest(), id = useId();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [campaignId, setCampaignId] = useState(campaigns?.[0]?.id ?? ""), [formVersionId, setFormVersionId] = useState("");
  const [made, setMade] = useState<FormChoice[]>([]), [newForm, setNewForm] = useState<string | null>(null);
  const formsEndpoint = typeof endpoint === "string" ? endpoint.replace(/\/links$/, "/forms")
    : campaignId ? `/api/workspaces/${encodeURIComponent(endpoint.tenantId)}/campaigns/${encodeURIComponent(campaignId)}/connect/forms` : "";
  async function createForm(name: string) {
    const result = await request<{ id: string }>(formsEndpoint, { method: "POST", body: { draft: true, name } });
    if (!result.ok) return result.error;
    setMade((list) => [...list, { id: result.data.id, version: 1, formName: name, draft: true }]);
    setFormVersionId(result.data.id); router.refresh();
  }
  async function submit(form: FormData) {
    const target = typeof endpoint === "string" ? endpoint
      : `/api/workspaces/${encodeURIComponent(endpoint.tenantId)}/campaigns/${encodeURIComponent(String(form.get("campaignId") ?? ""))}/connect/links`;
    setBusy(true); setError("");
    const result = await request(target, { method: "POST", body: { label: form.get("label"), publicTitle: form.get("publicTitle"),
      locale: form.get("locale"), formVersionId: form.get("formVersionId") || null } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    setOpen(false); router.refresh();
  }
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setOpen(value); setError(""); } }}>
    <DialogTrigger asChild><Button type="button" className={cn("min-h-11", phoneTrigger && "max-lg:hidden")}><Plus aria-hidden="true" />{t("create")}</Button></DialogTrigger>
    {phoneTrigger && <DialogTrigger asChild><PhoneRoundButton label={t("create")} className="lg:hidden" data-list-add><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton></DialogTrigger>}
    <DialogContent data-phone-form={phoneTrigger ? "" : undefined} className={cn("max-h-[90dvh] overflow-y-auto rounded-xl sm:max-w-[520px]", phoneTrigger && phoneFormDialog)}>
      <DialogHeader><DialogTitle>{t("createTitle")}</DialogTitle><DialogDescription>{t("createDescription")}</DialogDescription></DialogHeader>
      <form id={id} action={(form) => void submit(form)}>
        <FieldGroup>
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          {campaigns && <Field><FieldLabel htmlFor={`${id}-campaign`}>{ministry("campaign")}</FieldLabel>
            <NativeSelect id={`${id}-campaign`} name="campaignId" required value={campaignId} onChange={(event) => setCampaignId(event.target.value)} className="min-h-11">
              {campaigns.length === 0 && <NativeSelectOption value="" disabled>{ministry("noCampaigns")}</NativeSelectOption>}
              {campaigns.map((campaign) => <NativeSelectOption key={campaign.id} value={campaign.id}>{campaign.name}</NativeSelectOption>)}
            </NativeSelect></Field>}
          <Field><FieldLabel htmlFor={`${id}-label`}>{t("label")}</FieldLabel>
            <Input id={`${id}-label`} name="label" maxLength={80} className="min-h-11" aria-describedby={`${id}-label-help`} />
            <FieldDescription id={`${id}-label-help`}>{t("labelHelp")}</FieldDescription></Field>
          <Field><FieldLabel htmlFor={`${id}-title`}>{t("publicTitle")}</FieldLabel>
            <Input id={`${id}-title`} name="publicTitle" maxLength={120} className="min-h-11" aria-describedby={`${id}-title-help`} />
            <FieldDescription id={`${id}-title-help`}>{t("publicTitleHelp")}</FieldDescription></Field>
          <Field><FieldLabel htmlFor={`${id}-locale`}>{t("locale")}</FieldLabel>
            <NativeSelect id={`${id}-locale`} name="locale" defaultValue="en" className="min-h-11" aria-describedby={`${id}-locale-help`}>
              {locales.map((locale) => <NativeSelectOption key={locale} value={locale}>{t(`locales.${locale}`)}</NativeSelectOption>)}
            </NativeSelect>
            <FieldDescription id={`${id}-locale-help`}>{t("localeHelp")}</FieldDescription></Field>
          <Field><FieldLabel htmlFor={`${id}-form`}>{t("form")}</FieldLabel>
            <input type="hidden" name="formVersionId" value={formVersionId} />
            <SearchableSelect id={`${id}-form`} ariaLabel={t("form")} className="w-full lg:min-h-11" value={formVersionId || undefined} onChange={(value) => setFormVersionId(value ?? "")}
              allLabel={t("resourcesOnly")} placeholder={t("resourcesOnly")} searchLabel={t("searchForms")} emptyLabel={t("noFormMatch")}
              options={[...made, ...formVersions.filter((version) => !made.some((one) => one.id === version.id))].map((version) => ({ value: version.id,
                label: version.draft ? t("formDraftOption", { name: version.formName }) : t("formOption", { name: version.formName, version: version.version }) }))}
              createNew={canNewForm && formsEndpoint ? { label: t("newForm"), onSelect: (name) => setNewForm(name) } : undefined} />
            <FieldDescription id={`${id}-form-help`}>{t("formHelp")}</FieldDescription></Field>
        </FieldGroup>
      </form>
      <NameSheet open={newForm !== null} onOpenChange={(value) => !value && setNewForm(null)} title={t("newForm")} label={t("formName")}
        initial={newForm ?? ""} maxLength={200} submitLabel={t("createForm")} onSubmit={createForm} />
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="ghost" className="min-h-11" disabled={busy}>{t("cancel")}</Button></DialogClose>
        <Button type="submit" form={id} className="min-h-11" disabled={busy || campaigns?.length === 0}>{busy ? t("creating") : t("createSubmit")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
