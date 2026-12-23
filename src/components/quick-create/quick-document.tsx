"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { QuickField, QuickSheet } from "./quick-form";

/** Create > Document in place: a title, a first paragraph and whether it is a wiki, over the Docs service (`POST .../docs`). Saving opens it. */
export function QuickDocument({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(data: FormData) {
    setBusy(true); setError("");
    const details = String(data.get("details") ?? "").trim();
    const result = await request<{ id: string }>(`/api/workspaces/${tenantId}/docs`, { method: "POST",
      body: { title: String(data.get("title") ?? "").trim(), ...(details ? { details } : {}), ...(data.get("kind") === "wiki" ? { wiki: true } : {}) } });
    setBusy(false);
    if (!result.ok) return setError(result.error);
    onClose(); router.push(`/workspaces/${tenantId}/docs/${result.data.id}`);
  }
  return <QuickSheet long formId="document" title={t("documentTitle")} submitLabel={t("createDocument")} busyLabel={t("creating")} busy={busy} error={error} onClose={onClose} onSubmit={(data) => void submit(data)}>
    <QuickField id="qd-title" label={t("title")}><Input id="qd-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <QuickField id="qd-details" label={t("details")} optional={t("optional")}><Textarea id="qd-details" name="details" maxLength={5000} /></QuickField>
    <QuickField id="qd-kind" label={t("documentKind")}>
      <NativeSelect id="qd-kind" name="kind" defaultValue="doc" className="w-full">
        <NativeSelectOption value="doc">{t("kindDoc")}</NativeSelectOption><NativeSelectOption value="wiki">{t("kindWiki")}</NativeSelectOption>
      </NativeSelect>
    </QuickField>
  </QuickSheet>;
}
