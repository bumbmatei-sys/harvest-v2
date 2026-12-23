"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { useRequest } from "@/hooks/use-request";
import { fromLocalInput } from "@/lib/event-view";
import { QuickField, QuickMore, QuickSheet } from "./quick-form";
import { OpenEditorButton, useDraftSave } from "./use-draft-save";

const pad = (value: number) => String(value).padStart(2, "0");
/** The next whole hour and the one after it, on this device's clock. */
function nextSlot() {
  const at = new Date(Date.now() + 3_600_000);
  return { date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`, start: `${pad(at.getHours())}:00`, end: `${pad((at.getHours() + 1) % 24)}:00` };
}
type Values = Record<string, string>;
const dayAfter = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Event: a draft through `PUT .../events/{id}` (version 0), the id made here so a retry is the same event. A place is stored as the location and an https
 * address as the online link. A project (campaign) is linked after the create. Nothing is published.
 */
export function QuickEvent({ tenantId, canLinkProject, project: presetProject, onClose }: { tenantId: string; /** "Next step" on a project chooses it already. */ project?: string; /** Linking an event to a project needs campaigns:write. */ canLinkProject: boolean; onClose: () => void }) {
  const t = useTranslations("QuickCreate"), request = useRequest();
  const base = `/api/workspaces/${tenantId}`;
  const [id] = useState(() => crypto.randomUUID()), [slot] = useState(nextSlot), [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const typed = useRef<Values>({});
  const state = useDraftSave({ resumeKey: `${tenantId}:event`, listUrl: `/workspaces/${tenantId}/events`, editorUrl: (event) => `/workspaces/${tenantId}/events/${event}`, keyed: true, onClose });
  useEffect(() => {
    let live = true;
    void request<{ campaigns: { id: string; name: string }[] }>(`${base}/campaigns`, { method: "GET" }).then((result) => { if (live && result.ok) setProjects(result.data.campaigns); });
    return () => { live = false; };
  }, [request, base]);
  function submit(form: FormData, openEditor: boolean) {
    if (!state.draft) typed.current = Object.fromEntries([...form].map(([key, value]) => [key, String(value).trim()]));
    const v = typed.current, timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const startsAt = fromLocalInput(`${v.date}T${v.start}`, timeZone);
    // An end earlier than the start is the next day; the same time is refused.
    const endsAt = fromLocalInput(`${v.end < v.start && v.date ? dayAfter(v.date) : v.date}T${v.end}`, timeZone);
    if (!startsAt || !endsAt || endsAt <= startsAt) return state.setError(t("eventTimes"));
    const link = /^https:\/\//i.test(v.place ?? "");
    void state.save(async () => {
      const result = await request<{ event?: { id: string; version: number } }>(`${base}/events/${id}`, { method: "PUT", body: {
        version: 0, title: v.title, description: v.description ?? "", location: link || !v.place ? null : v.place, joinUrl: link ? v.place : null,
        timeZone, startsAt, endsAt, capacity: v.capacity ? Number(v.capacity) : null, reminderMinutes: null } });
      return result.ok ? { ok: true, data: result.data.event ?? {} } : result;
    }, v.project ? [{ id: "project", run: async (draft) => {
      const linked = await request(`${base}/campaigns/${v.project}/events`, { method: "PUT", body: { eventId: draft.id, linked: true } });
      return linked.ok ? { ok: true } : { ok: false, error: linked.error };
    } }] : [], openEditor, v.title);
  }
  return <QuickSheet long formId="event" title={t("eventTitle")} submitLabel={t("saveDraft")} busyLabel={t("saving")} busy={state.busy} error={state.error} onClose={onClose} onSubmit={(form) => submit(form, false)}
    secondary={state.draft ? null : <OpenEditorButton busy={state.busy} onOpen={(form) => submit(form, true)} />}>
    <fieldset disabled={state.draft !== null} className="contents">
      <QuickField id="qe-title" label={t("name")}><Input id="qe-title" name="title" required maxLength={120} autoComplete="off" /></QuickField>
      <QuickField id="qe-date" label={t("date")}><Input id="qe-date" name="date" type="date" required defaultValue={slot.date} /></QuickField>
      <div className="grid grid-cols-2 gap-[10px]">
        <QuickField id="qe-start" label={t("starts")}><Input id="qe-start" name="start" type="time" required defaultValue={slot.start} /></QuickField>
        <QuickField id="qe-end" label={t("ends")}><Input id="qe-end" name="end" type="time" required defaultValue={slot.end} /></QuickField>
      </div>
      <QuickField id="qe-place" label={t("place")}><Input id="qe-place" name="place" maxLength={240} autoComplete="off" /></QuickField>
      <QuickField id="qe-description" label={t("shortDescription")}><Textarea id="qe-description" name="description" maxLength={4000} /></QuickField>
      <QuickMore defaultOpen={presetProject !== undefined}>
        <QuickField id="qe-capacity" label={t("capacity")}><Input id="qe-capacity" name="capacity" type="number" min={1} step={1} inputMode="numeric" /></QuickField>
        {canLinkProject && projects.length > 0 && <QuickField id="qe-project" label={t("project")}><NativeSelect id="qe-project" name="project" defaultValue={presetProject ?? ""} key={projects.length} className="w-full">
          <NativeSelectOption value="">{t("noProject")}</NativeSelectOption>{projects.map((project) => <NativeSelectOption key={project.id} value={project.id}>{project.name}</NativeSelectOption>)}
        </NativeSelect></QuickField>}
      </QuickMore>
    </fieldset>
    {state.link}
  </QuickSheet>;
}
