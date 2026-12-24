"use client";
import { planLimitFromBody } from "@/lib/plan-limit";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { contactInput } from "@/lib/contact-input";
import { notify } from "@/lib/toast";
import { QuickField, QuickSheet } from "./quick-form";

/**
 * Create > Person in place: the same fields, rules and service as the People list's "Add contact" (`POST .../contacts`). Saving opens the person,
 * where possible duplicates and consent are shown as before; an address already in use is refused by the service and said here.
 */
export function QuickPerson({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), form = useTranslations("ComponentsContactForm"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(data: FormData) {
    setError("");
    const parsed = contactInput.safeParse(Object.fromEntries(data));
    if (!parsed.success) { setError(parsed.error.issues[0]?.code === "custom" ? parsed.error.issues[0].message : form("invalidDetails")); return; }
    setBusy(true);
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/contacts`, { method: "POST", body: parsed.data });
    setBusy(false);
    if (!result.ok) { setError(planLimitFromBody(result) ? "" : result.error); return; }
    notify.success(t("personSaved"));
    onClose(); router.push(`/workspaces/${tenantId}/crm/people/${result.data.id}`);
  }
  return <QuickSheet long formId="person" title={t("personTitle")} submitLabel={form("saveContact")} busyLabel={form("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(data) => void submit(data)}>
    <QuickField id="qp-name" label={form("fullName")}><Input id="qp-name" name="name" required maxLength={100} autoComplete="name" /></QuickField>
    <QuickField id="qp-email" label={form("emailAddress")} optional={t("optional")}><Input id="qp-email" name="email" type="email" maxLength={254} autoComplete="email" /></QuickField>
    <QuickField id="qp-phone" label={form("phone")} optional={t("optional")}><Input id="qp-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" /></QuickField>
    <QuickField id="qp-notes" label={form("notes")} optional={t("optional")}><Textarea id="qp-notes" name="notes" maxLength={5000} /></QuickField>
  </QuickSheet>;
}
