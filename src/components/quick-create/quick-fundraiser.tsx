"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { fundraisingCurrencies, parseCents } from "@/lib/fundraising";
import { QuickField, QuickMore, QuickSheet } from "./quick-form";
import { OpenEditorButton, useDraftSave } from "./use-draft-save";

/** Fundraiser: a draft through `POST .../fundraising`, with one idempotency key per drawer. The service has no end date; a project is an outreach campaign. */
export function QuickFundraiser({ tenantId, project: presetProject, onClose }: { tenantId: string; /** "Next step" on a project chooses it already. */ project?: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), f = useTranslations("Fundraising"), request = useRequest();
  const base = `/api/workspaces/${tenantId}`;
  const [key] = useState(() => crypto.randomUUID()), [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const typed = useRef({ title: "", goal: "", currency: "USD", summary: "", project: "" });
  const state = useDraftSave({ resumeKey: `${tenantId}:fundraiser`, listUrl: `/workspaces/${tenantId}/giving/fundraising`, editorUrl: (id) => `/workspaces/${tenantId}/giving/fundraising/${id}`, keyed: true, onClose });
  // The currency starts as the newest gift's, when this person may read gifts; it stays in view either way.
  const [currency, setCurrency] = useState("USD"), chosen = useRef(false);
  useEffect(() => {
    let live = true;
    void request<{ campaigns: { id: string; name: string }[] }>(`${base}/campaigns`, { method: "GET" }).then((result) => { if (live && result.ok) setProjects(result.data.campaigns); });
    void request<{ entries: { currency: string }[] }>(`${base}/giving/gifts?limit=1`, { method: "GET" }).then((result) => {
      const last = result.ok ? result.data.entries[0]?.currency : undefined;
      if (live && last && !chosen.current) setCurrency(last);
    });
    return () => { live = false; };
  }, [request, base]);
  function submit(form: FormData, openEditor: boolean) {
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const v = typed.current = { title: value("title"), goal: value("goal"), currency: value("currency"), summary: value("summary"), project: form.has("project") ? value("project") : presetProject ?? "" };
    const goalCents = parseCents(v.goal);
    if (!goalCents) return state.setError(f("invalidAmount"));
    void state.save(() => request<{ id: string; version: number }>(`${base}/fundraising`, { method: "POST", headers: { "Idempotency-Key": key },
      body: { title: v.title, goalCents, currency: v.currency, summary: v.summary, ...(v.project ? { campaignId: v.project } : {}) } }), [], openEditor, v.title);
  }
  return <QuickSheet long formId="fundraiser" title={t("fundraiserTitle")} submitLabel={t("saveDraft")} busyLabel={t("saving")} busy={state.busy} error={state.error} onClose={onClose} onSubmit={(form) => submit(form, false)}
    secondary={<OpenEditorButton busy={state.busy} onOpen={(form) => submit(form, true)} />}>
    <QuickField id="qf-title" label={t("name")}><Input id="qf-title" name="title" required maxLength={200} autoComplete="off" /></QuickField>
    <div className="grid grid-cols-[1fr_110px] gap-[10px]">
      <QuickField id="qf-goal" label={t("goal")}><Input id="qf-goal" name="goal" required inputMode="decimal" autoComplete="off" /></QuickField>
      <QuickField id="qf-currency" label={f("fields.currency")}><NativeSelect id="qf-currency" name="currency" value={currency} className="w-full" onChange={(event) => { chosen.current = true; setCurrency(event.target.value); }}>
        {fundraisingCurrencies.map((code) => <NativeSelectOption key={code} value={code}>{code}</NativeSelectOption>)}
      </NativeSelect></QuickField>
    </div>
    <QuickField id="qf-summary" label={t("shortDescription")}><Textarea id="qf-summary" name="summary" maxLength={2000} /></QuickField>
    {projects.length > 0 && <QuickMore defaultOpen={presetProject !== undefined}><QuickField id="qf-project" label={t("project")}><NativeSelect id="qf-project" name="project" defaultValue={presetProject ?? ""} key={projects.length} className="w-full">
      <NativeSelectOption value="">{t("noProject")}</NativeSelectOption>{projects.map((project) => <NativeSelectOption key={project.id} value={project.id}>{project.name}</NativeSelectOption>)}
    </NativeSelect></QuickField></QuickMore>}
    {state.link}
  </QuickSheet>;
}
