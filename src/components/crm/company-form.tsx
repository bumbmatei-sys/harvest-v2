"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { PhoneRoundButton } from "@/components/phone-nav/create-button";
import { companyInput } from "@/lib/crm-input";
import { Button } from "@/components/ui/button";
import { FieldDescription } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCreateIntent } from "@/hooks/use-create-intent";
import { useCrmRequest } from "./request";
import { QuickField, QuickSheet } from "@/components/quick-create/quick-form";

export function CompanyForm({ tenantId, variant = "default", phoneTrigger = false }: { tenantId: string; variant?: "default" | "outline"; /** On the phone list, a round add button (prototype) replaces the text button. */ phoneTrigger?: boolean }) {
  const crmRequest = useCrmRequest();
  const t = useTranslations("Crm"), shared = useTranslations("QuickCreate");
  const router = useRouter();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [existing, setExisting] = useState("");
  useCreateIntent("organization", () => { setError(""); setExisting(""); setOpen(true); });
  async function submit(data: FormData) {
    setError(""); setExisting("");
    const parsed = companyInput.safeParse(Object.fromEntries(data));
    if (!parsed.success) { setError(parsed.error.issues.find((issue) => issue.code === "custom")?.message ?? t("checkTheCompanyDetails")); return; }
    setBusy(true);
    const result = await crmRequest<{ id: string }>(`/api/workspaces/${tenantId}/companies`, { method: "POST", body: { ...parsed.data, domain: parsed.data.domain ?? "" } });
    setBusy(false);
    if (!result.ok) { setError(result.error); if (result.details?.existingId) setExisting(String(result.details.existingId)); return; }
    setOpen(false); router.push(`/workspaces/${tenantId}/crm/companies/${result.data.id}`);
  }
  const start = () => { setError(""); setExisting(""); setOpen(true); };
  return <>
    <Button type="button" size="responsive" variant={variant} className={phoneTrigger ? "phone-list:hidden" : undefined} onClick={start}><Plus aria-hidden="true" />{t("addCompany")}</Button>
    {phoneTrigger && <PhoneRoundButton label={t("addCompany")} data-list-add className="hidden phone-list:inline-flex" onClick={start}><Plus aria-hidden="true" className="size-5" /></PhoneRoundButton>}
    {open && <QuickSheet formId="organization" title={t("addACompany")} submitLabel={t("saveCompany")} busyLabel={t("saving")} busy={busy} error={error} onClose={() => setOpen(false)} onSubmit={(data) => void submit(data)}>
      {existing && <Link href={`/workspaces/${tenantId}/crm/companies/${existing}`} className="flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{t("openExistingCompany")}</Link>}
      <QuickField id="company-name" label={t("companyName")}><Input id="company-name" name="name" required maxLength={100} autoComplete="organization" /></QuickField>
      <QuickField id="company-domain" label={t("domain")} optional={shared("optional")}><Input id="company-domain" name="domain" maxLength={300} inputMode="url" placeholder={t("domainPlaceholder")} aria-describedby="company-domain-help" /><FieldDescription id="company-domain-help">{t("domainHelp")}</FieldDescription></QuickField>
      <QuickField id="company-description" label={t("description")} optional={shared("optional")}><Textarea id="company-description" name="description" maxLength={2000} /></QuickField>
    </QuickSheet>}
  </>;
}
