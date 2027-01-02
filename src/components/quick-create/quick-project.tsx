"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { campaignInput } from "@/lib/campaigns-input";
import { notify } from "@/lib/toast";
import { DatePicker } from "@/components/date-field";
import { QuickField, QuickSheet } from "./quick-form";

/**
 * Create > Project in place: title, details and dates over the projects service (`POST .../campaigns`), as a custom project. The full wizard, with
 * its types and the rest, stays behind "More options". The person creating it leads it, as the service sets.
 */
export function QuickProject({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), key = useRef(crypto.randomUUID());
  async function submit(data: FormData) {
    const value = (name: string) => String(data.get(name) ?? "").trim() || null;
    const body = { name: value("name") ?? "", type: "custom_project" as const, description: value("description"), startDate: value("startDate"), endDate: value("endDate") };
    if (body.startDate && body.endDate && body.endDate < body.startDate) return setError(t("projectDates"));
    if (!campaignInput.safeParse(body).success) return setError(t("projectCheck"));
    setBusy(true); setError("");
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/campaigns`, { method: "POST", body, headers: { "Idempotency-Key": key.current } });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    notify.success(t("projectSaved")); onClose(); router.push(`/workspaces/${tenantId}/campaigns/${result.data.id}`);
  }
  return <QuickSheet formId="project" title={t("projectTitle")} submitLabel={t("createProject")} busyLabel={t("creating")} busy={busy} error={error} onClose={onClose} onSubmit={(data) => void submit(data)}
    secondary={<Button asChild variant="ghost" className="min-h-11"><Link href={`/workspaces/${tenantId}/campaigns/new`} onClick={onClose}>{t("moreOptions")}</Link></Button>}>
    <QuickField id="qj-name" label={t("title")}><Input id="qj-name" name="name" required maxLength={200} autoComplete="off" /></QuickField>
    <QuickField id="qj-details" label={t("details")} optional={t("optional")}><Textarea id="qj-details" name="description" maxLength={5000} /></QuickField>
    <div className="grid grid-cols-2 gap-[10px]">
      <QuickField id="qj-start" label={t("starts")} optional={t("optional")}><DatePicker id="qj-start" name="startDate" /></QuickField>
      <QuickField id="qj-end" label={t("ends")} optional={t("optional")}><DatePicker id="qj-end" name="endDate" /></QuickField>
    </div>
  </QuickSheet>;
}
