"use client";
import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SearchableSelect } from "@/components/searchable-select";
import { QuickField, QuickMore, QuickSheet } from "@/components/quick-create/quick-form";
import { NameSheet } from "@/components/quick-create/name-sheet";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { useRequest } from "@/hooks/use-request";
import { locales } from "@/i18n/locale";
import { cn } from "@/lib/utils";

type FormChoice = { id: string; version: number; formName: string; draft?: boolean };

/**
 * New QR code and link, in the shared quick drawer (bottom drawer on a phone, dialog on a computer): a name, then where it goes (the project on the
 * ministry-wide list, and the response form), each picker starting with "New …"; the public title and language are under "More details". Inside a
 * campaign it posts to that campaign (`endpoint`); on the ministry-wide list it instead offers the live `campaigns` to choose from.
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
  const [madeCampaigns, setMadeCampaigns] = useState<{ id: string; name: string }[]>([]), [newCampaign, setNewCampaign] = useState<string | null>(null);
  const campaignKey = useRef({ name: "", key: "" }), sending = useRef(false), opener = useRef<HTMLElement | null>(null);
  const formsEndpoint = typeof endpoint === "string" ? endpoint.replace(/\/links$/, "/forms")
    : campaignId ? `/api/workspaces/${encodeURIComponent(endpoint.tenantId)}/campaigns/${encodeURIComponent(campaignId)}/connect/forms` : "";
  const versions = [...made, ...formVersions.filter((version) => !made.some((one) => one.id === version.id))];
  const chosenForm = versions.find((version) => version.id === formVersionId);
  async function createForm(name: string) {
    const result = await request<{ id: string }>(formsEndpoint, { method: "POST", body: { draft: true, name } });
    if (!result.ok) return result.error;
    setMade((list) => [...list, { id: result.data.id, version: 1, formName: name, draft: true }]);
    setFormVersionId(result.data.id); router.refresh();
  }
  // The same key is kept until the project exists, so a lost answer never makes a second one; another name is another project and gets its own key.
  async function createCampaign(name: string) {
    if (typeof endpoint === "string") return;
    if (campaignKey.current.name !== name) campaignKey.current = { name, key: crypto.randomUUID() };
    const result = await request<{ id: string }>(`/api/workspaces/${encodeURIComponent(endpoint.tenantId)}/campaigns`, { method: "POST", body: { name, type: "custom_project" }, headers: { "Idempotency-Key": campaignKey.current.key } });
    if (!result.ok) return result.error;
    campaignKey.current = { name: "", key: "" };
    setMadeCampaigns((list) => [...list, { id: result.data.id, name }]);
    setCampaignId(result.data.id); router.refresh();
  }
  async function submit(form: FormData) {
    const target = typeof endpoint === "string" ? endpoint
      : `/api/workspaces/${encodeURIComponent(endpoint.tenantId)}/campaigns/${encodeURIComponent(campaignId)}/connect/links`;
    // A second press before the button has greyed out would make a second code.
    if (sending.current) return;
    sending.current = true; setBusy(true); setError("");
    const result = await request(target, { method: "POST", body: { label: form.get("label"), publicTitle: form.get("publicTitle"),
      locale: form.get("locale"), formVersionId: formVersionId || null } });
    sending.current = false; setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    close(); router.refresh();
  }
  // Opened without a Radix trigger, so focus goes back to the button by hand.
  function start() { opener.current = document.activeElement as HTMLElement | null; setError(""); setFormVersionId(""); setOpen(true); }
  function close() { setOpen(false); setTimeout(() => opener.current?.focus(), 0); }
  const projects = campaigns ? [...campaigns, ...madeCampaigns.filter((one) => !campaigns.some((campaign) => campaign.id === one.id))] : undefined;
  return <>
    <Button type="button" className={cn("min-h-11", phoneTrigger && "max-lg:hidden")} onClick={start}><Plus aria-hidden="true" />{t("create")}</Button>
    {phoneTrigger && <PhoneRoundButton label={t("create")} className="lg:hidden" data-list-add onClick={start}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>}
    {open && <QuickSheet fit formId="link" title={t("createTitle")} submitLabel={t("createSubmit")} busyLabel={t("creating")} busy={busy} error={error}
      submitDisabled={projects !== undefined && !campaignId} onClose={close} onSubmit={(form) => void submit(form)}>
      <QuickField id={`${id}-label`} label={t("label")}><Input id={`${id}-label`} name="label" maxLength={80} autoComplete="off" /></QuickField>
      {projects && <QuickField id={`${id}-campaign`} label={ministry("campaign")}>
        <SearchableSelect id={`${id}-campaign`} ariaLabel={ministry("campaign")} className="w-full" value={campaignId || undefined} onChange={(value) => { setCampaignId(value ?? ""); setFormVersionId(""); }}
          options={projects.map((campaign) => ({ value: campaign.id, label: campaign.name }))} placeholder={ministry("chooseCampaign")} searchLabel={ministry("searchCampaigns")} emptyLabel={ministry("noCampaigns")}
          createNew={{ label: ministry("newCampaign"), onSelect: (name) => setNewCampaign(name) }} /></QuickField>}
      <QuickField id={`${id}-form`} label={t("form")}>
        <SearchableSelect id={`${id}-form`} ariaLabel={t("form")} className="w-full lg:min-h-11" value={formVersionId || undefined} onChange={(value) => setFormVersionId(value ?? "")}
          allLabel={t("resourcesOnly")} placeholder={t("resourcesOnly")} searchLabel={t("searchForms")} emptyLabel={t("noFormMatch")}
          options={versions.map((version) => ({ value: version.id, label: version.draft ? t("formDraftOption", { name: version.formName }) : t("formOption", { name: version.formName, version: version.version }) }))}
          createNew={canNewForm && formsEndpoint ? { label: t("newForm"), onSelect: (name) => setNewForm(name) } : undefined} />
        {chosenForm?.draft && <FieldDescription>{t("formDraftNote")}</FieldDescription>}</QuickField>
      <QuickMore>
        <QuickField id={`${id}-title`} label={t("publicTitle")}><Input id={`${id}-title`} name="publicTitle" maxLength={120} autoComplete="off" aria-describedby={`${id}-title-help`} />
          <FieldDescription id={`${id}-title-help`}>{t("publicTitleHelp")}</FieldDescription></QuickField>
        <QuickField id={`${id}-locale`} label={t("locale")}><NativeSelect id={`${id}-locale`} name="locale" defaultValue="en" className="w-full">
          {locales.map((locale) => <NativeSelectOption key={locale} value={locale}>{t(`locales.${locale}`)}</NativeSelectOption>)}
        </NativeSelect></QuickField>
      </QuickMore>
    </QuickSheet>}
    <NameSheet open={newForm !== null} onOpenChange={(value) => !value && setNewForm(null)} title={t("newForm")} label={t("formName")}
      initial={newForm ?? ""} maxLength={200} submitLabel={t("createForm")} onSubmit={createForm} />
    <NameSheet open={newCampaign !== null} onOpenChange={(value) => !value && setNewCampaign(null)} title={ministry("newCampaign")} label={ministry("campaignName")}
      initial={newCampaign ?? ""} maxLength={200} submitLabel={ministry("createCampaign")} onSubmit={createCampaign} />
  </>;
}
