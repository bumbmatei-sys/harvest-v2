"use client";
import { planLimitFromBody } from "@/lib/plan-limit";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { useOnce } from "@/hooks/use-once";
import { contactInput } from "@/lib/contact-input";
import type { ContactKind } from "@/lib/contact-kinds";
import { KindsField } from "@/components/crm/kinds";
import { Field, FieldLabel } from "@/components/ui/field";
import { notify } from "@/lib/toast";
import { QuickField, QuickSheet } from "./quick-form";

/**
 * The one "new person" window: Create > Person and the Add person buttons of the People list and an organization's page (which links the new person to that
 * organization in the same transaction). Saving opens the person, or stays on the organization; an address already in use is refused by the service and said here.
 */
export function QuickPerson({ tenantId, company, onClose }: { tenantId: string; company?: { id: string; name: string }; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), form = useTranslations("ComponentsContactForm"), crm = useTranslations("Crm"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [kinds, setKinds] = useState<ContactKind[]>([]), once = useOnce(), errors = useTranslations("Errors");
  async function submit(data: FormData) {
    setError("");
    const { title = "", ...details } = Object.fromEntries(data) as Record<string, string>;
    const parsed = contactInput.safeParse(details);
    if (!parsed.success) { setError(parsed.error.issues[0]?.code === "custom" ? parsed.error.issues[0].message : form("invalidDetails")); return; }
    setBusy(true);
    const made = { ...parsed.data, ...(kinds.length ? { kinds } : {}), ...(company ? { companyId: company.id, title: title.trim() } : {}) };
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/contacts`, { method: "POST", headers: { "Idempotency-Key": once.key(made) }, body: made }, { text: form("couldNotSaveThisContactTryAgain") });
    setBusy(false);
    if (!result.ok) { setError(once.answered(result) ? errors("maybeSavedSafe") : planLimitFromBody(result) ? "" : result.error); return; }
    once.answered(result);
    notify.success(t("personSaved"));
    onClose(); if (company) router.refresh(); else router.push(`/workspaces/${tenantId}/crm/people/${result.data.id}`);
  }
  return <QuickSheet formId="person" title={company ? form("addAPersonAtCompany", { company: company.name }) : t("personTitle")} submitLabel={form("saveContact")} busyLabel={form("saving")} busy={busy} error={error} onClose={() => { once.closed(() => router.refresh()); onClose(); }} onSubmit={(data) => void submit(data)}>
    <QuickField id="qp-name" label={form("fullName")}><Input id="qp-name" name="name" required maxLength={100} autoComplete="name" /></QuickField>
    <QuickField id="qp-email" label={form("emailAddress")} optional={t("optional")}><Input id="qp-email" name="email" type="email" maxLength={254} autoComplete="email" /></QuickField>
    <QuickField id="qp-phone" label={form("phone")} optional={t("optional")}><Input id="qp-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" /></QuickField>
    {company && <QuickField id="qp-title" label={form("roleAtCompany", { company: company.name })} optional={t("optional")}><Input id="qp-title" name="title" maxLength={100} /></QuickField>}
    <Field className="gap-[7px]"><FieldLabel asChild><span className="text-muted-foreground text-xs font-medium">{crm("kindOfPerson")}</span></FieldLabel><KindsField value={kinds} onChange={setKinds} disabled={busy} /></Field>
    <QuickField id="qp-social" label={form("socialHandle")} optional={t("optional")}><Input id="qp-social" name="social" maxLength={100} placeholder={form("handle")} /></QuickField>
    <QuickField id="qp-notes" label={form("notes")} optional={t("optional")}><Textarea id="qp-notes" name="notes" maxLength={5000} placeholder={form("aLittleContextForYourNextConversation")} /></QuickField>
  </QuickSheet>;
}
