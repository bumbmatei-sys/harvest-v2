"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { notify } from "@/lib/toast";
import { QuickField, QuickSheet } from "./quick-form";

/** The personal Note (missing-screens reference `form()`): a private note over the person's own notes (`/api/account/notes`); only they can read it. */
export function QuickPersonalNote({ onClose }: { onClose: () => void }) {
  const t = useTranslations("QuickCreate"), tasks = useTranslations("Tasks"), request = useRequest(), router = useRouter();
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(form: FormData) {
    setBusy(true); setError("");
    const result = await request("/api/account/notes", { method: "POST", body: { action: "note", title: String(form.get("title") ?? "").trim(), body: String(form.get("body") ?? "").trim() } });
    setBusy(false);
    if (!result.ok) { setError(result.error); return; }
    notify.success(t("personalNoteSaved"));
    onClose(); router.refresh();
  }
  return <QuickSheet formId="myNote" title={t("noteTitle")} submitLabel={t("saveNote")} busyLabel={tasks("saving")} busy={busy} error={error} onClose={onClose} onSubmit={(form) => void submit(form)}>
    <p className="text-muted-foreground text-xs">{t("personalNoteOnlyYou")}</p>
    <QuickField id="qpn-title" label={t("title")}><Input id="qpn-title" name="title" required maxLength={300} autoComplete="off" /></QuickField>
    <QuickField id="qpn-body" label={t("note")}><Textarea id="qpn-body" name="body" required maxLength={100000} className="min-h-28" /></QuickField>
  </QuickSheet>;
}
