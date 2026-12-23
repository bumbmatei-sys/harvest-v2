"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useBackFromTab } from "@/hooks/use-back-from-tab";
import { useRequest } from "@/hooks/use-request";
import { locales } from "@/i18n/locale";
import { phoneFormDialog } from "@/lib/phone-form";
import { cn } from "@/lib/utils";

/**
 * New QR code and link. Inside a campaign it posts to that campaign (`endpoint`). On the ministry-wide list (M4b) it instead offers the live
 * `campaigns` to choose from, opens from the page's round + button on a phone (`phoneTrigger`), and fills the phone screen like the other create
 * forms (dashboard-modal19 through `phoneFormDialog`). Desktop keeps the centred dialog.
 */
export function CreateLinkDialog({ endpoint, formVersions, campaigns, newForm, phoneTrigger = false }: {
  /** A campaign's links endpoint, or the ministry's id with `campaigns` to choose from. */
  endpoint: string | { tenantId: string };
  formVersions: { id: string; version: number; formName: string }[]; campaigns?: { id: string; name: string }[];
  /** "New form": "allowed" links to the campaign's form page, "no-right" says who can; absent while forms are switched off. */
  newForm?: "allowed" | "no-right"; phoneTrigger?: boolean }) {
  const t = useTranslations("ConnectLinks"), ministry = useTranslations("ConnectMinistry");
  const router = useRouter(), request = useRequest(), id = useId();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [campaignId, setCampaignId] = useState(campaigns?.[0]?.id ?? ""), [formVersionId, setFormVersionId] = useState("");
  const formsHref = typeof endpoint === "string" ? endpoint.replace(/^\/api/, "").replace(/\/links$/, "/forms")
    : `/workspaces/${encodeURIComponent(endpoint.tenantId)}/campaigns/${encodeURIComponent(campaignId)}/connect/forms`;
  // Back from the form page: read the list again (what was typed stays) and choose the form made there.
  const before = useRef<Set<string> | null>(null);
  const leftForNewForm = useBackFromTab(() => router.refresh());
  useEffect(() => {
    const made = before.current && formVersions.find((version) => !before.current!.has(version.id));
    if (made) { before.current = null; setFormVersionId(made.id); }
  }, [formVersions]);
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
            <NativeSelect id={`${id}-form`} name="formVersionId" value={formVersionId} onChange={(event) => setFormVersionId(event.target.value)} className="min-h-11" aria-describedby={`${id}-form-help`}>
              <NativeSelectOption value="">{t("resourcesOnly")}</NativeSelectOption>
              {formVersions.map((version) => <NativeSelectOption key={version.id} value={version.id}>{t("formOption", { name: version.formName, version: version.version })}</NativeSelectOption>)}
            </NativeSelect>
            <FieldDescription id={`${id}-form-help`}>{t("formHelp")}</FieldDescription>
            {newForm === "allowed" && (!campaigns || campaignId) && <Button asChild variant="outline" className="min-h-11 self-start"><a href={formsHref} target="_blank" rel="noopener" data-create-new=""
              onClick={() => { before.current = new Set(formVersions.map((version) => version.id)); leftForNewForm(); }}><Plus aria-hidden="true" />{t("newForm")}</a></Button>}
            {newForm === "no-right" && <FieldDescription>{t("newFormNeedsPublisher")}</FieldDescription>}</Field>
        </FieldGroup>
      </form>
      <DialogFooter>
        <DialogClose asChild><Button type="button" variant="ghost" className="min-h-11" disabled={busy}>{t("cancel")}</Button></DialogClose>
        <Button type="submit" form={id} className="min-h-11" disabled={busy || campaigns?.length === 0}>{busy ? t("creating") : t("createSubmit")}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
