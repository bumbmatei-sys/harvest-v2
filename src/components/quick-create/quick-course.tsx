"use client";
import { useRef } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { nextAddress } from "@/lib/catalog";
import { QuickField, QuickSheet } from "./quick-form";
import { OpenEditorButton, useDraftSave } from "./use-draft-save";

/** Course: a hidden, free draft through `POST .../catalog`. A community can take a course only once it is published, so it is not offered here. */
export function QuickCourse({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), request = useRequest();
  const typed = useRef({ title: "", summary: "" });
  const state = useDraftSave({ resumeKey: `${tenantId}:course`, listUrl: `/workspaces/${tenantId}/courses`, editorUrl: (id) => `/workspaces/${tenantId}/products/${id}`, onClose });
  function submit(form: FormData, openEditor: boolean) {
    const v = typed.current = { title: String(form.get("title") ?? "").trim(), summary: String(form.get("summary") ?? "").trim() };
    void state.save(async () => {
      const suggested = nextAddress("", v.title, true), slug = suggested.length >= 3 ? suggested : `course-${crypto.randomUUID().slice(0, 5)}`;
      const create = (address: string) => request<{ id: string; version: number }>(`/api/workspaces/${tenantId}/catalog`, { method: "POST", body: { kind: "course", title: v.title, slug: address, summary: v.summary, visibility: "hidden" } });
      const first = await create(slug);
      // Course addresses are shared by every ministry: a taken one gets a short suffix.
      return !first.ok && first.details?.reason === "address_unavailable" ? create(`${slug.slice(0, 52)}-${crypto.randomUUID().slice(0, 5)}`) : first;
    }, [], openEditor, v.title);
  }
  return <QuickSheet formId="course" title={t("courseTitle")} submitLabel={t("saveDraft")} busyLabel={t("saving")} busy={state.busy} submitDisabled={state.blocked} error={state.error} onClose={onClose} onSubmit={(form) => submit(form, false)}
    secondary={state.blocked ? null : <OpenEditorButton busy={state.busy} onOpen={(form) => submit(form, true)} />}>
    <QuickField id="qs-title" label={t("title")}><Input id="qs-title" name="title" required maxLength={120} autoComplete="off" /></QuickField>
    <QuickField id="qs-summary" label={t("shortDescription")}><Textarea id="qs-summary" name="summary" maxLength={2000} /></QuickField>
    {state.link}
  </QuickSheet>;
}
