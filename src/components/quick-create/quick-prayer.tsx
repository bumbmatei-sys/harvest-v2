"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { QuickField, QuickSheet } from "./quick-form";

/** Prayer (navigation reference `prayerForm()`): a private prayer over the person's own list (`/api/account/prayers`); only they can read it. */
export function QuickPrayer({ onClose }: { onClose: () => void }) {
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(form: FormData) {
    setBusy(true); setError("");
    const result = await request("/api/account/prayers", { method: "POST", body: { action: "create", title: String(form.get("title") ?? "").trim(), body: String(form.get("body") ?? "").trim() } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    notify.success(t("prayerSaved"));
    onClose(); router.refresh();
  }
  return <QuickSheet formId="prayer" title={t("prayerTitle")} submitLabel={t("savePrayer")} busyLabel={tasks("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    <QuickField id="qp-title" label={t("prayerFor")}><Input id="qp-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <QuickField id="qp-body" label={t("details")} optional={t("optional")}><Textarea id="qp-body" name="body" maxLength={5000} className="min-h-28" /></QuickField>
    <p className="text-muted-foreground text-xs">{t("prayerOnlyYou")}</p>
  </QuickSheet>;
}
