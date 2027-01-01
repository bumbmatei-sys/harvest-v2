"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DropZone } from "@/components/forms/kit-drop-zone";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useCoverSentence } from "@/components/events/use-cover-sentence";
import { useRequest } from "@/hooks/use-request";
import { suggestSlug } from "@/lib/community-editor";
import { coverAccept, uploadEventCover } from "@/lib/event-cover";
import type { Step } from "@/lib/quick-drafts";
import { QuickField, QuickSheet } from "./quick-form";
import { OpenEditorButton, useDraftSave } from "./use-draft-save";

const access = { invite: { allowOpen: false, allowApply: false, allowInvite: true }, apply: { allowOpen: false, allowApply: true, allowInvite: true }, open: { allowOpen: true, allowApply: false, allowInvite: true } } as const;
const address = (name: string) => { const slug = suggestSlug(name); return slug.length >= 2 ? slug.slice(0, 42) : "community"; };
const withSuffix = (slug: string) => `${slug}-${crypto.randomUUID().slice(0, 5)}`;
type Typed = { name: string; tagline: string; join: keyof typeof access; picture: File | null };

/** Community: a hidden draft through `POST .../communities`; who can join and the picture follow, each through the editor's own call. */
export function QuickCommunity({ tenantId, onClose }: { tenantId: string; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), request = useRequest(), sentence = useCoverSentence();
  const [picture, setPicture] = useState("");
  const base = `/api/workspaces/${tenantId}/communities`;
  const typed = useRef<Typed>({ name: "", tagline: "", join: "invite", picture: null }), tried = useRef("");
  const state = useDraftSave({ addressed: true, resumeKey: `${tenantId}:community`, listUrl: `/workspaces/${tenantId}/communities`, editorUrl: (id) => `/workspaces/${tenantId}/communities/${id}/edit`, onClose });
  function submit(form: FormData, openEditor: boolean) {
    if (!state.draft) {
      const file = form.get("picture");
      typed.current = { name: String(form.get("name") ?? "").trim(), tagline: String(form.get("tagline") ?? "").trim(), join: String(form.get("join") ?? "invite") as Typed["join"], picture: file instanceof File && file.size > 0 ? file : null };
    }
    const v = typed.current;
    const steps: Step[] = [];
    if (v.join !== "invite") steps.push({ id: "join", run: async (draft) => {
      const result = await request<{ version: number }>(`${base}/${draft.id}`, { method: "PATCH", body: { version: draft.version, ...access[v.join] } });
      return result.ok ? { ok: true, version: result.data.version } : { ok: false, error: result.error };
    } });
    if (v.picture) steps.push({ id: "picture", run: async (draft) => {
      const uploaded = await uploadEventCover(`${base}/${draft.id}/picture`, v.picture!, { onPhase: () => undefined, onProgress: () => undefined });
      if (!uploaded.ok) return { ok: false, error: sentence(uploaded) };
      const result = await request<{ version: number }>(`${base}/${draft.id}/picture/cover`, { method: "PUT", body: { fileId: uploaded.fileId, version: draft.version } });
      return result.ok ? { ok: true, version: result.data.version } : { ok: false, error: result.error };
    } });
    void state.save(async (unsure) => {
      const create = (slug: string) => request<{ id: string; version: number }>(base, { method: "POST", body: { name: v.name, slug: tried.current = slug, ...(v.tagline ? { tagline: v.tagline } : {}) } });
      // After a lost answer the same address is sent again: if the first try arrived it is now taken, and nothing second is made.
      if (unsure && tried.current) return create(tried.current);
      const first = await create(address(v.name));
      // A taken address gets a short suffix; the editor lets the person choose another.
      return !first.ok && first.status === 409 ? create(withSuffix(address(v.name))) : first;
    }, steps, openEditor, v.name);
  }
  return <QuickSheet formId="community" title={t("communityTitle")} submitLabel={t("saveDraft")} busyLabel={t("saving")} busy={state.busy} submitDisabled={state.blocked} error={state.error} onClose={onClose} onSubmit={(form) => submit(form, false)}
    secondary={state.draft || state.blocked ? null : <OpenEditorButton busy={state.busy} onOpen={(form) => submit(form, true)} />}>
    <fieldset disabled={state.draft !== null} className="contents">
      <QuickField id="qc-name" label={t("name")}><Input id="qc-name" name="name" required maxLength={80} autoComplete="off" /></QuickField>
      <QuickField id="qc-tagline" label={t("shortDescription")}><Textarea id="qc-tagline" name="tagline" maxLength={160} /></QuickField>
      <QuickField id="qc-join" label={t("whoCanJoin")}><NativeSelect id="qc-join" name="join" defaultValue="invite" className="w-full">
        {(["invite", "apply", "open"] as const).map((value) => <NativeSelectOption key={value} value={value}>{t(`join.${value}`)}</NativeSelectOption>)}
      </NativeSelect></QuickField>
      <QuickField id="qc-picture" label={t("picture")} optional={t("optional")}><Input id="qc-picture" name="picture" type="file" accept={coverAccept} className="sr-only" onChange={(event) => setPicture(event.currentTarget.files?.[0]?.name ?? "")} />
        <DropZone htmlFor="qc-picture" title={picture || t("choosePicture")} hint={t("pictureTypes")} /></QuickField>
    </fieldset>
    {state.link}
  </QuickSheet>;
}
